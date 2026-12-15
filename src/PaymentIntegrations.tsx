import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Copy, CreditCard, ImagePlus, MessageCircle, RefreshCw, Upload } from "lucide-react";
import { errorMessage, getCheckoutBranding, listPaymentIntegrations, paymentIntegrationAction, saveCheckoutBranding, uploadCheckoutLogo } from "./api";
import "./merchant.css";

function CheckoutLogo({ companyId }: { companyId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const queryKey = ["checkout-branding", companyId];
  const logo = useQuery({ queryKey, queryFn: () => getCheckoutBranding(companyId), enabled: !!companyId });
  const id = logo.data?.checkout_logo_asset_id;
  const change = useMutation({
    mutationFn: async (file: File | null) => {
      if (!file) return saveCheckoutBranding(companyId, "");
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024)
        throw new Error("Envie uma imagem PNG, JPG ou WebP de até 2 MB.");
      return uploadCheckoutLogo(companyId, file);
    },
    onSuccess: data => client.setQueryData(queryKey, data),
  });
  return <section className="panel merchant-setting merchant-logo" aria-labelledby="checkout-logo-title">
    <div className="merchant-logo-preview">{id
      ? <img src={`/api/v1/companies/${companyId}/media-assets/${id}/download/`} alt="Logotipo atual do checkout" />
      : <ImagePlus size={25} />}</div>
    <div><h2 id="checkout-logo-title">Logotipo do checkout</h2>
      <p>Aparece no topo do pedido do cliente. PNG, JPG ou WebP de até 2 MB.</p>
      {logo.isError && <p role="alert">Não foi possível carregar o logotipo.</p>}
      {change.isError && <p role="alert">{errorMessage(change.error)}</p>}
      {change.isSuccess && <p role="status">{id ? "Logotipo atualizado." : "Logotipo removido do checkout."}</p>}
    </div>
    <div className="merchant-actions">
      <input ref={input} hidden aria-label="Arquivo do logotipo" type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        if (file) change.mutate(file);
        event.target.value = "";
      }} />
      <button type="button" className="button button-secondary" disabled={logo.isPending || change.isPending}
        onClick={() => input.current?.click()}><Upload size={16} />{change.isPending ? "Salvando…" : id ? "Trocar logotipo" : "Enviar logotipo"}</button>
      {id && <button type="button" className="merchant-quiet merchant-danger" disabled={change.isPending} onClick={() => change.mutate(null)}>Remover</button>}
    </div>
  </section>;
}

