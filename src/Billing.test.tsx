import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddCompanyPage, CheckoutStatusPage, ExtraNumberPurchase, ExtraUnitPurchase, LandingPage, SignupPage, VerifyEmailPage } from "./Billing";
import { http } from "./api";

vi.mock("./api", () => ({
  http: { get: vi.fn(), post: vi.fn() },
  companyPath: (id: string, path: string) => `/companies/${id}/${path}`,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Erro",
  getSession: vi.fn(),
}));

function renderPage(path: string, element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes><Route path={path.split("?")[0]} element={element} /></Routes></MemoryRouter></QueryClientProvider>);
}

describe("Cadastro e confirmação de assinatura", () => {
  const prices = { first_company_price: "149.90", extra_company_price: "89.90", extra_unit_price: "89.90", extra_number_price: "29.90", included_numbers: 1, included_business_units: 1, provider_name: "Mercado Pago", test_mode: true, checkout_enabled: true };
  beforeEach(() => {
    vi.resetAllMocks(); sessionStorage.clear();
    vi.mocked(http.get).mockImplementation(async () => ({ data: prices }));
  });
  afterEach(cleanup);

  it("mostra os preços e o número incluído antes do cadastro", async () => {
    renderPage("/", <LandingPage />);
    expect(await screen.findByText(/R\$ 149,90/)).toBeInTheDocument();
    expect(screen.getByText(/Uma empresa com 1 negócio e 1 número de WhatsApp/)).toBeInTheDocument();
    expect(screen.getByText(/Cada unidade adicional com um número custa R\$ 89,90\/mês; cada número extra custa/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Criar minha conta" })).toHaveAttribute("href", "/signup");
  });

  it("mostra o preço atualizado recebido do backend", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { ...prices, first_company_price: "279.90" } });
    renderPage("/", <LandingPage />);
    expect(await screen.findByText(/R\$ 279,90/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$ 149,90/)).not.toBeInTheDocument();
  });

  it("mantém o checkout pendente sem liberar o CRM pelo retorno do navegador", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { status: "pending", kind: "first_company", amount: "149.90", checkout_url: "https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=example", can_login: false } });
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText("Aguardando pagamento")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acessar o Gest Tech" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o pagamento seguro" })).toHaveAttribute("href", "https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=example");
  });

  it("mantém pagamento confirmado sem acesso até confirmar o e-mail", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { status: "paid", kind: "first_company", amount: "149.90", checkout_url: "", can_login: false, email_verified: false } });
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText(/confirme o link enviado ao seu e-mail/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acessar o Gest Tech" })).not.toBeInTheDocument();
  });

  it("confirma o e-mail com ação explícita", async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { verified: true } });
    renderPage("/verify-email?token=abc", <VerifyEmailPage />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar meu e-mail" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/public/verify-email/", { token: "abc" }));
    expect(await screen.findByText(/E-mail confirmado/)).toBeInTheDocument();
  });

  it("expõe erro de cadastro sem inventar pagamento confirmado", async () => {
    vi.mocked(http.post).mockRejectedValue(new Error("Falha simulada"));
    renderPage("/signup", <SignupPage />);
    await screen.findByText(/R\$ 149,90/);
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "maria@example.com" } });
    fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "SenhaSegura123!" } });
    fireEvent.change(screen.getByLabelText("Nome da empresa ou negócio"), { target: { value: "Ateliê" } });
    fireEvent.change(screen.getByLabelText("Nome completo ou razão social"), { target: { value: "Maria da Silva" } });
    expect(screen.queryByLabelText("CPF ou CNPJ")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledOnce());
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha simulada");
  });

  it("pede e-mail de cobrança para uma conta legada e envia no checkout", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/public/prices/" ? prices : { configured: true, email_required: true } }));
    vi.mocked(http.post).mockRejectedValue(new Error("Falha simulada"));
    renderPage("/companies/new", <AddCompanyPage />);
    expect(await screen.findByLabelText("E-mail de cobrança")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome da nova empresa"), { target: { value: "Empresa extra" } });
    fireEvent.change(screen.getByLabelText("E-mail de cobrança"), { target: { value: "cobranca@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(
      "/billing/extra-company/",
      { company_name: "Empresa extra", billing_email: "cobranca@example.com" },
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }) }),
    ));
  });

  it("inicia compra de unidade dentro da empresa, sem criá-la antecipadamente", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/billing/profile/status/" ? { configured: true, email_required: false } : url === "/public/prices/" ? prices : { can_purchase: true, extra_unit_price: "89.90", extra_number_price: "29.90" } }));
    vi.mocked(http.post).mockRejectedValue(new Error("Pagamento indisponível"));
    renderPage("/settings", <ExtraUnitPurchase companyId="empresa-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Adicionar unidade/ }));
    fireEvent.change(screen.getByLabelText("Nome da nova unidade"), { target: { value: "Eventos" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(
      "/companies/empresa-1/billing/extra-unit/",
      { name: "Eventos" }, expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }) }),
    ));
  });

  it("informa que compras de teste estão bloqueadas no site público", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/billing/profile/status/" ? { configured: true, email_required: false } : url === "/public/prices/" ? { ...prices, checkout_enabled: false } : { can_purchase: true, extra_unit_price: "89.90", extra_number_price: "29.90" } }));
    renderPage("/settings", <ExtraUnitPurchase companyId="empresa-1" />);
    expect(await screen.findByRole("button", { name: /Adicionar unidade/ })).toBeDisabled();
    expect(screen.getByText(/A contratação de teste está indisponível neste site público/)).toBeInTheDocument();
  });

  it("exige escolher a unidade na compra de número adicional", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/billing/profile/status/" ? { configured: true, email_required: false } : url === "/public/prices/" ? prices : { can_purchase: true, number_capacity: 1, active_numbers: 1, included_numbers: 1, extra_number_price: "29.90", unit_numbers: [{ unit_id: "unit-1", unit_name: "Geral", capacity: 1, used: 1 }] } }));
    vi.mocked(http.post).mockRejectedValue(new Error("Pagamento indisponível"));
    renderPage("/numbers", <ExtraNumberPurchase companyId="empresa-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Adicionar vaga/ }));
    expect(screen.getByRole("button", { name: "Ir para pagamento" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Unidade do novo número"), { target: { value: "unit-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Ir para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(
      "/companies/empresa-1/billing/extra-number/",
      { business_unit_id: "unit-1" }, expect.any(Object),
    ));
  });
});
