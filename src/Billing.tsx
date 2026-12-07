import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpen, Check, Copy, CreditCard, LayoutDashboard, MessageCircle, QrCode, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";
import { errorMessage, getSession, http } from "./api";
import "./billing.css";

type BillingProfile = { full_name: string };
type PaymentDetails = { payment_method: "credit_card" | "pix"; tax_id: string };
const blankPayment: PaymentDetails = { payment_method: "credit_card", tax_id: "" };
type Checkout = { id: string; status_token: string; status: string; kind: string; amount: string; checkout_url: string; payment_method: PaymentDetails["payment_method"] };
type CheckoutStatus = { status: string; kind: string; amount: string; checkout_url: string; payment_method: PaymentDetails["payment_method"]; can_login: boolean; email_verified: boolean };
type PixInstruction = { encoded_image: string; payload: string; expiration_date: string };
type PublicPrices = { first_company_price: string; extra_company_price: string; extra_number_price: string; included_numbers: number; provider_name: string; test_mode: boolean; checkout_enabled: boolean };
type Subscription = { id: string; company_id: string; company_name: string; kind: string; status: string; amount: string; cancel_requested_at: string | null; cancel_confirmed_at: string | null; access_until: string | null; cancel_error: string; can_cancel: boolean; payment_method: PaymentDetails["payment_method"]; payment_url: string };
const blankProfile: BillingProfile = { full_name: "" };
function SandboxBanner() {
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: getPublicPrices, staleTime: 60_000 });
  return prices.data?.test_mode ? <div className="billing-sandbox-banner" role="status">{prices.data.checkout_enabled ? `Ambiente de testes: pagamentos simulados no ${prices.data.provider_name}. Nenhuma cobrança real será feita.` : "Ambiente de testes: compras simuladas indisponíveis neste site público. Nenhuma cobrança será feita."}</div> : null;
}
function PriceUnavailable({ retry }: { retry: () => void }) {
  return <main className="billing-status-page"><div className="billing-status-card"><h1>Preço indisponível</h1><p role="alert">Não foi possível consultar o preço atual. Tente novamente antes de iniciar uma contratação.</p><button className="button button-primary" onClick={retry}>Tentar novamente</button></div></main>;
}
const price = (value: string | number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const key = () => crypto.randomUUID();
const goCheckout = (checkout: Checkout, navigate: ReturnType<typeof useNavigate>) => {
  sessionStorage.setItem("gesttech-pending-checkout", checkout.status_token);
  if (checkout.payment_method !== "pix" && checkout.checkout_url) window.location.assign(checkout.checkout_url);
  else navigate(`/checkout/status?token=${checkout.status_token}`);
};
function ProfileFields({ value, onChange }: { value: BillingProfile; onChange: (value: BillingProfile) => void }) {
  return <div className="billing-form-grid"><label>Nome completo ou razão social<input required autoComplete="name" value={value.full_name} onChange={e => onChange({ full_name: e.target.value })} /></label></div>;
}
function PaymentFields({ value, onChange }: { value: PaymentDetails; onChange: (value: PaymentDetails) => void }) {
  const choose = (method: PaymentDetails["payment_method"]) => onChange({ payment_method: method, tax_id: method === "pix" ? value.tax_id : "" });
  return <div className="billing-payment-fields"><fieldset className="billing-payment-choice"><legend>Forma de pagamento</legend><div className="billing-payment-options">
    <label className={`billing-payment-option ${value.payment_method === "credit_card" ? "selected" : ""}`}><input type="radio" name="payment-method" value="credit_card" checked={value.payment_method === "credit_card"} onChange={() => choose("credit_card")} /><span className="billing-payment-option-icon"><CreditCard size={21} /></span><span><strong>Cartão de crédito</strong><small>Cobrança automática a cada mês</small></span><span className="billing-payment-indicator" aria-hidden="true" /></label>
    <label className={`billing-payment-option ${value.payment_method === "pix" ? "selected" : ""}`}><input type="radio" name="payment-method" value="pix" checked={value.payment_method === "pix"} onChange={() => choose("pix")} /><span className="billing-payment-option-icon"><QrCode size={21} /></span><span><strong>Pix</strong><small>QR Code e pagamento manual mensal</small></span><span className="billing-payment-indicator" aria-hidden="true" /></label>
  </div></fieldset>{value.payment_method === "pix" && <div className="billing-payment-tax"><label>CPF ou CNPJ do pagador<input required inputMode="numeric" autoComplete="off" maxLength={18} value={value.tax_id} onChange={event => onChange({ ...value, tax_id: event.target.value })} /></label><p>Você verá o QR Code nesta tela após continuar. As próximas mensalidades serão pagas manualmente.</p></div>}</div>;
}

async function registerSignup(values: BillingProfile & PaymentDetails & { company_name: string; email: string; password: string }) {
  return (await http.post<Checkout>("/public/signup/", values)).data;
}
async function registerTrial(values: BillingProfile & { company_name: string; email: string; password: string }) {
  return (await http.post<{ detail: string }>("/public/trial/", values)).data;
}
async function getCheckoutStatus(token: string) { return (await http.get<CheckoutStatus>(`/public/checkouts/${encodeURIComponent(token)}/`)).data; }
async function getPixInstruction(token: string) { return (await http.get<PixInstruction | { detail: string }>(`/public/checkouts/${encodeURIComponent(token)}/pix/`)).data; }
async function confirmEmail(token: string) { return (await http.post("/public/verify-email/", { token })).data; }
async function resendEmail(email: string) { return (await http.post("/public/resend-email/", { email })).data; }
async function getBillingProfileStatus() { return (await http.get<{ configured: boolean; email_required: boolean; provider_name: string }>("/billing/profile/status/")).data; }
async function getPublicPrices() { return (await http.get<PublicPrices>("/public/prices/")).data; }
async function listSubscriptions() { return (await http.get<Subscription[]>("/billing/subscriptions/")).data; }
async function cancelSubscription(id: string) { return (await http.post(`/billing/subscriptions/${id}/cancel/`)).data; }

export function SubscriptionsPage() {
  const cache = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const subscriptions = useQuery({ queryKey: ["billing-subscriptions"], queryFn: listSubscriptions });
  const cancel = useMutation({
    mutationFn: cancelSubscription,
    onSuccess: async () => { setConfirmId(null); setFeedback("Renovação encerrada. O acesso continua até o fim do período pago exibido abaixo."); await cache.invalidateQueries({ queryKey: ["billing-subscriptions"] }); },
    onError: error => setFeedback(errorMessage(error)),
  });
  return <div className="page-stack"><div className="commercial-heading"><div><small>COBRANÇA</small><h1>Minhas assinaturas</h1><p>Confira suas recorrências e encerre a renovação ao fim do período pago.</p></div></div>{feedback && <p role="status" className="settings-note">{feedback}</p>}{subscriptions.isPending ? <p>Carregando assinaturas…</p> : subscriptions.isError ? <p role="alert">{errorMessage(subscriptions.error)}</p> : subscriptions.data.length ? subscriptions.data.map(item => <section className="panel settings-card" key={item.id}><h2>{item.company_name}</h2><p>{item.kind === "extra_number" ? "Vaga adicional de WhatsApp" : item.kind === "extra_unit" ? "Unidade adicional com um número" : "Assinatura da empresa"} · {price(item.amount)}/mês</p><p>Estado: {item.cancel_confirmed_at ? "Renovação encerrada" : item.cancel_requested_at ? "Cancelamento em conciliação" : item.status === "paid" ? "Ativa" : "Encerrada"}</p>{item.access_until && <p>Acesso pago até {new Date(item.access_until).toLocaleString("pt-BR")}</p>}{item.cancel_error && <p role="alert">{item.cancel_error}</p>}{item.payment_method === "pix" && item.payment_url && <a className="button button-primary" href={item.payment_url} target="_blank" rel="noopener noreferrer">Pagar mensalidade por Pix</a>}{item.can_cancel && (confirmId === item.id ? <div><p>Confirma encerrar as próximas cobranças desta assinatura? O acesso pago permanece até a data confirmada pelo provedor.</p><button className="button button-secondary" onClick={() => setConfirmId(null)} disabled={cancel.isPending}>Voltar</button><button className="button button-danger" onClick={() => cancel.mutate(item.id)} disabled={cancel.isPending}>{cancel.isPending ? "Cancelando…" : "Confirmar cancelamento"}</button></div> : <button className="button button-secondary" onClick={() => { setFeedback(""); setConfirmId(item.id); }}>Encerrar renovação</button>)}</section>) : <p>Nenhuma assinatura encontrada para este proprietário.</p>}</div>;
}
async function createExtraCompany(companyName: string, payment: PaymentDetails, profile?: BillingProfile, billingEmail?: string, requestKey = key()) {
  return (await http.post<Checkout>("/billing/extra-company/", { company_name: companyName, ...(payment.payment_method === "pix" ? payment : {}), ...(profile && { billing_profile: profile }), ...(billingEmail && { billing_email: billingEmail }) }, { headers: { "Idempotency-Key": requestKey } })).data;
}
async function createExtraNumber(companyId: string, payment: PaymentDetails, profile?: BillingProfile, billingEmail?: string, requestKey = key()) {
  return (await http.post<Checkout>(`/companies/${encodeURIComponent(companyId)}/billing/extra-number/`, {
    ...(payment.payment_method === "pix" ? payment : {}), ...(profile && { billing_profile: profile }), ...(billingEmail && { billing_email: billingEmail }),
  }, { headers: { "Idempotency-Key": requestKey } })).data;
}
function TrialForm() {
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const trial = useMutation({
    mutationFn: () => registerTrial({ full_name: fullName, company_name: companyName, email, password }),
    onError: cause => setError(errorMessage(cause)),
  });
  return <div id="teste-gratis" className="billing-trial-card">
    <div className="billing-trial-top"><span className="billing-trial-icon"><Sparkles size={21} /></span><span>COMECE AGORA</span><strong>7 dias grátis</strong></div>
    {trial.isSuccess ? <div className="billing-trial-success" role="status"><ShieldCheck size={36} /><h2>Falta só confirmar seu e-mail</h2><p>Enviamos um link para <strong>{email}</strong>. Confirme para acessar sua conta. O teste de 7 dias começou no cadastro.</p><Link className="button button-secondary" to="/verify-email">Não recebeu? Reenviar link</Link></div> : <>
      <h2>Seu atendimento merece um teste de verdade.</h2><p>Crie sua conta e conheça o Gest Tech sem compromisso.</p>
      <form onSubmit={(event: FormEvent) => { event.preventDefault(); setError(""); trial.mutate(); }}>
        <label>Seu nome<input required autoComplete="name" maxLength={160} value={fullName} onChange={event => setFullName(event.target.value)} placeholder="Como podemos chamar você?" /></label>
        <label>Nome da empresa<input required maxLength={160} value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="Nome do seu negócio" /></label>
        <label>E-mail profissional<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="voce@empresa.com.br" /></label>
        <label>Crie uma senha<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Mínimo de 8 caracteres" /></label>
        {error && <p className="billing-error" role="alert">{error}</p>}
        <button className="button button-primary" disabled={trial.isPending} type="submit">{trial.isPending ? "Criando sua conta…" : "Começar meus 7 dias grátis"} <ArrowRight size={17} /></button>
      </form>
      <div className="billing-trial-assurances"><span><Check size={15} /> Sem cartão para testar o Gest Tech</span><span><Check size={15} /> Sem compromisso</span><span><Check size={15} /> Sem cobrança automática</span></div>
      <p className="billing-meta-disclosure">Ao conectar o WhatsApp, a Meta pode oferecer uma forma de pagamento separada. Você pode escolher “Pular e concluir a configuração”; envios cobrados pela Meta podem exigir pagamento depois.</p>
      <small>Confirme seu e-mail para acessar. Os 7 dias começam no cadastro.</small>
    </>}
  </div>;
}

export function LandingPage() {
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: getPublicPrices, staleTime: 60_000 });
  if (prices.isError) return <PriceUnavailable retry={() => void prices.refetch()} />;
  return <main className="billing-landing"><SandboxBanner />
    <header className="billing-header"><Link to="/" className="billing-brand">gest<span>tech</span></Link><nav><a href="#produto">O produto</a><a href="#precos">Preços</a><Link to="/login">Já tenho conta</Link><a className="button button-primary" href="#teste-gratis">Teste grátis</a></nav></header>
    <div className="billing-hero"><div><span className="billing-kicker">CRM + IA PARA VENDAS PELO WHATSAPP</span><h1>Seu cliente chamou. <em>Sua próxima venda não pode se perder na conversa.</em></h1><p>Transforme conversas em oportunidades com um espaço de trabalho para atender, organizar pedidos e vender com mais clareza.</p><div className="billing-hero-actions"><a className="button button-primary" href="#teste-gratis">Testar grátis por 7 dias <ArrowRight size={16} /></a><a className="button button-secondary" href="#produto">Ver como funciona</a></div><div className="billing-hero-proof"><span><ShieldCheck size={17} /> Teste Gest Tech sem cartão e sem compromisso</span><span><Sparkles size={17} /> Comece em minutos</span></div></div>
      <TrialForm />
    </div>
    <section className="billing-pain"><span className="billing-kicker">O PROBLEMA DE QUEM VENDE NO WHATSAPP</span><h2>Atender muito não significa vender bem.</h2><div><article><MessageCircle /><h3>Conversa sem contexto</h3><p>O cliente explica tudo de novo quando muda o atendente. A equipe perde tempo buscando o histórico.</p></article><article><BookOpen /><h3>Informação espalhada</h3><p>Preços, serviços e respostas ficam em arquivos e mensagens diferentes. Cada atendimento sai de um jeito.</p></article><article><LayoutDashboard /><h3>Venda sem acompanhamento</h3><p>É difícil saber quem pediu orçamento, quem precisa de retorno e o que já virou pedido.</p></article></div></section>
    <section id="produto" className="billing-product-section"><div><span className="billing-kicker">UM LUGAR PARA TODO O PROCESSO</span><h2>Do primeiro “oi” ao pedido, sua equipe sabe o que fazer.</h2><p>O Gest Tech reúne as conversas, o contexto do cliente, o catálogo e os pedidos no mesmo espaço de trabalho. A IA usa o conhecimento da sua empresa para apoiar a qualificação e o atendimento.</p><ul><li><Check size={17} /> Veja as conversas e o histórico do contato.</li><li><Check size={17} /> Organize produtos, serviços e documentos para a IA.</li><li><Check size={17} /> Acompanhe pedidos e vendas sem perder o fio da conversa.</li><li><Check size={17} /> Mantenha a equipe no controle do atendimento.</li></ul><a className="button button-primary" href="#teste-gratis">Quero conhecer na prática <ArrowRight size={16} /></a></div><div className="billing-flow-preview"><div className="billing-flow-header"><LayoutDashboard size={18} /> Seu fluxo comercial</div><div className="billing-flow-row"><b>01</b><span><strong>Cliente entra em contato</strong><small>Conversa e histórico no mesmo lugar</small></span><MessageCircle size={19} /></div><div className="billing-flow-row"><b>02</b><span><strong>Equipe entende a necessidade</strong><small>IA apoia com o conhecimento do negócio</small></span><Sparkles size={19} /></div><div className="billing-flow-row"><b>03</b><span><strong>Oferta e pedido ganham forma</strong><small>Catálogo, pedidos e vendas organizados</small></span><ShoppingBag size={19} /></div><p>Prévia ilustrativa do fluxo · funcionalidades disponíveis no CRM</p></div></section>
    <section id="como-funciona" className="billing-steps"><span className="billing-kicker">COMECE SEM COMPLICAÇÃO</span><h2>Três passos para colocar sua operação no mesmo ritmo</h2><div><article><b>1</b><h3>Crie sua conta</h3><p>Cadastre seu nome, empresa, e-mail e senha. O Gest Tech não solicita cartão para iniciar o teste.</p></article><article><b>2</b><h3>Confirme seu e-mail</h3><p>Use o link recebido para entrar com segurança. O teste começa no cadastro.</p></article><article><b>3</b><h3>Prepare o atendimento</h3><p>Conecte o WhatsApp, organize o catálogo e ensine à IA sobre o seu negócio.</p></article></div></section>
    <section id="precos" className="billing-pricing"><div><span className="billing-kicker">PREÇO CLARO PARA CRESCER</span><h2>Comece com um negócio. Expanda no seu ritmo.</h2><p>Um espaço de trabalho por empresa mantém o conhecimento e o atendimento organizados. Se você tem outro segmento, adicione outra empresa. Se precisa de mais canais para o mesmo negócio, adicione números à empresa atual.</p><div className="billing-addons"><p><strong>{prices.data ? price(prices.data.extra_company_price) : "Valor em consulta"}/mês</strong> por empresa adicional, com um número incluído.</p><p><strong>{prices.data ? price(prices.data.extra_number_price) : "Valor em consulta"}/mês</strong> por número adicional na mesma empresa.</p></div></div><aside className="billing-price-card"><span>PLANO MENSAL</span><strong>{prices.data ? price(prices.data.first_company_price) : "Consultando preço"}<small>/mês</small></strong><p>Uma empresa com 1 número de WhatsApp, atendimento organizado e apoio da IA.</p><ul><li>Caixa de entrada e histórico dos contatos</li><li>Conhecimento e mídias para a IA</li><li>Catálogo, pedidos e vendas</li><li>Equipe com controle do atendimento</li></ul><Link className="button button-primary" to="/signup">Começar minha assinatura <ArrowRight size={16} /></Link><small>Assinatura mensal por cartão ou Pix pelo {prices.data?.provider_name ?? "provedor"}.</small></aside></section>
    <section className="billing-final-cta"><span className="billing-kicker">SEU PRÓXIMO ATENDIMENTO PODE SER MAIS CLARO</span><h2>Menos conversa perdida. Mais controle para vender.</h2><p>Teste o Gest Tech por 7 dias, sem cartão e sem cobrança automática. Decida depois se deseja contratar.</p><a className="button button-primary" href="#teste-gratis">Começar teste grátis <ArrowRight size={16} /></a></section><footer>Gest Tech · Atendimento e vendas pelo WhatsApp com apoio da IA e controle da sua equipe.</footer>
  </main>;
}

