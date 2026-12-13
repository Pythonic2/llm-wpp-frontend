import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MerchantOrders } from "./MerchantOrders";
import { PaymentIntegrations } from "./PaymentIntegrations";
import * as api from "./api";
import type { Order } from "./types";

vi.mock("./api", async () => ({
  ...await vi.importActual<typeof import("./api")>("./api"),
  listOrders: vi.fn(), orderCheckoutAction: vi.fn(), getCheckoutBranding: vi.fn(),
  listPaymentIntegrations: vi.fn(), uploadCheckoutLogo: vi.fn(),
}));

const link = location.origin + "/order/52b8ac54-06c9-482e-81b2-c71b55cb2b00";
const result = { checkout_url: link, checkout_state: "ready", notice_status: "not_sent", notice_error: "" };
const writeText = vi.fn();
function setup(state = "", settings = false) {
  const order: Order = { id: "order-1", customer_name: "Cliente", status: "approved", items: [], payment_provider: "mercado_pago",
    payment_method: "credit_card", customer_notice_status: "not_sent", checkout_state: state,
    conversation: 1, contact_id: 1, customer_phone: "", total: "90.00", requested_for: "", notes: "", summary: "",
    approved_by: null, decided_at: null, customer_notice_error: "", customer_notice_sent_at: null,
    created_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z" };
  vi.mocked(api.listOrders).mockResolvedValue({ count: 1, previous: null, next: null, results: [order] });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}>{settings ? <PaymentIntegrations companyId="co" /> :
    <MerchantOrders companyId="co" canDecide />}</QueryClientProvider></MemoryRouter>);
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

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
