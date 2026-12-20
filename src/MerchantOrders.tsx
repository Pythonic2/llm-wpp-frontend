import { useEffect, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, Copy, CreditCard, MessageCircle, Package, PencilLine, Send, ShoppingBag } from "lucide-react";
import { Link } from "react-router-dom";
import { decideOrder, errorMessage, listOrders, listPaymentIntegrations, orderCheckoutAction, reviewOrder } from "./api";
import { getCatalogItem, listCatalog } from "./commercialApi";
import type { CatalogItem } from "./commercialApi";
import type { Order } from "./types";
import "./merchant.css";

type DraftLine = { catalog_item_id: string; quantity: string; unit_price: string | null; discount_amount: string; surcharge_amount: string; evidence_message_id: number | null; evidence_text: string; source: "ai" | "human"; reviewed: boolean };
const catalogPrice = (item?: CatalogItem) => item?.promotional_price || item?.sale_price || "";
const amount = (value: string | number | null | undefined) => String(value ?? "");
const draftLine = (line?: Order["items"][number]): DraftLine => ({
  catalog_item_id: line?.catalog_item_id ?? "", quantity: line?.quantity || "1", unit_price: line?.unit_price == null || line.unit_price === "" ? null : amount(line.unit_price),
  discount_amount: line?.discount_amount ?? "0", surcharge_amount: line?.surcharge_amount ?? "0",
  evidence_message_id: line?.evidence_message_id ?? null, evidence_text: line?.evidence_text ?? "",
  source: line?.source ?? "human", reviewed: false,
});

function OrderConversationContext({ order }: { order: Order }) {
  const context = order.request_context;
  if (!context?.question || !context.reply) {
    const evidence = [...new Set(order.items.flatMap(item => item.evidence_text ? [item.evidence_text] : []))];
    if (!evidence.length && !order.notes) return null;
    return <details className="merchant-context">
      <summary>Contexto do cliente</summary>
      {evidence.map(text => <blockquote key={text}>{text}</blockquote>)}
      {order.notes && <p>{order.notes}</p>}
    </details>;
  }
  const evidence = new Map(context.messages?.map(message => [message.message_id, message.text]));
  return <details className="merchant-context" open={order.status === "awaiting_approval"}>
    <summary>Solicitação e confirmação do cliente</summary>
    <dl className="merchant-context-messages">
      <dt>Mensagens do cliente</dt>
      <dd>{context.messages?.map(message => <blockquote key={message.message_id}>{message.text}</blockquote>)}</dd>
      <dt>Itens sugeridos pela IA</dt>
      <dd><ul>{context.suggested_items?.map(item => <li key={item.catalog_item_id}>
        {item.quantity && `${item.quantity} × `}{item.name} · {item.kind === "service" ? "Serviço" : "Produto"}
        {evidence.size > 1 && evidence.has(item.evidence_message_id) &&
          <blockquote>{evidence.get(item.evidence_message_id)}</blockquote>}
      </li>)}</ul></dd>
      <dt>Pergunta da IA</dt>
      <dd><blockquote>{context.question.text}</blockquote></dd>
      <dt>Resposta do cliente</dt>
      <dd><blockquote>{context.reply.text}</blockquote></dd>
    </dl>
  </details>;
}

