import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddCompanyPage, AddNumberPage, CheckoutStatusPage, LandingPage, SignupPage, VerifyEmailPage } from "./Billing";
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
  const prices = { first_company_price: "149.90", extra_company_price: "89.90", extra_number_price: "29.90", included_numbers: 1, provider_name: "Asaas", test_mode: true, checkout_enabled: true };
  beforeEach(() => {
    vi.resetAllMocks(); sessionStorage.clear();
    vi.mocked(http.get).mockImplementation(async () => ({ data: prices }));
  });
  afterEach(cleanup);

  it("mostra os preços e o número incluído antes do cadastro", async () => {
    renderPage("/", <LandingPage />);
    expect(await screen.findByText(/R\$ 149,90/)).toBeInTheDocument();
    expect(screen.getByText(/Uma empresa com 1 número de WhatsApp, atendimento organizado/)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 89,90\/mês/)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 29,90\/mês/)).toBeInTheDocument();
    expect(screen.getByText(/número adicional na mesma empresa/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Começar teste grátis" })).toHaveAttribute("href", "#teste-gratis");
  });

  it("cadastra o teste na página inicial sem dados de pagamento", async () => {
    vi.mocked(http.post).mockResolvedValue({ data: { detail: "Confirme seu e-mail." } });
    renderPage("/", <LandingPage />);
    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "Maria Silva" } });
    fireEvent.change(screen.getByLabelText("Nome da empresa"), { target: { value: "Ateliê Maria" } });
    fireEvent.change(screen.getByLabelText("E-mail profissional"), { target: { value: "maria@example.com" } });
    fireEvent.change(screen.getByLabelText("Crie uma senha"), { target: { value: "SenhaSegura123!" } });
    fireEvent.click(screen.getByRole("button", { name: /Começar meus 7 dias grátis/ }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith("/public/trial/", {
      full_name: "Maria Silva", company_name: "Ateliê Maria",
      email: "maria@example.com", password: "SenhaSegura123!",
    }));
    expect(await screen.findByText("Falta só confirmar seu e-mail")).toBeInTheDocument();
    expect(screen.queryByText("Dados de cobrança")).not.toBeInTheDocument();
  });

  it("mostra o preço atualizado recebido do backend", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { ...prices, first_company_price: "279.90" } });
    renderPage("/", <LandingPage />);
    expect(await screen.findByText(/R\$ 279,90/)).toBeInTheDocument();
    expect(screen.queryByText(/R\$ 149,90/)).not.toBeInTheDocument();
  });

  it("mantém o checkout pendente sem liberar o CRM pelo retorno do navegador", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { status: "pending", kind: "first_company", amount: "149.90", checkout_url: "https://www.asaas.com/i/123456789", can_login: false } });
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText("Aguardando pagamento")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acessar o Gest Tech" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o pagamento seguro" })).toHaveAttribute("href", "https://www.asaas.com/i/123456789");
  });

  it("mantém pagamento confirmado sem acesso até confirmar o e-mail", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { status: "paid", kind: "first_company", amount: "149.90", checkout_url: "", can_login: false, email_verified: false } });
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText(/confirme o link enviado ao seu e-mail/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acessar o Gest Tech" })).not.toBeInTheDocument();
  });

  it("leva à conexão do número extra somente após pagamento confirmado", async () => {
    vi.mocked(http.get).mockResolvedValue({ data: { status: "paid", kind: "extra_number", amount: "29.90", checkout_url: "", can_login: false, email_verified: true } });
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText(/vaga adicional está disponível/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Conectar número" })).toHaveAttribute("href", "/numbers");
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

  it("oferece número extra na empresa atual por R$ 29,90", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/public/prices/" ? prices : { configured: true, email_required: false } }));
    vi.mocked(http.post).mockRejectedValue(new Error("Falha simulada"));
    renderPage("/numbers/new", <AddNumberPage companyId="company-id" companyName="Loja" />);
    expect(await screen.findByText(/R\$ 29,90\/mês por número adicional/)).toBeInTheDocument();
    expect(screen.getByText(/O novo número pertencerá à empresa Loja/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(
      "/companies/company-id/billing/extra-number/", {},
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }) }),
    ));
  });
  it("envia Pix mensal manual e CPF apenas quando escolhido", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url === "/public/prices/" ? prices : { configured: true, email_required: false } }));
    vi.mocked(http.post).mockRejectedValue(new Error("Falha simulada"));
    renderPage("/numbers/new", <AddNumberPage companyId="company-id" companyName="Loja" />);
    await screen.findByText(/R\$ 29,90\/mês por número adicional/);
    fireEvent.click(screen.getByRole("radio", { name: /Pix/ }));
    fireEvent.change(screen.getByLabelText("CPF ou CNPJ do pagador"), { target: { value: "529.982.247-25" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar para pagamento" }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(
      "/companies/company-id/billing/extra-number/",
      { payment_method: "pix", tax_id: "529.982.247-25" },
      expect.objectContaining({ headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }) }),
    ));
  });

  it("mostra QR Code e Pix Copia e Cola na tela sem liberar o acesso", async () => {
    const payload = "00020126830014br.gov.bcb.pix2551pix-h.asaas.com/pixqrcode/123456";
    vi.mocked(http.get).mockImplementation(async url => ({ data: url.endsWith("/pix/") ? { encoded_image: "aGVsbG8=", payload, expiration_date: "2027-12-03" } : { status: "pending", kind: "first_company", amount: "149.90", payment_method: "pix", checkout_url: "", can_login: false } }));
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByRole("img", { name: "QR Code da cobrança Pix" })).toHaveAttribute("src", "data:image/png;base64,aGVsbG8=");
    expect(screen.getByLabelText("Pix Copia e Cola")).toHaveValue(payload);
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acessar o Gest Tech" })).not.toBeInTheDocument();
  });

  it("mantém a tela de espera se o Asaas ainda prepara a cobrança", async () => {
    vi.mocked(http.get).mockImplementation(async url => ({ data: url.endsWith("/pix/") ? { detail: "A cobrança Pix está sendo preparada." } : { status: "pending", kind: "extra_number", amount: "29.90", payment_method: "pix", checkout_url: "", can_login: false } }));
    renderPage("/checkout/status?token=abc", <CheckoutStatusPage />);
    expect(await screen.findByText("Preparando sua cobrança Pix")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Consultar cobrança" })).toBeInTheDocument();
  });

});