export function SignupPage() {
  const navigate = useNavigate();
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: getPublicPrices, staleTime: 60_000 });
  const [profile, setProfile] = useState<BillingProfile>(blankProfile);
  const [payment, setPayment] = useState<PaymentDetails>(blankPayment);
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const signup = useMutation({ mutationFn: () => registerSignup({ ...profile, ...(payment.payment_method === "pix" ? payment : blankPayment), company_name: companyName, email, password }), onSuccess: checkout => goCheckout(checkout, navigate), onError: e => setError(errorMessage(e)) });
  if (prices.isError) return <PriceUnavailable retry={() => void prices.refetch()} />;
  return <main className="billing-form-page"><SandboxBanner /><div className="billing-form-wrap"><div className="billing-form-heading"><Link to="/" className="billing-brand">gest<span>tech</span></Link><span>CADASTRO DE EMPRESA</span><h1>Crie seu espaço no Gest Tech</h1><p>Assinatura de {prices.data ? price(prices.data.first_company_price) : "valor em consulta"}/mês, com {prices.data?.included_numbers ?? "—"} {prices.data?.included_numbers === 1 ? "número" : "números"} de WhatsApp. Sua conta é liberada após a confirmação do pagamento e do e-mail.</p></div><form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(""); signup.mutate(); }}><section><h2>Seu acesso</h2><div className="billing-form-grid"><label>E-mail<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label><label>Senha<input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label><label className="billing-span">Nome da empresa ou negócio<input required maxLength={160} value={companyName} onChange={e => setCompanyName(e.target.value)} /></label></div></section><section><h2>Dados de cobrança</h2><p>Usados para identificar o titular da assinatura. O pagamento acontece no ambiente seguro do {prices.data?.provider_name ?? "provedor"}.</p><ProfileFields value={profile} onChange={setProfile} /><PaymentFields value={payment} onChange={setPayment} /></section>{error && <p className="billing-error" role="alert">{error}</p>}<div className="billing-form-actions"><Link to="/login">Já tenho conta</Link><button className="button button-primary" disabled={signup.isPending || !prices.data?.checkout_enabled}>{signup.isPending ? "Preparando pagamento…" : "Continuar para pagamento"}</button></div></form></div></main>;
}

