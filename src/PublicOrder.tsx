import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { errorMessage, getPublicOrderCheckout } from "./api";

const reais = (value: string | number) => Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PublicOrder() {
  const { token = "" } = useParams();
  const query = useQuery({ queryKey: ["public-order", token], queryFn: () => getPublicOrderCheckout(token), enabled: !!token, staleTime: 0, refetchOnWindowFocus: true });
  if (query.isPending) return <main className="public-order"><p>Carregando pedido…</p></main>;
  if (query.isError) return <main className="public-order"><h1>Pedido indisponível</h1><p>{errorMessage(query.error)}</p></main>;
  const order = query.data;
  return <main className="public-order"><section className="panel public-order-card">{order.environment === "sandbox" && <p className="merchant-note warning">Pedido de teste · sem cobrança real</p>}<span className="eyebrow">PEDIDO {order.order_number}</span>{order.logo_url && <img className="public-order-logo" src={order.logo_url} alt={`Logotipo de ${order.company_name}`} />}<h1>{order.company_name}</h1><p>Olá, {order.customer_name || "cliente"}. {order.status === "ready" ? "Confira seu pedido antes de pagar." : "Este é o resumo do seu pedido."}</p>
    <h2>Itens</h2><ul>{order.items.map((item, index) => <li key={index}>{item.image_url && <img className="public-order-image" src={item.image_url} alt={item.name} loading="lazy" />}<span><strong>{item.name}</strong><br />{item.kind === "service" ? "Serviço" : "Produto"} · {item.quantity} × {reais(item.unit_price)}{item.description && <small className="public-order-description">{item.description}</small>}</span><strong>{reais(item.line_total)}</strong></li>)}</ul>
    <div className="public-order-totals"><p>Itens <strong>{reais(order.subtotal)}</strong></p>{Number(order.discount_amount) > 0 && <p>Desconto <strong>− {reais(order.discount_amount)}</strong></p>}{Number(order.surcharge_amount) > 0 && <p>Acréscimos <strong>{reais(order.surcharge_amount)}</strong></p>}{Number(order.shipping_amount) > 0 && <p>Frete/deslocamento <strong>{reais(order.shipping_amount)}</strong></p>}<p className="public-order-grand-total">Total <strong>{reais(order.total)}</strong></p></div>
    <p>Pagamento: {order.payment_method === "pix" ? "Pix" : `Cartão de crédito em até ${order.installments}x`}</p>
    {order.status === "ready" && <a className="button button-primary" href={order.provider_url} rel="noreferrer noopener">Pagar no ambiente seguro do provedor</a>}
    {order.status === "paid" && <p role="status">{order.environment === "sandbox" ? "Pagamento de teste confirmado." : "Pagamento confirmado. Obrigado pela preferência!"}</p>}
    {["cancelled", "expired", "refunded"].includes(order.status) && <p role="status">{order.status === "refunded" ? "O pagamento deste pedido foi reembolsado." : "Este pedido não aceita novos pagamentos."} Entre em contato com a empresa.</p>}
    {["creating", "review"].includes(order.status) && <p role="status">O pagamento ainda está sendo preparado. Solicite atualização à empresa.</p>}
    {order.contact_whatsapp && <p>Precisa de ajuda? Fale com {order.company_name} pelo WhatsApp: {order.contact_whatsapp}.</p>}
  </section></main>;
}