function ReviewEditor({ companyId, order, onDone }: { companyId: string; order: Order; onDone: () => void }) {
  const [search, setSearch] = useState("");
  const [selectedNames, setSelectedNames] = useState<Record<string, string>>(() => Object.fromEntries(
    order.items.flatMap(item => item.catalog_item_id ? [[item.catalog_item_id, item.name] as const] : []),
  ));
  const [drafts, setLines] = useState<DraftLine[]>(order.items.length ? order.items.map(draftLine) : [draftLine()]);
  const missingPriceIds = [...new Set(drafts.filter(line => line.unit_price === null && line.catalog_item_id).map(line => line.catalog_item_id))];
  const catalogItems = useQueries({
    queries: missingPriceIds.map(id => ({
      queryKey: ["order-catalog-item", companyId, id],
      queryFn: () => getCatalogItem(companyId, id),
    })),
  });
  const lines = drafts.map(line => {
    const item = catalogItems[missingPriceIds.indexOf(line.catalog_item_id)]?.data;
    const eligible = item?.is_active && (!order.business_unit_id || item.business_unit_id === order.business_unit_id);
    return { ...line, unit_price: line.unit_price ?? (eligible ? catalogPrice(item) : "") };
  });
  const [provider, setProvider] = useState<string>(order.payment_provider === "mercado_pago" ? "mercado_pago" : "");
  const [method, setMethod] = useState<string>(order.payment_method ?? "");
  const [installments, setInstallments] = useState(order.installments ?? 1);
  const [discount, setDiscount] = useState(order.discount_amount ?? "0");
  const [surcharge, setSurcharge] = useState(order.surcharge_amount ?? "0");
  const [shipping, setShipping] = useState(order.shipping_amount ?? "0");
  const [notes, setNotes] = useState(order.commercial_notes ?? "");
  const [expires, setExpires] = useState(order.payment_expires_at && Date.parse(order.payment_expires_at) > Date.now() ? new Date(Date.parse(order.payment_expires_at) - new Date(order.payment_expires_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
  const term = search.trim();
  const catalog = useQuery({
    queryKey: ["order-catalog", companyId, order.business_unit_id, term],
    queryFn: () => listCatalog(companyId, {
      page_size: 100, ...(term ? { search: term } : {}),
      ...(order.business_unit_id ? { business_unit_id: order.business_unit_id } : {}),
    }),
  });
  const integrations = useQuery({ queryKey: ["merchant-integrations", companyId], queryFn: () => listPaymentIntegrations(companyId) });
  useEffect(() => {
    if (!provider && !order.payment_provider) {
      const defaultProvider = integrations.data?.find(item => item.provider === "mercado_pago" && item.state === "connected");
      if (defaultProvider) setProvider(defaultProvider.provider);
    }
  }, [integrations.data, order.payment_provider, provider]);
  const client = useQueryClient();
  const account = integrations.data?.find(item => item.provider === "mercado_pago" && item.state === "connected");
  const update = (index: number, patch: Partial<DraftLine>) => setLines(current => current.map((line, row) => row === index ? { ...line, ...patch, reviewed: patch.reviewed ?? false } : line));
  const save = useMutation({
    mutationFn: () => reviewOrder(companyId, order.id, { items: lines, payment_provider: provider,
      payment_method: method, installments: method === "credit_card" ? installments : 1,
      discount_amount: discount, surcharge_amount: surcharge, shipping_amount: shipping, commercial_notes: notes,
      payment_expires_at: expires ? new Date(expires).toISOString() : "" }),
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ["orders", companyId] }); onDone(); },
  });
  const choices = (catalog.data?.results ?? []).filter(item => item.is_active && (!order.business_unit_id || item.business_unit_id === order.business_unit_id));
  const choose = (index: number, id: string) => {
    const item: CatalogItem | undefined = choices.find(candidate => candidate.id === id);
    if (item) setSelectedNames(current => ({ ...current, [item.id]: item.name }));
    update(index, { catalog_item_id: id, unit_price: catalogPrice(item), reviewed: false });
  };
  return <section className="order-review-editor" aria-label="Conferência do pedido">
    <h3>Conferir itens e valores</h3><p>Compare cada sugestão com a conversa. Todo item precisa de associação, preço e conferência humana.</p>
    <label>Buscar produto ou serviço no catálogo<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
    {catalog.isError && <p role="alert">{errorMessage(catalog.error)}</p>}
    {lines.map((line, index) => <div className="order-review-line" key={index}>
      <strong>Item {index + 1}</strong>
      {line.evidence_text && <blockquote>Trecho da conversa: “{line.evidence_text}”{order.items[index]?.confidence != null && <small> · sugestão da IA: {Math.round(order.items[index].confidence * 100)}% de correspondência</small>}</blockquote>}
      <label>Produto ou serviço<select value={line.catalog_item_id} onChange={event => choose(index, event.target.value)}>
        <option value="">Selecione no catálogo</option>
        {line.catalog_item_id && !choices.some(item => item.id === line.catalog_item_id) &&
          <option value={line.catalog_item_id}>{selectedNames[line.catalog_item_id]}</option>}
        {choices.map(item => <option key={item.id} value={item.id}>{item.name} · {item.kind === "service" ? "Serviço" : "Produto"}</option>)}
      </select></label>
      <div className="order-review-numbers"><label>Quantidade<input type="number" min="0.001" step="0.001" value={line.quantity} onChange={event => update(index, { quantity: event.target.value })} /></label><label>Valor unitário (R$)<input type="number" min="0" step="0.01" value={line.unit_price} onChange={event => update(index, { unit_price: event.target.value })} /></label><label>Desconto (R$)<input type="number" min="0" step="0.01" value={line.discount_amount} onChange={event => update(index, { discount_amount: event.target.value })} /></label><label>Acréscimo (R$)<input type="number" min="0" step="0.01" value={line.surcharge_amount} onChange={event => update(index, { surcharge_amount: event.target.value })} /></label></div>
      <label><input type="checkbox" disabled={!line.unit_price} checked={line.reviewed} onChange={event => update(index, { unit_price: line.unit_price, reviewed: event.target.checked })} /> Conferi a associação, quantidade e preço deste item</label>
      <button type="button" className="button button-secondary button-small" onClick={() => setLines(current => current.filter((_, row) => row !== index))}>Remover item</button>
    </div>)}
    <button type="button" className="button button-secondary button-small" onClick={() => setLines(current => [...current, draftLine()])}>Adicionar produto ou serviço</button>
    <div className="order-review-numbers"><label>Desconto do pedido<input type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)} /></label><label>Acréscimos<input type="number" min="0" step="0.01" value={surcharge} onChange={event => setSurcharge(event.target.value)} /></label><label>Frete/deslocamento<input type="number" min="0" step="0.01" value={shipping} onChange={event => setShipping(event.target.value)} /></label></div>
    <label>Conta financeira<select value={provider} onChange={event => setProvider(event.target.value)}><option value="">Selecione</option>{integrations.data?.filter(item => item.provider === "mercado_pago" && item.state === "connected").map(item => <option key={item.provider} value={item.provider}>Mercado Pago · {item.environment === "sandbox" ? "Teste" : "Produção"}</option>)}</select></label>
    {!integrations.data?.some(item => item.provider === "mercado_pago" && item.state === "connected") && <p>Conecte uma conta Mercado Pago em <Link to="/settings#payment-integrations">Integrações de pagamento</Link>.</p>}
    {account?.environment === "sandbox" && <p className="merchant-note warning">Conta de teste. Este link não recebe dinheiro real.</p>}
    <label>Forma de pagamento<select value={method} onChange={event => { setMethod(event.target.value); setInstallments(1); }}><option value="">Selecione</option><option value="pix">Pix</option><option value="credit_card">Cartão de crédito</option></select></label>
    {method === "credit_card" && <label>Parcelas máximas<select value={installments} onChange={event => setInstallments(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}x</option>)}</select></label>}
    <label>Validade da cobrança (opcional)<input type="datetime-local" value={expires} onChange={event => setExpires(event.target.value)} /></label>
    <p className="settings-note">Taxas, juros e parcelamento seguem as configurações da conta Mercado Pago.</p>
    <label>Observações comerciais<textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} /></label>
    <button className="button button-primary button-small" disabled={save.isPending || !lines.length || lines.some(line => !line.reviewed || !line.catalog_item_id || !line.unit_price) || !provider || !method} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Salvar conferência e condições"}</button>
    {save.isError && <p role="alert">{errorMessage(save.error)}</p>}
  </section>;
}

