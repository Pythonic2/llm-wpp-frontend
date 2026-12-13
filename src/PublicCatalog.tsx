import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { ArrowRight, Check, CircleCheck, Clock, CreditCard, LockKeyhole, Minus, Package, Plus, QrCode, Search, ShoppingBag, Store, Wrench } from "lucide-react";
import { errorMessage, http } from "./api";
import "./store.css";

type Environment = "production" | "sandbox";
interface Item {
  id: string; name: string; description: string; category: string; kind: "product" | "service";
  unit: string; unit_id: string; unit_name: string; variants: string[];
  image_url: string; price_mode: "fixed" | "from" | "quote"; price: string | null; buyable: boolean;
}
type Catalog = { company_name: string; logo_url: string; single: boolean; environment: Environment | null; items: Item[] };
type Line = { item: Item; variant: string; quantity: number };
interface Purchase {
  token: string; company_name: string; environment: Environment; status: string; total: string;
  items: { name: string; quantity: number; line_total: string }[]; provider_url: string;
}
const money = (n: string | number) => Number(n).toLocaleString("pt-BR", { currency: "BRL", style: "currency" });
const cents = (line: Line) => Math.round(Number(line.item.price) * 100) * line.quantity;
const key = (line: Line) => line.item.id + "/" + line.variant;
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const pending = "A confirmação pode levar alguns minutos. Se já pagou, aguarde antes de tentar de novo.";

function Notice({ children }: { children: string }) {
  return <main className="store-page"><div className="store-notice" role="status"><Store size={32} /><h1>{children}</h1></div></main>;
}

export function PublicCatalog() {
  const { token = "" } = useParams();
  const path = "/public/catalogs/" + encodeURIComponent(token) + "/";
  const shop = useQuery({
    queryKey: ["public-catalog", token], queryFn: async () => (await http.get<Catalog>(path)).data,
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, gcTime: 0,
  });
  if (shop.isPending) return <Notice>Carregando catálogo…</Notice>;
  if (shop.isError) return <Notice>Catálogo indisponível. Confira o link com a loja.</Notice>;
  return <Storefront key={token} catalog={shop.data} path={path} />;
}

