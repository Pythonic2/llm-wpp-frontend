import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MerchantOrders } from "./MerchantOrders";
import { PaymentIntegrations } from "./PaymentIntegrations";
import * as api from "./api";
import { getCatalogItem, listCatalog, type CatalogItem } from "./commercialApi";
import type { Order } from "./types";

vi.mock("./api", async () => ({
  ...await vi.importActual<typeof import("./api")>("./api"),
  listOrders: vi.fn(), orderCheckoutAction: vi.fn(), getCheckoutBranding: vi.fn(), reviewOrder: vi.fn(),
  listPaymentIntegrations: vi.fn(), uploadCheckoutLogo: vi.fn(),
}));
vi.mock("./commercialApi", () => ({ getCatalogItem: vi.fn(), listCatalog: vi.fn() }));


const link = location.origin + "/order/52b8ac54-06c9-482e-81b2-c71b55cb2b00";
const result = { checkout_url: link, checkout_state: "ready", notice_status: "not_sent", notice_error: "" };
const writeText = vi.fn();
function setup(state = "", settings = false, overrides: Partial<Order> = {}) {
  const order: Order = { id: "order-1", customer_name: "Cliente", status: "approved", items: [], payment_provider: "mercado_pago",
    payment_method: "credit_card", customer_notice_status: "not_sent", checkout_state: state,
    conversation: 1, contact_id: 1, customer_phone: "", total: "90.00", requested_for: "", notes: "", summary: "",
    approved_by: null, decided_at: null, customer_notice_error: "", customer_notice_sent_at: null,
    created_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z", ...overrides };
  vi.mocked(api.listOrders).mockResolvedValue({ count: 1, previous: null, next: null, results: [order] });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}>{settings ? <PaymentIntegrations companyId="co" /> :
    <MerchantOrders companyId="co" canDecide />}</QueryClientProvider></MemoryRouter>);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it("exibe o texto do cliente e a sugestão original depois de trocar o item na conferência", async () => {
  setup("", false, {
    status: "awaiting_approval", total: null,
    items: [{ catalog_item_id: "replacement", name: "Locação de chopeira", kind: "service", quantity: "1", reviewed: false }],
    request_context: {
      messages: [{ message_id: 10, text: "Quero comprar uma chopeira." }],
      question: { message_id: 11, text: "Podemos seguir com seu pedido de Chopeira?" },
      reply: { message_id: 12, text: "Sim, pode seguir." },
      suggested_items: [{ catalog_item_id: "original", name: "Chopeira", kind: "product", quantity: "1", evidence_message_id: 10 }],
    },
  });
  const context = await screen.findByText("Solicitação e confirmação do cliente");
  expect(context.closest("details")).toHaveAttribute("open");
  expect(screen.getByText("Quero comprar uma chopeira.")).toBeVisible();
  expect(screen.getByText("Podemos seguir com seu pedido de Chopeira?")).toBeVisible();
  expect(screen.getByText("Sim, pode seguir.")).toBeVisible();
  expect(screen.getByText("1 × Chopeira · Produto")).toBeVisible();
  expect(screen.getByText("Locação de chopeira")).toBeVisible();
  expect(screen.getByRole("button", { name: "Aprovar" })).toBeDisabled();
});

it("busca e troca um produto pelo serviço escolhido na conferência", async () => {
  vi.mocked(api.listPaymentIntegrations).mockResolvedValue([]);
  vi.mocked(listCatalog).mockImplementation(async (_company, filters) => ({
    count: 1, next: null, previous: null,
    results: filters?.search === "Instalação" ? [
      { id: "service", name: "Instalação", kind: "service", is_active: true, sale_price: "80.00" } as CatalogItem,
    ] : [],
  }));
  setup("", false, { status: "awaiting_approval", items: [{ catalog_item_id: "product", name: "Chopeira" }] });
  fireEvent.click(await screen.findByRole("button", { name: "Conferir itens e pagamento" }));
  expect(screen.getByLabelText("Produto ou serviço")).toHaveValue("product");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Instalação" } });
  await screen.findByRole("option", { name: "Instalação · Serviço" });
  fireEvent.change(screen.getByLabelText("Produto ou serviço"), { target: { value: "service" } });
  expect(screen.getByLabelText("Produto ou serviço")).toHaveValue("service");
  expect(screen.getByLabelText("Valor unitário (R$)")).toHaveValue(80);
  expect(screen.getByRole("button", { name: "Salvar conferência e condições" })).toBeDisabled();
});

it.each([
  ["149.90", "349.90", null, 149.9],
  [null, "349.90", null, 349.9],
  [null, null, null, null],
  ["149.90", "349.90", "120.00", 120],
] as const)("preenche o valor do item associado (%s, %s, %s)", async (promotion, sale, saved, expected) => {
  vi.mocked(listCatalog).mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  vi.mocked(getCatalogItem).mockResolvedValue({ id: "crm", is_active: true, promotional_price: promotion, sale_price: sale } as CatalogItem);
  vi.mocked(api.listPaymentIntegrations).mockResolvedValue([]);
  setup("", false, { status: "awaiting_approval", items: [{ catalog_item_id: "crm", name: "CRM", unit_price: saved }] });
  fireEvent.click(await screen.findByRole("button", { name: "Conferir itens e pagamento" }));
  const price = screen.getByLabelText("Valor unitário (R$)");
  await waitFor(() => expect(price).toHaveValue(expected));
  if (expected === null) return;
  fireEvent.change(price, { target: { value: "130" } });
  fireEvent.change(screen.getByLabelText("Desconto (R$)"), { target: { value: "10" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Conferi a associação/ }));
  fireEvent.click(screen.getByRole("button", { name: "Salvar conferência e condições" }));
  await waitFor(() => expect(api.reviewOrder).toHaveBeenCalledWith("co", "order-1", expect.objectContaining({
    items: [expect.objectContaining({ unit_price: "130", discount_amount: "10", reviewed: true })],
  })));
});