const statuses = [
  ["", "Todos"], ["awaiting_approval", "Aguardando aprovação"], ["approved", "Aprovados"], ["rejected", "Rejeitados"],
] as const;

const paymentLabels: Record<string, string> = {
  creating: "Preparando checkout", ready: "Aguardando pagamento", paid: "Pago",
  refunded: "Reembolsado", cancelled: "Cobrança cancelada", expired: "Link expirado", review: "Verificar pagamento",
};
const deliveryLabels = {
  not_sent: "Ainda não enviado", sent: "Enviado pelo WhatsApp", sending: "Enviando pelo WhatsApp",
  failed: "Falha no envio", blocked: "Envio indisponível", unknown: "Confira o envio na conversa",
};
const money = (value: string | number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function checkoutLink(value: string) {
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin || url.username || url.password || url.search || url.hash ||
      !/^\/order\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\/?$/i.test(url.pathname)) {
    throw new Error("O endereço recebido não é um checkout válido.");
  }
  return url.href;
}

function ApprovedOrder({ companyId, order, canDecide }: { companyId: string; order: Order; canDecide: boolean }) {
  const client = useQueryClient();
  const [manualLink, setManualLink] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["orders", companyId] });
  // Recover a lost webhook on opening the order list or returning to it. Live changes arrive via SSE.
  const payment = useQuery({
    queryKey: ["checkout-status", companyId, order.id],
    enabled: canDecide && order.payment_provider === "mercado_pago" && order.checkout_state === "ready",
    staleTime: 60_000, retry: false,
    queryFn: async () => {
      const result = await orderCheckoutAction(companyId, order.id, "status");
      if (result.checkout_state !== "ready") {
        await Promise.all(["orders", "commercial-sales", "commercial-finance", "dashboard"].map(
          key => client.invalidateQueries({ queryKey: [key, companyId] }),
        ));
      }
      return result.checkout_state;
    },
  });
  const action = useMutation({
    mutationFn: async (kind: "link" | "send" | "resend") => {
      setError("");
      setNotice("");
      setManualLink("");
      const result = await orderCheckoutAction(companyId, order.id, kind);
      if (result.checkout_state !== "ready") {
        setNotice(paymentLabels[result.checkout_state] || "Checkout indisponível.");
        return;
      }
      if (kind === "link") {
        const url = checkoutLink(result.checkout_url);
        try {
          await navigator.clipboard.writeText(url);
          setNotice("Link de checkout copiado.");
        } catch {
          setManualLink(url);
        }
      } else if (result.notice_error) setError(result.notice_error);
      else setNotice(result.notice_status === "sent" ? "Pedido enviado pelo WhatsApp." : deliveryLabels[result.notice_status as keyof typeof deliveryLabels]);
    },
    onSettled: refresh,
    onError: cause => setError(errorMessage(cause)),
  });
  const expired = order.checkout_state === "expired" || !!order.payment_expires_at && Date.parse(order.payment_expires_at) <= Date.now();
  const state = order.checkout_state === "ready" && payment.data ? payment.data : order.checkout_state;
  const available = (!state || state === "ready") && !expired || state === "expired";
  const resend = order.customer_notice_status === "sent";
  return <>
    <div className="merchant-delivery">
      <span><CreditCard size={16} />{order.payment_method === "pix" ? "Pix" : "Cartão de crédito"} · {paymentLabels[state || ""] || "Sem checkout"}</span>
      <span><MessageCircle size={16} />{deliveryLabels[order.customer_notice_status]}</span>
    </div>
    {available && canDecide && <div className="merchant-actions">
      <button className="button button-secondary" disabled={action.isPending}
        onClick={() => action.mutate("link")}><Copy size={16} />{action.isPending && action.variables === "link" ? "Copiando…" : "Copiar link de checkout"}</button>
      <button className="button button-primary" disabled={action.isPending || ["sending", "unknown"].includes(order.customer_notice_status)}
        onClick={() => action.mutate(resend ? "resend" : "send")}><Send size={16} />{action.isPending && action.variables !== "link" ? "Enviando…" : resend ? "Reenviar pedido ao cliente" : "Enviar pedido ao cliente"}</button>
    </div>}
    {expired && <p className="merchant-note warning">A validade deste checkout terminou. Edite o pedido para atualizar valores ou validade e gere um novo link.</p>}
    {payment.isError && state === "ready" && <p role="alert" className="merchant-note warning">Não foi possível atualizar o pagamento. {errorMessage(payment.error)}</p>}
    {notice && <p className="merchant-note" role="status">{notice}</p>}
    {(error || order.customer_notice_error) && available && <p className="merchant-note warning" role="alert">{error || order.customer_notice_error}</p>}
    {manualLink && available && <label className="merchant-field">O navegador bloqueou a cópia. Selecione e copie o link abaixo.
      <input readOnly aria-label="Link de checkout" value={manualLink} onFocus={event => event.target.select()} onClick={event => event.currentTarget.select()} />
    </label>}
  </>;
}

