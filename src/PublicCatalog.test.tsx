import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { http } from "./api";
import { CatalogShare } from "./CatalogShare";
import { PublicCatalog, PublicPurchase } from "./PublicCatalog";

const coffee = { id: "item", name: "Café", kind: "product", price: "15.00", price_mode: "fixed" as const, unit: "kg",
  unit_id: "u1", category: "Cafés", description: "", buyable: true, variants: ["Fino", "Médio"], is_active: true };
const catalog = { company_name: "Loja", items: [coffee], single: true, environment: "production" };
const path = "/public/catalogs/vitrine/";
function open(route = "/loja/vitrine") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter initialEntries={[route]}><QueryClientProvider client={client}>
    <Routes>
      <Route path="/loja/:token" element={<PublicCatalog />} />
      <Route path="/compra/:token" element={<PublicPurchase />} />
      <Route path="/catalog" element={<CatalogShare companyId="co" item={coffee} />} />
    </Routes>
  </QueryClientProvider></MemoryRouter>);
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Vitrine", () => {
  it("ativa só o link do item, oferece a URL da loja no WhatsApp e permite revogação", async () => {
    vi.spyOn(http, "get").mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: [{ item_id: "item", token: "vitrine" }] });
    const post = vi.spyOn(http, "post").mockResolvedValue({ data: { item_id: "item", token: "vitrine" } });
    const revoke = vi.spyOn(http, "delete").mockResolvedValue({});
    open("/catalog");
    const dialog = document.querySelector("dialog")!;
    dialog.showModal = () => dialog.setAttribute("open", "");
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar Café" }));
    fireEvent.click(await screen.findByText("Ativar link público"));
    const share = await screen.findByRole("link", { name: "Enviar por WhatsApp" });
    expect(post).toHaveBeenCalledWith(expect.stringContaining("/catalog/links/"), { item_id: "item" });
    expect(new URL(share.getAttribute("href")!).searchParams.get("text")).toContain(location.origin + "/loja/vitrine");
    fireEvent.click(screen.getByText("Desativar link"));
    fireEvent.click(screen.getByText("Confirmar desativação"));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith(expect.stringContaining("/catalog/links/"), { params: { token: "vitrine" } }));
  });

  it("envia a seleção e o preço para validação, reutiliza a tentativa e bloqueia URL fora do Mercado Pago", async () => {
    vi.spyOn(http, "get").mockResolvedValue({ data: catalog });
    const post = vi.spyOn(http, "post").mockResolvedValue({ data: { status: "ready", environment: "production", provider_url: "https://example.test/api/webhooks/" } });
    open();
    expect(await screen.findByText("Adicionar à sacola")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Variação de Café"), { target: { value: "Fino" } });
    fireEvent.click(screen.getByText("Adicionar à sacola"));
    fireEvent.click(screen.getAllByLabelText("Aumentar Café")[0]);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Cliente Teste" } });
    fireEvent.change(screen.getByLabelText("Telefone com DDD"), { target: { value: "(11) 99999-1111" } });
    fireEvent.click(screen.getByText("Pix"));
    fireEvent.click(screen.getByText("Ir para pagamento"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Endereço de pagamento inválido");
    expect(post).toHaveBeenCalledWith(path + "checkout/", { method: "pix", environment: "production", name: "Cliente Teste",
      phone: "11999991111", request_id: expect.any(String), items: [{ id: "item", variant: "Fino", quantity: 2, expected_price: "15.00" }] });
    fireEvent.click(screen.getByText("Ir para pagamento"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
  });

  it("filtra o catálogo, separa unidades e sinaliza o teste sem coletar contato", async () => {
    vi.spyOn(http, "get").mockResolvedValue({ data: { ...catalog, single: false, environment: "sandbox",
      items: [{ ...coffee, variants: [] }, { ...coffee, id: "2", name: "Chá", variants: [], unit_id: "u2" }] } });
    open();
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "cafe" } });
    expect(screen.queryByText("Chá")).toBeNull();
    fireEvent.click(screen.getByText("Adicionar à sacola"));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    expect(screen.getByText("Outra unidade")).toBeDisabled();
    expect(screen.getByText("Testar pagamento")).toBeEnabled();
    expect(screen.queryByLabelText("Nome")).toBeNull();
  });

  it("não oferece compra sem uma conta habilitada", async () => {
    vi.spyOn(http, "get").mockResolvedValue({ data: { ...catalog, environment: null } });
    open();
    await screen.findByText("Café");
    expect(screen.queryByText("Adicionar à sacola")).toBeNull();
  });

  it("ignora o status da URL e só confirma após consulta ao servidor", async () => {
    const record = { items: [], total: "15.00", environment: "production", company_name: "Loja" };
    const post = vi.spyOn(http, "post").mockResolvedValueOnce({ data: { ...record, status: "ready" } })
      .mockResolvedValueOnce({ data: { ...record, status: "paid" } });
    open("/compra/retorno?status=approved");
    await screen.findByText("Aguardando pagamento");
    expect(post).toHaveBeenCalledExactlyOnceWith("/public/purchases/retorno/");
    fireEvent.click(screen.getByText("Verificar novamente"));
    await screen.findByText("Pagamento confirmado");
  });
});