describe("Checkout de pedidos", () => {
  it("copia o link no primeiro clique sem mandar mensagem e limita os controles ao envio e à cópia", async () => {
    vi.mocked(api.orderCheckoutAction).mockResolvedValue(result);
    setup();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar link de checkout" }));
    await screen.findByText("Link de checkout copiado.");
    expect(writeText).toHaveBeenCalledWith(link);
    expect(api.orderCheckoutAction).toHaveBeenCalledExactlyOnceWith("co", "order-1", "link");
    expect(screen.queryByText(/Gerar|Consultar pagamento|Histórico de envio|Visualizar checkout/i)).toBeNull();
    await waitFor(() => expect(screen.getByText("Enviar pedido ao cliente")).toBeEnabled());
    fireEvent.click(screen.getByText("Enviar pedido ao cliente"));
    await waitFor(() => expect(api.orderCheckoutAction).toHaveBeenLastCalledWith("co", "order-1", "send"));
  });
  it("nunca copia o webhook ou uma origem externa", async () => {
    vi.mocked(api.orderCheckoutAction).mockResolvedValue({ ...result, checkout_url: location.origin + "/api/webhooks/merchant/mercado-pago/" });
    setup();
    fireEvent.click(await screen.findByText("Copiar link de checkout"));
    await screen.findByRole("alert");
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Link de checkout")).toBeNull();
  });
  it("oferece o endereço selecionável quando o navegador bloqueia a área de transferência", async () => {
    vi.mocked(api.orderCheckoutAction).mockResolvedValue(result);
    writeText.mockRejectedValueOnce(new Error("denied"));
    setup();
    fireEvent.click(await screen.findByText("Copiar link de checkout"));
    expect(await screen.findByLabelText("Link de checkout")).toHaveValue(link);
    expect(screen.queryByText("Link de checkout copiado.")).toBeNull();
  });
  it("sincroniza o pagamento ao abrir o pedido e remove os controles depois da baixa", async () => {
    vi.mocked(api.orderCheckoutAction).mockResolvedValue({ ...result, checkout_state: "paid" });
    setup("ready");
    await screen.findByText(/Cartão de crédito · Pago/);
    expect(api.orderCheckoutAction).toHaveBeenCalledExactlyOnceWith("co", "order-1", "status");
    expect(screen.queryByText("Copiar link de checkout")).toBeNull();
    expect(screen.queryByText("Enviar pedido ao cliente")).toBeNull();
  });
  it("troca o ambiente do Mercado Pago e limpa as credenciais digitadas", async () => {
    vi.mocked(api.listPaymentIntegrations).mockResolvedValue([]);
    vi.mocked(api.getCheckoutBranding).mockResolvedValue({ checkout_logo_asset_id: null });
    setup("", true);
    const sandbox = await screen.findByRole("radio", { name: "Teste" });
    const production = screen.getByRole("radio", { name: "Produção" });
    const token = screen.getByLabelText("Access Token");
    const secret = screen.getByLabelText("Chave secreta dos Webhooks");
    const save = screen.getByRole("button", { name: "Salvar e testar token" });

    expect(sandbox).toBeChecked();
    fireEvent.change(token, { target: { value: "token-ficticio" } });
    fireEvent.change(secret, { target: { value: "chave-ficticia" } });
    expect(save).toBeEnabled();

    fireEvent.click(production);
    expect(production).toBeChecked();
    expect(sandbox).not.toBeChecked();
    expect(token).toHaveValue("");
    expect(secret).toHaveValue("");
    expect(save).toBeDisabled();
  });
  it("envia o logotipo em uma seção própria e mantém as credenciais fechadas", async () => {
    vi.mocked(api.listPaymentIntegrations).mockResolvedValue([{ provider: "mercado_pago", environment: "sandbox", state: "connected", payments_enabled: true } as api.PaymentIntegration]);
    vi.mocked(api.getCheckoutBranding).mockResolvedValue({ checkout_logo_asset_id: null });
    vi.mocked(api.uploadCheckoutLogo).mockResolvedValue({ checkout_logo_asset_id: "logo" });
    setup("", true);
    await screen.findByText("Conectado");
    expect(screen.queryByLabelText("Access Token")).toBeNull();
    const file = new File(["test"], "logo.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Arquivo do logotipo"), { target: { files: [file] } });
    expect(await screen.findByAltText("Logotipo atual do checkout")).toHaveAttribute("src", "/api/v1/companies/co/media-assets/logo/download/");
    expect(api.uploadCheckoutLogo).toHaveBeenCalledWith("co", file);
  });
});