export function PaymentIntegrations({ companyId }: { companyId: string }) {
  const [token, setToken] = useState("");
  const [secret, setSecret] = useState("");
  const [environment, setEnvironment] = useState("");
  const [editing, setEditing] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const client = useQueryClient();
  const section = useRef<HTMLElement>(null);
  const webhook = window.location.origin + "/api/webhooks/merchant/mercado-pago/";
  const queryKey = ["merchant-integrations", companyId];
  const query = useQuery({ queryKey, queryFn: () => listPaymentIntegrations(companyId), enabled: !!companyId });
  const mp = query.data?.find(item => item.provider === "mercado_pago");
  const connected = mp?.state === "connected";
  const showForm = editing || !mp || mp.state === "disconnected";
  const selected = environment || mp?.environment || "sandbox";
  useEffect(() => {
    if (window.location.hash === "#payment-integrations") section.current?.scrollIntoView?.({ block: "start" });
  }, [companyId]);
  const clear = () => { setSecret(""); setToken(""); setCopyMessage(""); setEnvironment(""); };
  const action = useMutation({
    mutationFn: (payload: Record<string, string>) => paymentIntegrationAction(companyId, { provider: "mercado_pago", ...payload }),
    onMutate: () => setFeedback(""),
    onSuccess: async (_, payload) => {
      if (payload.action === "connect" || payload.action === "disconnect") { clear(); setEditing(false); }
      const messages: Record<string, string> = { test: "Conexão verificada.", connect: "Conta conectada.", disconnect: "Conta desconectada.", confirmation: "Preferência de aviso salva.", default: "Conta definida como padrão." };
      setFeedback(messages[payload.action]);
      await client.invalidateQueries({ queryKey });
    },
    onError: () => { void client.invalidateQueries({ queryKey }); },
  });
  const copyWebhook = async () => {
    try { await navigator.clipboard.writeText(webhook); setCopyMessage("Endereço do webhook copiado."); }
    catch { setCopyMessage("Selecione e copie o endereço acima."); }
  };
  return <>
    <section ref={section} id="payment-integrations" className="panel merchant-setting merchant-payment">
      <header className="merchant-row">
        <div className="merchant-provider"><span className="merchant-symbol"><CreditCard size={22} /></span>
          <div><h2>Mercado Pago</h2><p>Receba as vendas na conta da sua empresa.</p></div>
        </div>
        <div className="merchant-tags">
          {mp && mp.state !== "disconnected" && <span className={"merchant-chip " + (mp.environment === "sandbox" ? "test" : "")}>{mp.environment === "sandbox" ? "Teste" : "Produção"}</span>}
          {!query.isPending && !query.isError && <span className={"merchant-chip " + (connected ? "paid" : "review")}>{connected ? <><CheckCircle2 size={14} />Conectado</> : mp?.state === "review" ? "Requer atenção" : "Não conectado"}</span>}
        </div>
      </header>
      {query.isPending ? <p>Verificando integração…</p> : query.isError ? <p role="alert">{errorMessage(query.error)}</p> : <>
        {mp && mp.state !== "disconnected" && <>
          <div className="merchant-account">
            <div><strong>{mp.account_name || "Conta Mercado Pago"}</strong><p>{mp.account_id && "Conta " + mp.account_id}{mp.credential_hint && " · Token " + mp.credential_hint}</p></div>
            <div><strong>Última verificação</strong><p>{mp.validated_at ? new Date(mp.validated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Pendente"}</p></div>
            <button type="button" className="button button-secondary" disabled={action.isPending} onClick={() => action.mutate({ action: "test" })}><RefreshCw size={15} />Testar conexão</button>
          </div>
          {mp.environment === "sandbox" ? <p className="merchant-note warning">Conta de teste. Os pagamentos não movimentam dinheiro nem entram no Financeiro.</p> :
            !mp.payments_enabled && <p className="merchant-note warning">O cadastro está disponível. As cobranças reais ainda estão desativadas.</p>}
          {connected && <label className="merchant-alert">
            <MessageCircle size={20} /><span><strong>Confirmação pelo WhatsApp</strong><small>Avise o cliente quando o pagamento for confirmado, dentro da janela de atendimento.</small></span>
            <input type="checkbox" role="switch" checked={mp.send_payment_confirmation} disabled={action.isPending} onChange={event => action.mutate({ action: "confirmation", enabled: String(event.target.checked) })} />
          </label>}
          <div className="merchant-manage">
            <button type="button" aria-expanded={editing} className="merchant-quiet" onClick={() => { clear(); setEditing(!editing); }}>
              {editing ? "Fechar credenciais" : "Gerenciar credenciais"}<ChevronDown size={15} />
            </button>
            {connected && !mp.is_default && <button type="button" className="merchant-quiet" disabled={action.isPending} onClick={() => action.mutate({ action: "default" })}>Usar como padrão</button>}
            {connected && <button type="button" className="merchant-quiet merchant-danger" disabled={action.isPending} onClick={() => action.mutate({ action: "disconnect" })}>Desconectar</button>}
          </div>
        </>}
        {showForm && <div className="merchant-credentials">
          <div className="merchant-row"><h3>Conectar conta</h3>
            <a href="https://www.mercadopago.com.br/developers/panel/app" target="_blank" rel="noreferrer">Abrir painel do Mercado Pago ↗</a>
          </div>
          <p>Use as duas credenciais da mesma aplicação e do mesmo ambiente.</p>
          <fieldset className="merchant-environment" disabled={action.isPending}>
            <legend>Ambiente</legend>
            <div className="merchant-environment-options">
              {[["sandbox", "Teste"], ["production", "Produção"]].map(([value, label]) => (
                <label className="merchant-environment-choice" key={value}>
                  <input
                    type="radio"
                    name={`merchant-environment-${companyId}`}
                    value={value}
                    checked={selected === value}
                    onChange={() => { clear(); setEnvironment(value); }}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="merchant-key-fields">
            <label className="merchant-field">Access Token<input type="password" autoComplete="off" value={token} onChange={event => setToken(event.target.value)} placeholder="Cole o Access Token" /></label>
            <label className="merchant-field">Chave secreta dos Webhooks<input type="password" autoComplete="off" value={secret} onChange={event => setSecret(event.target.value)} placeholder="Cole a chave secreta" /></label>
          </div>
          <details className="merchant-help">
            <summary>Onde encontro as credenciais e configuro o webhook?</summary>
            <ol><li>Abra a aplicação no painel e copie o Access Token em Credenciais de {selected === "sandbox" ? "teste" : "produção"}.</li>
              <li>Em Webhooks, selecione o evento Pagamentos e cadastre este endereço no mesmo ambiente.</li></ol>
            <div className="merchant-endpoint"><code>{webhook}</code><button type="button" className="merchant-quiet" onClick={() => void copyWebhook()}><Copy size={14} />Copiar URL do webhook</button></div>
            {copyMessage && <p role="status">{copyMessage}</p>}
            <p>Depois de salvar o webhook, copie a chave secreta para o campo acima. <a href="https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications" rel="noreferrer" target="_blank">Ver documentação ↗</a></p>
          </details>
          <button type="button" className="button button-primary" disabled={!token.trim() || !secret.trim() || action.isPending}
            onClick={() => action.mutate({ action: "connect", environment: selected, access_token: token.trim(), webhook_secret: secret.trim() })}>
            {action.isPending ? "Verificando…" : "Salvar e testar token"}
          </button>
        </div>}
      </>}
      {feedback && <p className="merchant-note" role="status">{feedback}</p>}
      {action.isError && <p className="merchant-note warning" role="alert">{errorMessage(action.error)}</p>}
    </section>
    <CheckoutLogo companyId={companyId} />
  </>;
}