export function CheckoutStatusPage() {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const token = params.get("token") || sessionStorage.getItem("gesttech-pending-checkout") || "";
  const checkout = useQuery({ queryKey: ["billing-checkout-status", token], queryFn: () => getCheckoutStatus(token), enabled: !!token, refetchInterval: query => query.state.data?.status === "pending" ? 5000 : false });
  const data = checkout.data;
  const pix = useQuery({ queryKey: ["billing-checkout-pix", token], queryFn: () => getPixInstruction(token), enabled: !!token && data?.status === "pending" && data?.payment_method === "pix", refetchInterval: query => query.state.data && "payload" in query.state.data ? false : 10000 });
  const instruction = pix.data && "payload" in pix.data ? pix.data : null;
  const refreshSession = async () => { await queryClient.invalidateQueries({ queryKey: ["session"] }); await getSession().then(session => queryClient.setQueryData(["session"], session)).catch(() => undefined); };
  const copyPix = async () => { if (!instruction) return; try { await navigator.clipboard.writeText(instruction.payload); setCopied(true); } catch { setCopied(false); } };
  return <main className="billing-status-page"><SandboxBanner /><div className={`billing-status-card ${data?.status === "pending" && data.payment_method === "pix" ? "billing-status-pix" : ""}`}><Link to="/" className="billing-brand">gest<span>tech</span></Link>{!token ? <><h1>Compra não encontrada</h1><p>Abra o link recebido ao iniciar sua assinatura.</p><Link className="button button-secondary" to="/">Voltar ao início</Link></> : checkout.isError ? <><h1>Não foi possível consultar</h1><p>{errorMessage(checkout.error)}</p><button className="button button-secondary" onClick={() => void checkout.refetch()}>Tentar novamente</button></> : !data ? <p>Consultando o pagamento…</p> : data.status === "paid" ? <><span className="billing-success-icon">✓</span><h1>Pagamento confirmado</h1>{data.kind === "first_company" && !data.email_verified ? <><p>Pagamento confirmado. Para liberar a conta, confirme o link enviado ao seu e-mail.</p><Link className="button button-secondary" to="/verify-email">Reenviar confirmação</Link></> : <><p>{data.kind === "extra_number" ? "Pagamento confirmado. A vaga adicional está disponível para conectar um novo número nesta empresa." : "Seu acesso foi liberado. Entre com o e-mail e a senha cadastrados."}</p><Link className="button button-primary" to={data.kind === "extra_number" ? "/numbers" : data.can_login ? "/login" : "/dashboard"} onClick={() => { void refreshSession(); }}>{data.kind === "extra_number" ? "Conectar número" : "Acessar o Gest Tech"}</Link></>}</> : data.status === "pending" ? <><div className="billing-status-heading"><span className="billing-status-eyebrow">ASSINATURA MENSAL</span><h1>{data.payment_method === "pix" ? "Pague com Pix" : "Aguardando pagamento"}</h1><p>{data.payment_method === "pix" ? "Escaneie o QR Code ou copie o código no aplicativo do seu banco. Cada mensalidade terá uma nova cobrança." : "O acesso será liberado assim que o pagamento for confirmado. Esta página atualiza automaticamente."}</p></div><div className="billing-status-amount"><span>Valor desta mensalidade</span><strong>{price(data.amount)}</strong></div>{data.payment_method === "pix" ? <div className="billing-pix-panel">{instruction ? <><img className="billing-pix-qr" src={`data:image/png;base64,${instruction.encoded_image}`} alt="QR Code da cobrança Pix" /><label htmlFor="billing-pix-code">Pix Copia e Cola</label><div className="billing-pix-copy"><input id="billing-pix-code" readOnly value={instruction.payload} onFocus={event => event.currentTarget.select()} /><button className="button button-primary" type="button" onClick={() => void copyPix()}><Copy size={16} />{copied ? "Copiado" : "Copiar código"}</button></div><small>Confira o valor e o recebedor no aplicativo do banco antes de pagar.</small></> : <div className="billing-pix-wait" role="status"><QrCode size={29} /><strong>{pix.isError ? "Não foi possível carregar o QR Code" : "Preparando sua cobrança Pix"}</strong><p>{pix.isError ? "Tente consultar novamente. Nenhuma nova cobrança será criada." : "Aguarde alguns segundos. O QR Code aparecerá aqui automaticamente."}</p><button className="button button-secondary" type="button" onClick={() => void pix.refetch()}>Consultar cobrança</button></div>}</div> : data.checkout_url && <a className="button button-primary" href={data.checkout_url}>Ir para o pagamento seguro</a>}<div className="billing-status-footer"><span role="status"><span className="billing-pending-dot" /> Aguardando confirmação do Asaas</span><button className="button button-secondary" onClick={() => { void checkout.refetch(); if (data.payment_method === "pix") void pix.refetch(); }}>Atualizar situação</button></div></> : <><h1>Compra em análise</h1><p>{data.status === "review" ? "Precisamos conciliar esta tentativa antes de iniciar outra cobrança. Contate o suporte." : "Este checkout foi cancelado ou expirou. Inicie uma nova compra para continuar."}</p><Link className="button button-secondary" to="/">Voltar ao início</Link></>}</div></main>;
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [email, setEmail] = useState("");
  const confirm = useMutation({ mutationFn: () => confirmEmail(token) });
  const resend = useMutation({ mutationFn: () => resendEmail(email) });
  return <main className="billing-status-page"><SandboxBanner /><div className="billing-status-card"><Link to="/" className="billing-brand">gest<span>tech</span></Link><h1>Confirme seu e-mail</h1><p>Precisamos confirmar que este endereço pertence a você antes de liberar o acesso ao CRM.</p>{token && !confirm.isSuccess && <><button className="button button-primary" disabled={confirm.isPending} onClick={() => confirm.mutate()}>{confirm.isPending ? "Confirmando…" : "Confirmar meu e-mail"}</button>{confirm.isError && <p className="billing-error" role="alert">{errorMessage(confirm.error)}</p>}</>}{confirm.isSuccess && <><p>E-mail confirmado. Se você iniciou o teste grátis, já pode entrar enquanto o prazo estiver válido. Para uma assinatura, aguarde a confirmação do pagamento.</p><Link className="button button-primary" to="/login">Acessar minha conta</Link><Link className="button button-secondary" to="/checkout/status">Consultar pagamento</Link></>}<form onSubmit={e => { e.preventDefault(); resend.mutate(); }}><label>E-mail do cadastro<input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><button className="button button-secondary" disabled={resend.isPending}>Reenviar link</button></form>{resend.isSuccess && <p>Se houver um cadastro pendente, enviaremos um novo link.</p>}{resend.isError && <p className="billing-error" role="alert">{errorMessage(resend.error)}</p>}</div></main>;
}