function Storefront({ catalog, path }: { catalog: Catalog; path: string }) {
  const [cart, setCart] = useState<Line[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [variants, setVariants] = useState<Record<string, string>>({});
  const [method, setMethod] = useState("credit_card");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const attempt = useRef({ body: "", id: "" });
  const { company_name, logo_url, items, single, environment } = catalog;
  const categories = [...new Set(items.map(i => i.category).filter(Boolean))];
  const filtered = items.filter(i => (!filter || i.category === filter) && normalize(i.name + " " + i.description).includes(normalize(search.trim())));
  const multiUnit = new Set(items.map(i => i.unit_id)).size > 1;
  const total = money(cart.reduce((sum, line) => sum + cents(line), 0) / 100);
  const count = cart.reduce((sum, line) => sum + line.quantity, 0);
  const checkout = useMutation({
    mutationFn: async () => {
      const payload = {
        environment, method, ...(environment === "production" ? { name: name.trim(), phone: phone.replace(/\D/g, "") } : {}),
        items: cart.map(line => ({ id: line.item.id, quantity: line.quantity, expected_price: line.item.price, variant: line.variant })),
      };
      const body = JSON.stringify(payload);
      if (attempt.current.body !== body) attempt.current = { body, id: crypto.randomUUID() };
      const { data } = await http.post<Purchase>(path + "checkout/", { ...payload, request_id: attempt.current.id });
      if (data.environment !== environment) throw new Error("O ambiente mudou. Atualize a vitrine.");
      if (data.status === "ready") {
        const dest = new URL(data.provider_url);
        if (dest.protocol !== "https:" || dest.username || dest.password || dest.port ||
            !/^(?:(?:www|sandbox)\.)?mercadopago\.com(?:\.br)?$/.test(dest.hostname)) {
          throw new Error("Endereço de pagamento inválido. Consulte a loja.");
        }
        window.location.assign(dest.href);
      } else window.location.assign("/compra/" + encodeURIComponent(data.token));
    }, retry: false,
  });
  function adjust(line: Line, delta: number) {
    if (checkout.isPending) return;
    checkout.reset();
    setCart(rows => {
      const found = rows.find(r => key(r) === key(line));
      if (!found) return delta > 0 && rows.length < 30 ? [...rows, { ...line, quantity: 1 }] : rows;
      return rows.map(r => r === found ? { ...r, quantity: Math.min(99, r.quantity + delta) } : r).filter(r => r.quantity > 0);
    });
  }
  function quantity(line: Line) {
    return <div className="store-qty">
      <button type="button" aria-label={"Diminuir " + line.item.name} disabled={checkout.isPending} onClick={() => adjust(line, -1)}><Minus size={15} /></button>
      <b>{line.quantity}</b>
      <button type="button" aria-label={"Aumentar " + line.item.name} disabled={checkout.isPending || line.quantity >= 99} onClick={() => adjust(line, 1)}><Plus size={15} /></button>
    </div>;
  }
  return <main className="store-page">
    <header><div className="store-width store-row">
      <div className="store-brand">{logo_url ? <img src={logo_url} alt="" /> : <span><Store size={23} /></span>}<strong>{company_name}</strong></div>
      {!!count && <a className="store-jump" href="#sacola"><ShoppingBag size={17} />{count} · {total}</a>}
    </div></header>
    <div className="store-width store-body">
      <div className="store-row store-heading">
        <h1>{single ? "Detalhes do item" : "Catálogo"}</h1>
        {!single && items.length > 0 && <label className="store-search"><Search size={18} /><input type="search" value={search}
          onChange={e => setSearch(e.target.value)} placeholder="Buscar produtos e serviços" aria-label="Buscar produtos e serviços" /></label>}
      </div>
      {environment !== "production" && <p className="store-warning">{environment ?
        "Ambiente de teste. As compras são simuladas e não geram cobrança real." : "A loja ainda não está recebendo pagamentos online."}</p>}
      <div className="store-layout">
        <section aria-label="Itens disponíveis">
          {!single && categories.length > 0 && <div className="store-filters">{["", ...categories].map(category =>
            <button key={category} aria-pressed={filter === category} onClick={() => setFilter(category)}>{category || "Todos"}</button>)}</div>}
          {!filtered.length && <p className="store-card">{items.length ? "Nenhum resultado. Tente outro termo ou categoria." : "A loja ainda não tem itens disponíveis."}</p>}
          <div className={"store-grid" + (single ? " store-single" : "")}>
            {filtered.map(item => {
              const variant = variants[item.id] ?? "";
              const line = cart.find(row => row.item.id === item.id && row.variant === variant);
              const differentUnit = cart.length > 0 && cart[0].item.unit_id !== item.unit_id;
              return <article key={item.id} className="store-card store-item">
                <div className={"store-photo " + item.kind}>
                  {item.image_url ? <img src={item.image_url} alt={item.name} loading="lazy" /> : item.kind === "service" ? <Wrench /> : <Package />}
                </div>
                <div className="store-copy">
                  <span className="store-tag">{item.category || (item.kind === "service" ? "Serviço" : "Produto")}</span>
                  <h2>{item.name}</h2>
                  {multiUnit && <small>{item.unit_name}</small>}
                  {item.description && <p>{item.description}</p>}
                  <div className="store-price">
                    {item.price == null ? "Sob orçamento" : <>{item.price_mode === "from" && <small>A partir de </small>}{money(item.price)} <small>/ {item.unit}</small></>}
                  </div>
                  {!!environment && item.buyable && <>
                    {!!item.variants.length && <select aria-label={"Variação de " + item.name} value={variant}
                      onChange={e => setVariants({ ...variants, [item.id]: e.target.value })}>
                      <option value="">Escolha uma opção</option>
                      {item.variants.map(v => <option key={v}>{v}</option>)}
                    </select>}
                    {line ? quantity(line) : <button className="store-add" disabled={checkout.isPending || differentUnit || cart.length >= 30 || (!!item.variants.length && !variant)}
                      onClick={() => adjust({ item, variant, quantity: 0 }, 1)}>
                      {differentUnit ? "Outra unidade" : cart.length >= 30 ? "Sacola cheia" : <><Plus size={17} />Adicionar à sacola</>}
                    </button>}
                  </>}
                </div>
              </article>;
            })}
          </div>
        </section>
        <aside className="store-card store-bag" id="sacola">
          <h2><ShoppingBag size={20} />Sua sacola</h2>
          {!cart.length ? <p>{environment ? "Adicione um item para começar." : "Pagamento online indisponível."}</p> :
            <form onSubmit={e => { e.preventDefault(); if (!checkout.isPending) checkout.mutate(); }}>
              {multiUnit && <p>{cart[0].item.unit_name} · Uma unidade por compra</p>}
              {cart.map(line => <div className="store-line" key={key(line)}>
                <strong>{line.item.name}{line.variant && " · " + line.variant}</strong>
                <div className="store-row">{quantity(line)}<b>{money(cents(line) / 100)}</b></div>
              </div>)}
              <div className="store-row store-total">Total <strong>{total}</strong></div>
              <fieldset disabled={checkout.isPending}>
                {environment === "production" && <>
                  <label>Nome<input autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
                  <label>Telefone com DDD<input type="tel" autoComplete="tel" required value={phone} maxLength={15} pattern="[0-9]{10,15}" placeholder="Somente números"
                    onChange={e => setPhone(e.target.value.replace(/\D/g, ""))} /></label>
                  <small>A loja usará esses dados para identificar sua compra e entrar em contato.</small>
                </>}
                <div className="store-method" role="group" aria-label="Forma de pagamento">
                  <button type="button" aria-pressed={method === "credit_card"} onClick={() => setMethod("credit_card")}><CreditCard size={17} />Crédito</button>
                  <button type="button" aria-pressed={method === "pix"} onClick={() => setMethod("pix")}><QrCode size={17} />Pix</button>
                </div>
                {checkout.isError && <p role="alert">{errorMessage(checkout.error)}</p>}
                <button className="store-pay" type="submit">
                  {checkout.isPending ? "Abrindo checkout…" : environment === "sandbox" ? "Testar pagamento" : "Ir para pagamento"}<ArrowRight size={18} />
                </button>
                <small className="store-secure"><LockKeyhole size={13} />Pagamento via Mercado Pago</small>
              </fieldset>
            </form>}
        </aside>
      </div>
    </div>
    {!!count && <a className="store-mobile" href="#sacola"><ShoppingBag size={18} />Ver sacola ({count})<strong>{total}</strong></a>}
  </main>;
}

export function PublicPurchase() {
  const { token = "" } = useParams();
  const result = useQuery({
    queryKey: ["catalog-purchase", token],
    queryFn: async () => (await http.post<Purchase>("/public/purchases/" + encodeURIComponent(token) + "/")).data,
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, gcTime: 0,
  });
  if (result.isPending) return <Notice>Verificando pagamento…</Notice>;
  const order = result.data;
  const status = order?.status ?? "unknown";
  const title: Record<string, string> = {
    paid: "Pagamento confirmado", refunded: "Pagamento estornado", expired: "Checkout expirado",
    review: "Pagamento em análise", unknown: "Não foi possível confirmar o pagamento",
  };
  const waiting = !["paid", "refunded", "expired"].includes(status);
  return <main className="store-page">
    <section className="store-card store-receipt">
      {status === "paid" ? <CircleCheck size={40} /> : <Clock size={40} />}
      {order && <p>{order.company_name}</p>}
      <h1>{title[status] ?? "Aguardando pagamento"}</h1>
      {order?.environment === "sandbox" && <p className="store-warning">Compra de teste. Sem cobrança real.</p>}
      {order?.items.map((line, i) => <div key={i} className="store-row store-line">
        <span>{line.quantity} × {line.name}</span><b>{money(line.line_total)}</b>
      </div>)}
      {order && <div className="store-row store-total">Total <strong>{money(order.total)}</strong></div>}
      {waiting && <><p>{status === "review" ? "Consulte a loja antes de tentar outro pagamento." : pending}</p>
        <button className="store-add" disabled={result.isFetching} onClick={() => void result.refetch()}>
          <Check size={16} />{result.isFetching ? "Verificando…" : "Verificar novamente"}
        </button></>}
    </section>
  </main>;
}
