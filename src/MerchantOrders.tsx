import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { decideOrder, errorMessage, getOrderSendHistory, listOrders, listPaymentIntegrations, orderCheckoutAction, reviewOrder } from "./api";
import { listCatalog } from "./commercialApi";
import type { CatalogItem } from "./commercialApi";
import type { Order } from "./types";
import "./merchant.css";

type DraftLine = { catalog_item_id: string; quantity: string; unit_price: string; discount_amount: string; surcharge_amount: string; evidence_message_id: number | null; evidence_text: string; source: "ai" | "human"; reviewed: boolean };
const amount = (value: string | number | null | undefined) => String(value ?? "");
const draftLine = (line?: Order["items"][number]): DraftLine => ({
  catalog_item_id: line?.catalog_item_id ?? "", quantity: line?.quantity || "1", unit_price: amount(line?.unit_price),
  discount_amount: line?.discount_amount ?? "0", surcharge_amount: line?.surcharge_amount ?? "0",
  evidence_message_id: line?.evidence_message_id ?? null, evidence_text: line?.evidence_text ?? "",
  source: line?.source ?? "human", reviewed: false,
});

function ReviewEditor({ companyId, order, onDone }: { companyId: string; order: Order; onDone: () => void }) {
  const [lines, setLines] = useState<DraftLine[]>(order.items.length ? order.items.map(draftLine) : [draftLine()]);
  const [provider, setProvider] = useState<string>(order.payment_provider ?? "");
  const [method, setMethod] = useState<string>(order.payment_method ?? "");
  const [installments, setInstallments] = useState(order.installments ?? 1);
  const [discount, setDiscount] = useState(order.discount_amount ?? "0");
  const [surcharge, setSurcharge] = useState(order.surcharge_amount ?? "0");
  const [shipping, setShipping] = useState(order.shipping_amount ?? "0");
  const [notes, setNotes] = useState(order.commercial_notes ?? "");
  const [expires, setExpires] = useState(order.payment_expires_at?.slice(0, 16) ?? "");
  const catalog = useQuery({ queryKey: ["order-catalog", companyId, order.business_unit_id], queryFn: () => listCatalog(companyId, { page_size: 100, ...(order.business_unit_id ? { business_unit_id: order.business_unit_id } : {}) }) });
  const integrations = useQuery({ queryKey: ["merchant-integrations", companyId], queryFn: () => listPaymentIntegrations(companyId) });
  useEffect(() => {
    if (!provider && !order.payment_provider) {
      const defaultProvider = integrations.data?.find(item => item.is_default && item.state === "connected");
      if (defaultProvider) setProvider(defaultProvider.provider);
    }
  }, [integrations.data, order.payment_provider, provider]);
  const client = useQueryClient();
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
    update(index, { catalog_item_id: id, unit_price: item?.promotional_price ?? item?.sale_price ?? "", reviewed: false });
  };
  return <section className="order-review-editor" aria-label="Conferência do pedido">
    <h3>Conferir itens e valores</h3><p>Compare cada sugestão com a conversa. Todo item precisa de associação, preço e conferência humana.</p>
    {lines.map((line, index) => <div className="panel order-review-line" key={index}>
      <strong>Item {index + 1}</strong>
      {line.evidence_text && <blockquote>Trecho da conversa: “{line.evidence_text}”{order.items[index]?.confidence != null && <small> · sugestão da IA: {Math.round(order.items[index].confidence * 100)}% de correspondência</small>}</blockquote>}
      <label>Produto ou serviço<select value={line.catalog_item_id} onChange={event => choose(index, event.target.value)}><option value="">Selecione no catálogo</option>{choices.map(item => <option key={item.id} value={item.id}>{item.name} · {item.kind === "service" ? "Serviço" : "Produto"}</option>)}</select></label>
      <div className="order-review-numbers"><label>Quantidade<input type="number" min="0.001" step="0.001" value={line.quantity} onChange={event => update(index, { quantity: event.target.value })} /></label><label>Valor unitário (R$)<input type="number" min="0" step="0.01" value={line.unit_price} onChange={event => update(index, { unit_price: event.target.value })} /></label><label>Desconto (R$)<input type="number" min="0" step="0.01" value={line.discount_amount} onChange={event => update(index, { discount_amount: event.target.value })} /></label><label>Acréscimo (R$)<input type="number" min="0" step="0.01" value={line.surcharge_amount} onChange={event => update(index, { surcharge_amount: event.target.value })} /></label></div>
      <label><input type="checkbox" checked={line.reviewed} onChange={event => update(index, { reviewed: event.target.checked })} /> Conferi a associação, quantidade e preço deste item</label>
      <button type="button" className="button button-secondary button-small" onClick={() => setLines(current => current.filter((_, row) => row !== index))}>Remover item</button>
    </div>)}
    <button type="button" className="button button-secondary button-small" onClick={() => setLines(current => [...current, draftLine()])}>Adicionar produto ou serviço</button>
    <div className="order-review-numbers"><label>Desconto do pedido<input type="number" min="0" step="0.01" value={discount} onChange={event => setDiscount(event.target.value)} /></label><label>Acréscimos<input type="number" min="0" step="0.01" value={surcharge} onChange={event => setSurcharge(event.target.value)} /></label><label>Frete/deslocamento<input type="number" min="0" step="0.01" value={shipping} onChange={event => setShipping(event.target.value)} /></label></div>
    <label>Conta financeira<select value={provider} onChange={event => setProvider(event.target.value)}><option value="">Selecione</option>{integrations.data?.filter(item => item.state === "connected").map(item => <option key={item.provider} value={item.provider}>{item.provider === "asaas" ? "Asaas" : "Mercado Pago"}{item.is_default ? " (padrão)" : ""}</option>)}</select></label>
    {!integrations.data?.some(item => item.state === "connected") && <p>Conecte uma conta em <Link to="/settings#payment-integrations">Integrações de pagamento</Link>.</p>}
    <label>Forma de pagamento<select value={method} onChange={event => { setMethod(event.target.value); setInstallments(1); }}><option value="">Selecione</option><option value="pix">Pix</option><option value="credit_card">Cartão de crédito</option></select></label>
    {method === "credit_card" && <label>Parcelas máximas<select value={installments} onChange={event => setInstallments(Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}x</option>)}</select></label>}
    <label>Validade da cobrança (opcional)<input type="datetime-local" value={expires} onChange={event => setExpires(event.target.value)} /></label>{provider === "asaas" && <p className="settings-note">Asaas: entre 15 minutos e 24 horas. Sem data informada, o checkout vale até 24 horas.</p>}
    <p className="settings-note">Atenção: as taxas, juros, condições de parcelamento e eventual repasse de custos ao comprador seguem as regras e configurações da sua conta Mercado Pago ou Asaas. Configure essas condições diretamente na plataforma do seu provedor de pagamento. O Gest Tech não altera automaticamente essas configurações.</p>
    <label>Observações comerciais<textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} /></label>
    <button className="button button-primary button-small" disabled={save.isPending || !lines.length || lines.some(line => !line.reviewed || !line.catalog_item_id || !line.unit_price) || !provider || !method} onClick={() => save.mutate()}>{save.isPending ? "Salvando…" : "Salvar conferência e condições"}</button>
    {save.isError && <p role="alert">{errorMessage(save.error)}</p>}
  </section>;
}