export function AddCompanyPage() {
  const navigate = useNavigate();
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: getPublicPrices, staleTime: 60_000 });
  const profileStatus = useQuery({ queryKey: ["billing-profile-status"], queryFn: getBillingProfileStatus });
  const [profile, setProfile] = useState<BillingProfile>(blankProfile);
  const [payment, setPayment] = useState<PaymentDetails>(blankPayment);
  const [companyName, setCompanyName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [requestKey, setRequestKey] = useState(key);
  const [error, setError] = useState("");
  const purchase = useMutation({ mutationFn: () => createExtraCompany(companyName, payment, profileStatus.data?.configured ? undefined : profile, billingEmail, requestKey), onSuccess: checkout => goCheckout(checkout, navigate), onError: e => setError(errorMessage(e)) });
  if (prices.isError) return <PriceUnavailable retry={() => void prices.refetch()} />;
  return <div className="page-stack billing-add-company"><SandboxBanner /><div className="commercial-heading"><div><small>MAIS UM ESPAÇO</small><h1>Adicionar empresa</h1><p>Uma nova empresa terá contatos, arquivos, IA e {prices.data?.included_numbers ?? "—"} {prices.data?.included_numbers === 1 ? "número incluído" : "números incluídos"}.</p></div></div><div className="panel billing-add-panel"><strong>{prices.data ? price(prices.data.extra_company_price) : "valor em consulta"}/mês por empresa adicional</strong><p>O novo espaço aparece na sua lista depois da confirmação do pagamento.</p><form onSubmit={e => { e.preventDefault(); setError(""); purchase.mutate(); }}><label>Nome da nova empresa<input required value={companyName} onChange={e => { setCompanyName(e.target.value); setRequestKey(key()); }} /></label>{profileStatus.data && !profileStatus.data.configured && <><h2>Dados de cobrança</h2><ProfileFields value={profile} onChange={value => { setProfile(value); setRequestKey(key()); }} /></>}{profileStatus.data?.email_required && <label>E-mail de cobrança<input required type="email" autoComplete="email" value={billingEmail} onChange={e => { setBillingEmail(e.target.value); setRequestKey(key()); }} /></label>}<PaymentFields value={payment} onChange={value => { setPayment(value); setRequestKey(key()); }} />{error && <p className="billing-error" role="alert">{error}</p>}<div className="billing-form-actions"><Link className="button button-secondary" to="/dashboard">Voltar</Link><button className="button button-primary" disabled={purchase.isPending || profileStatus.isLoading || !prices.data?.checkout_enabled}>{purchase.isPending ? "Preparando…" : "Continuar para pagamento"}</button></div></form></div></div>;
}