export function MerchantOrders({ companyId, canDecide }: { companyId: string; canDecide: boolean }) {
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["orders", companyId, status], queryFn: () => listOrders(companyId, status), enabled: !!companyId });
  const decision = useMutation({
    mutationFn: ({ order, action }: { order: Order; action: "approve" | "reject" }) => decideOrder(companyId, order.id, action),
    onSuccess: async (_, { action }) => {
      if (status === "awaiting_approval") setStatus(action === "approve" ? "approved" : "rejected");
      await client.invalidateQueries({ queryKey: ["orders", companyId] });
    },
  });
  return <div className="page-stack merchant-orders">
    <header className="page-title">
      <div><h1>Pedidos</h1><p>Confira os itens, aprove o pedido e envie o checkout ao cliente.</p></div>
      {canDecide && <div className="merchant-nav">
        <Link to="/catalog"><Package size={16} />Catálogo</Link>
        <Link to="/settings" aria-label="Cadastrar ou alterar o WhatsApp que recebe alertas de leads quentes e pedidos"><Bell size={16} />Alertas</Link>
      </div>}
    </header>
    <div className="merchant-filters" role="group" aria-label="Status do pedido">
      {statuses.map(([key, label]) => <button type="button" key={key} aria-pressed={status === key}
        onClick={() => { setStatus(key); setEditing(null); }}>{label}</button>)}
    </div>
    {decision.isError && <p className="merchant-note warning" role="alert">{errorMessage(decision.error)}</p>}
    {orders.isPending ? <p role="status">Carregando pedidos…</p> : orders.isError ? <p role="alert">{errorMessage(orders.error)}</p> :
      !orders.data.results.length ? <section className="panel merchant-empty">
        <span className="merchant-symbol"><ShoppingBag size={23} /></span>
        <h2>{status === "awaiting_approval" ? "Nenhum pedido aguardando aprovação" : status ? "Nenhum pedido neste filtro" : "Nenhum pedido por enquanto"}</h2>
        <p>{status ? "Escolha outro filtro para ver os demais pedidos." : "Quando um cliente confirmar o pedido pelo WhatsApp, ele aparecerá aqui para conferência."}</p>
      </section> : orders.data.results.map(order => {
        const pending = order.status === "awaiting_approval";
        const approved = order.status === "approved";
        const inReview = editing === order.id;
        const ready = !!order.items.length && order.items.every(item => item.reviewed) && !!order.total && !!order.payment_provider && !!order.payment_method;
        const badge = pending ? "Aguardando aprovação" : approved ? (paymentLabels[order.checkout_state || ""] || "Aprovado") : order.status === "rejected" ? "Rejeitado" : "Cancelado";
        return <article className="panel merchant-order" key={order.id}>
          <header className="merchant-row">
            <div><p className="merchant-meta">Pedido #{order.id.slice(0, 8).toUpperCase()} · {new Date(order.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</p>
              <h2>{order.customer_name || order.customer_phone}</h2></div>
            <div className="merchant-tags">
              {order.checkout_environment === "sandbox" && <span className="merchant-chip test">Teste · sem cobrança real</span>}
              <span className={"merchant-chip " + (order.checkout_state || order.status)}>{badge}</span>
            </div>
          </header>
          {!!order.items.length && <ul className="merchant-items">
            {order.items.map((item, i) => <li key={i}>
              <span className="merchant-qty">{item.quantity ? Number(item.quantity).toLocaleString("pt-BR") : "?"}×</span>
              <span>{item.name}{!item.reviewed && <small>Conferência pendente</small>}</span>
              <strong>{item.line_total ? money(item.line_total) : "A definir"}</strong>
            </li>)}
          </ul>}
          <OrderConversationContext order={order} />
          {order.summary && (pending ? <p className="merchant-context">{order.summary}</p> :
            <details className="merchant-context"><summary>Resumo da conversa</summary><p>{order.summary}</p></details>)}
          {order.total && <div className="merchant-total"><span>Total do pedido</span><strong>{money(order.total)}</strong></div>}
          {(pending || approved && (order.checkout_state === "expired" || !!order.payment_expires_at && Date.parse(order.payment_expires_at) <= Date.now())) && canDecide && <>
            {inReview && <ReviewEditor companyId={companyId} order={order} onDone={() => setEditing(null)} />}
            <div className="merchant-actions">
              <button className="button button-secondary" onClick={() => setEditing(inReview ? null : order.id)}><PencilLine size={15} />{inReview ? "Fechar edição" : approved ? "Editar pedido e checkout" : "Conferir itens e pagamento"}</button>
              {pending && <>
                <button className="button button-secondary merchant-danger" disabled={decision.isPending || inReview} onClick={() => decision.mutate({ order, action: "reject" })}>Rejeitar</button>
                <button className="button button-primary" disabled={decision.isPending || !ready || inReview} onClick={() => decision.mutate({ order, action: "approve" })}><Check size={16} />Aprovar</button>
              </>}
            </div>
          </>}
          {approved && <ApprovedOrder companyId={companyId} order={order} canDecide={canDecide} />}
        </article>;
      })}
  </div>;
}