export function MerchantOrders({ companyId, canDecide }: { companyId: string; canDecide: boolean }) {
  const [status, setStatus] = useState("awaiting_approval");
  const [editing, setEditing] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<Record<string, Array<{ id: number; status: string; created_at: string; sent_at: string | null }>>>({});
  const client = useQueryClient();
  const orders = useQuery({ queryKey: ["orders", companyId, status], queryFn: () => listOrders(companyId, status), enabled: !!companyId });
  const decision = useMutation({ mutationFn: ({ order, action }: { order: Order; action: "approve" | "reject" }) => decideOrder(companyId, order.id, action),
    onSuccess: async () => { setFeedback("Decisão registrada."); await client.invalidateQueries({ queryKey: ["orders", companyId] }); }, onError: error => setFeedback(errorMessage(error)) });
  const checkout = useMutation({ mutationFn: ({ order, action }: { order: Order; action: "link" | "send" | "resend" | "status" | "cancel" }) => orderCheckoutAction(companyId, order.id, action),
    onSuccess: async (result, variables) => { setLinks(previous => ({ ...previous, [variables.order.id]: result.checkout_url }));
      setFeedback(result.notice_error || (["send", "resend"].includes(variables.action) ? "Envio do pedido registrado." : "Pedido atualizado."));
      await client.invalidateQueries({ queryKey: ["orders", companyId] }); }, onError: error => setFeedback(errorMessage(error)) });
  const sendHistory = useMutation({ mutationFn: (order: Order) => getOrderSendHistory(companyId, order.id),
    onSuccess: (messages, order) => setHistory(previous => ({ ...previous, [order.id]: messages })),
    onError: error => setFeedback(errorMessage(error)) });
  return <div className="page-stack"><header><span className="eyebrow">VALIDAÇÃO HUMANA</span><h1>Pedidos</h1><p>Confira todos os itens e condições antes de aprovar. A cobrança e o WhatsApp são enviados somente pelo botão Enviar pedido ao cliente.</p></header>
    {canDecide && <p className="settings-note"><Link to="/settings">Cadastrar ou alterar o WhatsApp que recebe alertas de leads quentes e pedidos</Link></p>}
    <select aria-label="Status do pedido" value={status} onChange={event => setStatus(event.target.value)}><option value="">Todos</option><option value="awaiting_approval">Aguardando aprovação</option><option value="approved">Aprovados</option><option value="rejected">Rejeitados</option></select>
    {feedback && <p role="status" className="settings-note">{feedback}</p>}
    {orders.isPending ? <p>Carregando pedidos…</p> : orders.isError ? <p role="alert">{errorMessage(orders.error)}</p> : !orders.data.results.length ? <section className="panel empty-panel"><h2>Nenhum pedido neste status</h2></section> : <div className="number-grid">{orders.data.results.map(order => <article className="panel number-card" key={order.id}>
      <span className="eyebrow">PEDIDO {order.id.slice(0, 8).toUpperCase()}</span><h2>{order.customer_name || order.customer_phone}</h2><p>{order.status === "awaiting_approval" ? "Aguardando aprovação" : order.status === "approved" ? "Aprovado" : "Rejeitado"}</p>
      {order.items.map((item, index) => <p key={index}>{item.quantity || "?"} × {item.name}{item.line_total ? ` · R$ ${item.line_total}` : " · preço pendente"}{!item.reviewed && " · conferência pendente"}</p>)}
      {order.total && <p><strong>Total: R$ {order.total}</strong></p>}{order.summary && <p>{order.summary}</p>}
      {order.status === "awaiting_approval" && canDecide && <><button className="button button-secondary button-small" onClick={() => setEditing(editing === order.id ? null : order.id)}>{editing === order.id ? "Fechar conferência" : "Conferir itens e pagamento"}</button>{editing === order.id && <ReviewEditor companyId={companyId} order={order} onDone={() => setEditing(null)} />}
        <div className="number-actions"><button className="button button-primary button-small" disabled={decision.isPending || !order.items.length || order.items.some(item => !item.reviewed) || !order.total || !order.payment_provider || !order.payment_method} onClick={() => decision.mutate({ order, action: "approve" })}>Aprovar</button><button className="button button-secondary button-small" disabled={decision.isPending} onClick={() => decision.mutate({ order, action: "reject" })}>Rejeitar</button></div></>}
      {order.status === "approved" && canDecide && <><p>Pagamento: {order.checkout_state ?? "checkout pendente"} · Envio: {order.customer_notice_status}. {order.customer_notice_error}</p><div className="number-actions"><button className="button button-primary button-small" disabled={checkout.isPending || order.checkout_state === "paid" || ["sending", "unknown"].includes(order.customer_notice_status)} onClick={() => checkout.mutate({ order, action: order.customer_notice_status === "sent" ? "resend" : "send" })}>{order.customer_notice_status === "sent" || order.customer_notice_status === "failed" ? "Reenviar pedido ao cliente" : "Enviar pedido ao cliente"}</button><button className="button button-secondary button-small" disabled={checkout.isPending} onClick={() => checkout.mutate({ order, action: "link" })}>Gerar/copiar link</button><button className="button button-secondary button-small" disabled={checkout.isPending} onClick={() => checkout.mutate({ order, action: "status" })}>Consultar pagamento</button><button className="button button-secondary button-small" disabled={sendHistory.isPending} onClick={() => sendHistory.mutate(order)}>Histórico de envio</button></div>{history[order.id] && <ul>{history[order.id].map(message => <li key={message.id}>{new Date(message.created_at).toLocaleString("pt-BR")}: {message.status}</li>)}</ul>}{(links[order.id] || order.checkout_url) && <p><a href={links[order.id] || order.checkout_url || "#"} target="_blank" rel="noreferrer">Visualizar checkout</a> <button className="button button-secondary button-small" onClick={() => void navigator.clipboard.writeText(links[order.id] || order.checkout_url || "")}>Copiar link</button></p>}</>}
      {order.status === "approved" && order.checkout_state === "ready" && order.payment_provider === "asaas" && canDecide && <button className="button button-secondary button-small" disabled={checkout.isPending} onClick={() => checkout.mutate({ order, action: "cancel" })}>Cancelar cobrança</button>}
    </article>)}</div>}
  </div>;
}