export function AddNumberPage({ companyId, companyName }: { companyId: string; companyName: string }) {
  const navigate = useNavigate();
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: getPublicPrices, staleTime: 60_000 });
  const profileStatus = useQuery({ queryKey: ["billing-profile-status"], queryFn: getBillingProfileStatus });
  const [profile, setProfile] = useState<BillingProfile>(blankProfile);
  const [payment, setPayment] = useState<PaymentDetails>(blankPayment);
  const [billingEmail, setBillingEmail] = useState("");
  const [requestKey, setRequestKey] = useState(key);
  const [error, setError] = useState("");
  const purchase = useMutation({
    mutationFn: () => createExtraNumber(companyId, payment, profileStatus.data?.configured ? undefined : profile, billingEmail, requestKey),
    onSuccess: checkout => goCheckout(checkout, navigate),
    onError: cause => setError(errorMessage(cause)),
  });
  if (prices.isError) return <PriceUnavailable retry={() => void prices.refetch()} />;
  return <div className="page-stack billing-add-company">
    <SandboxBanner />
    <div className="commercial-heading"><div><small>MAIS UM CANAL</small><h1>Adicionar número do WhatsApp</h1><p>O novo número pertencerá à empresa {companyName} e usará o espaço de trabalho e a base de conhecimento dela.</p></div></div>
    <div className="panel billing-add-panel">
      <strong>{prices.data ? price(prices.data.extra_number_price) : "valor em consulta"}/mês por número adicional</strong>
      <p>Você poderá conectar o número após a confirmação do pagamento. Para outro segmento, contrate uma empresa separada.</p>
      <form onSubmit={event => { event.preventDefault(); setError(""); purchase.mutate(); }}>
        {profileStatus.data && !profileStatus.data.configured && <><h2>Dados de cobrança</h2><ProfileFields value={profile} onChange={value => { setProfile(value); setRequestKey(key()); }} /></>}
        {profileStatus.data?.email_required && <label>E-mail de cobrança<input required type="email" autoComplete="email" value={billingEmail} onChange={event => { setBillingEmail(event.target.value); setRequestKey(key()); }} /></label>}
        <PaymentFields value={payment} onChange={value => { setPayment(value); setRequestKey(key()); }} />{error && <p className="billing-error" role="alert">{error}</p>}
        <div className="billing-form-actions"><Link className="button button-secondary" to="/numbers">Voltar</Link><button className="button button-primary" disabled={purchase.isPending || profileStatus.isLoading || !prices.data?.checkout_enabled}>{purchase.isPending ? "Preparando…" : "Continuar para pagamento"}</button></div>
      </form>
    </div>
  </div>;
}
