import axios, { AxiosError, type AxiosRequestConfig } from "axios";
import type {
  Company,
  Contact,
  Conversation,
  Dashboard,
  KnowledgeBase,
  KnowledgeDocument,
  MediaAsset,
  MediaCategory,
  Membership,
  Message,
  Page,
  Session,
  User,
  WhatsAppNumber,
  WhatsAppNumberInput,
  Order,
  NotificationSummary,
  EmbeddedSignupConfig,
} from "./types";

const baseURL = import.meta.env.VITE_API_BASE_URL || "/api/v1";
export const apiOrigin = new URL(
  baseURL,
  typeof window === "undefined" ? "http://localhost" : window.location.origin,
).origin;
let sessionEstablished = false;

export const http = axios.create({
  baseURL,
  withCredentials: true,
  headers: { Accept: "application/json" },
});

function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.split("=")
    .slice(1)
    .join("=");
}

http.interceptors.request.use(async (config) => {
  const method = config.method?.toLowerCase();
  if (method && !["get", "head", "options", "trace"].includes(method)) {
    let csrf = readCookie("csrftoken");
    if (!csrf) {
      const { data } = await http.get<{ csrfToken: string }>("/auth/csrf/");
      csrf = data.csrfToken;
    }
    config.headers.set("X-CSRFToken", decodeURIComponent(csrf));
  }
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const url = error.config?.url ?? "";
      const authFailure = status === 401
        || (status === 403 && /\/auth\/(me|refresh)\/?$/.test(url));
      if (authFailure && sessionEstablished && typeof window !== "undefined") {
        sessionEstablished = false;
        window.dispatchEvent(new Event("gest-tech:session-expired"));
      }
    }
    return Promise.reject(error);
  },
);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof AxiosError) {
    const data: unknown = error.response?.data;
    if (typeof data === "object" && data !== null) {
      const record = data as Record<string, unknown>;
      const detail = record.detail;
      if (typeof detail === "string") return detail;
      const fieldErrors = Object.entries(record)
        .map(([field, value]) => {
          const message = Array.isArray(value) ? value.join(" ") : typeof value === "string" ? value : "";
          return message ? `${field}: ${message}` : "";
        })
        .filter(Boolean);
      if (fieldErrors.length) return fieldErrors.join(" · ");
    }
    if (error.response?.status === 403) return "Você não tem permissão para esta ação.";
    if (error.response?.status === 404) return "O recurso não foi encontrado ou não está disponível para esta empresa.";
    if (error.response?.status === 502) return "A mensagem não pôde ser enviada pelo WhatsApp. Verifique a integração e tente novamente.";
    if (error.code === "ECONNABORTED") return "O servidor demorou demais para receber os arquivos. Verifique o backend e tente novamente.";
    if (error.response?.status === 0 || !error.response) return "Não foi possível conectar ao servidor. Verifique sua conexão.";
    return "Não foi possível concluir a solicitação. Tente novamente.";
  }
  return error instanceof Error ? error.message : "Ocorreu um erro inesperado.";
}

export function isSessionExpiredError(error: unknown): boolean {
  return (error instanceof ApiError && (error.status === 401 || error.status === 403))
    || (axios.isAxiosError(error)
      && (error.response?.status === 401 || error.response?.status === 403));
}

export async function getCsrf(): Promise<void> {
  await http.get("/auth/csrf/");
}

export async function getSession(): Promise<Session> {
  const { data } = await http.get<Session>("/auth/me/");
  sessionEstablished = true;
  return data;
}

export async function refreshSession(): Promise<User> {
  const { data } = await http.post<{ user: User }>("/auth/refresh/");
  sessionEstablished = true;
  return data.user;
}

export async function login(username: string, password: string): Promise<Session> {
  await getCsrf();
  const { data } = await http.post<Session>("/auth/login/", { username, password });
  sessionEstablished = true;
  return data;
}

export async function logout(): Promise<void> {
  await http.post("/auth/logout/");
  sessionEstablished = false;
}

export const companyPath = (companyId: string, path = "") =>
  `/companies/${encodeURIComponent(companyId)}/${path}`;

export async function listCompanies(): Promise<Company[]> {
  const { data } = await http.get<Company[]>("/companies/");
  return data;
}

export async function getCompany(companyId: string): Promise<Company> {
  const { data } = await http.get<Company>(companyPath(companyId));
  return data;
}

export async function updateCompanyAIInstructions(companyId: string, aiInstructions: string): Promise<Company> {
  const { data } = await http.patch<Company>(companyPath(companyId), {
    ai_instructions: aiInstructions,
  });
  return data;
}

export async function updateCompanyNotifications(
  companyId: string,
  settings: { hot_lead_notifications_enabled: boolean; order_notifications_enabled: boolean; hot_lead_notification_phone: string },
): Promise<Company> {
  const { data } = await http.patch<Company>(companyPath(companyId), settings);
  return data;
}

export async function updateWarmFollowUpEnabled(companyId: string, enabled: boolean): Promise<Company> {
  const { data } = await http.patch<Company>(companyPath(companyId), { warm_follow_up_enabled: enabled });
  return data;
}

export async function setContactFollowUpConsent(companyId: string, contactId: number, consent: boolean, source = ""): Promise<Contact> {
  const { data } = await http.post<Contact>(companyPath(companyId, `contacts/${contactId}/follow-up-consent/`), { consent, source });
  return data;
}

export async function getDashboard(companyId: string): Promise<Dashboard> {
  const { data } = await http.get<Dashboard>(companyPath(companyId, "dashboard/"));
  return data;
}

export function companyEventsUrl(companyId: string): string {
  const root = new URL(baseURL.endsWith("/") ? baseURL : `${baseURL}/`, window.location.origin);
  return new URL(`companies/${encodeURIComponent(companyId)}/events/`, root).toString();
}

export async function getNotifications(companyId: string): Promise<NotificationSummary> {
  const { data } = await http.get<NotificationSummary>(companyPath(companyId, "notifications/"));
  return data;
}

export async function markConversationRead(companyId: string, conversationId: number, messageId: number): Promise<void> {
  await http.post(companyPath(companyId, `conversations/${conversationId}/read/`), { message_id: messageId });
}

export async function listConversations(
  companyId: string,
  filters: Record<string, string | number | boolean>,
): Promise<Page<Conversation>> {
  const { data } = await http.get<Page<Conversation>>(companyPath(companyId, "conversations/"), {
    params: filters,
  });
  return data;
}

export async function getConversation(companyId: string, conversationId: number): Promise<Conversation> {
  const { data } = await http.get<Conversation>(
    companyPath(companyId, `conversations/${conversationId}/`),
  );
  return data;
}

export async function listMessages(companyId: string, conversationId: number, page?: number): Promise<Page<Message>> {
  const { data } = await http.get<Page<Message>>(
    companyPath(companyId, `conversations/${conversationId}/messages/`),
    { params: page ? { page } : undefined },
  );
  return data;
}

export async function downloadMessageAttachment(url: string, filename: string): Promise<void> {
  // The API returns a root-relative route. Axios would otherwise prepend /api/v1 twice.
  const parsed = new URL(url, `${apiOrigin}/`);
  const resolvedUrl = new URL(`${parsed.pathname}${parsed.search}`, `${apiOrigin}/`).toString();
  const { data } = await http.get<Blob>(resolvedUrl, { responseType: "blob", timeout: 60_000 });
  const objectUrl = URL.createObjectURL(data);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename || "anexo";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export function idempotencyKey(): string {
  const bytes = new Uint8Array(16);

  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  // RFC 4122 UUID v4. Unlike crypto.randomUUID(), this also works when the
  // dashboard is accessed over HTTP from another device on the local network.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

export async function sendMessage(companyId: string, conversationId: number, text: string, key = idempotencyKey()): Promise<Message> {
  const config: AxiosRequestConfig = { headers: { "Idempotency-Key": key } };
  const { data } = await http.post<Message>(
    companyPath(companyId, `conversations/${conversationId}/messages/`),
    { text },
    config,
  );
  return data;
}

export async function getMessageAttempt(companyId: string, conversationId: number, key: string): Promise<Message> {
  const { data } = await http.get<Message>(companyPath(companyId, `conversations/${conversationId}/messages/attempt/`), { params: { key } });
  return data;
}

export async function listConversationTemplates(companyId: string, conversationId: number) {
  const { data } = await http.get<{
    templates: Array<{ name: string; language: string; body: string }>;
    consent_registered: boolean;
  }>(companyPath(companyId, `conversations/${conversationId}/templates/`));
  return data;
}

export async function sendConversationTemplate(companyId: string, conversationId: number, name: string, language: string, key: string) {
  const { data } = await http.post<Message>(
    companyPath(companyId, `conversations/${conversationId}/templates/`),
    { name, language }, { headers: { "Idempotency-Key": key } },
  );
  return data;
}

export async function previewAI(companyId: string, question: string) {
  const { data } = await http.post<{
    answer: string;
    sources: Array<{ document_id: number; document_name: string; distance: number; excerpt: string }>;
    insufficient_context: boolean;
    sent_to_whatsapp: false;
  }>(companyPath(companyId, "ai/preview/"), { question });
  return data;
}

export async function getAIUsage(companyId: string, days = 30) {
  const { data } = await http.get<{
    days: number; calls: number; input_tokens: number; output_tokens: number;
    total_tokens: number; estimated_cost_usd: string;
    by_purpose: Array<{ purpose: string; calls: number; total_tokens: number; estimated_cost_usd: string }>;
  }>(companyPath(companyId, "ai/usage/"), { params: { days } });
  return data;
}

export async function conversationAction(
  companyId: string,
  conversationId: number,
  action: "pause-ai" | "resume-ai" | "close" | "reopen" | "assign" | "analyze" | "mark-won" | "mark-lost" | "reopen-opportunity" | "complete-follow-up" | "snooze-follow-up",
  data: Record<string, unknown> = {},
): Promise<Conversation> {
  const { data: result } = await http.post<Conversation>(
    companyPath(companyId, `conversations/${conversationId}/${action}/`),
    data,
  );
  return result;
}

export async function updateConversation(
  companyId: string,
  conversationId: number,
  data: Record<string, unknown>,
): Promise<Conversation> {
  const { data: result } = await http.patch<Conversation>(
    companyPath(companyId, `conversations/${conversationId}/`),
    data,
  );
  return result;
}

export async function listContacts(companyId: string, params: Record<string, string | number> = {}) {
  const { data } = await http.get<Page<Contact>>(companyPath(companyId, "contacts/"), { params });
  return data;
}

export async function getContact(companyId: string, contactId: number): Promise<Contact> {
  const { data } = await http.get<Contact>(companyPath(companyId, `contacts/${contactId}/`));
  return data;
}

export async function createContact(
  companyId: string,
  values: Pick<Contact, "name" | "phone" | "wa_id">,
): Promise<Contact> {
  const { data } = await http.post<Contact>(companyPath(companyId, "contacts/"), values);
  return data;
}

export async function updateContact(companyId: string, contactId: number, values: Record<string, unknown>) {
  const { data } = await http.patch<Contact>(companyPath(companyId, `contacts/${contactId}/`), values);
  return data;
}

export async function deleteContact(companyId: string, contactId: number): Promise<void> {
  await http.delete(companyPath(companyId, `contacts/${contactId}/`));
}

export interface ContactActivity {
  kind: "appointment" | "checkout" | "purchase" | "order";
  id: string;
  item: string;
  status: string;
  payment_status: string;
  amount?: string | null;
  date: string;
}

export async function listContactActivities(companyId: string, contactId: number): Promise<ContactActivity[]> {
  const { data } = await http.get<ContactActivity[]>(companyPath(companyId, `contacts/${contactId}/activities/`));
  return data;
}

export async function contactConversations(companyId: string, contactId: number) {
  const { data } = await http.get<Conversation[]>(
    companyPath(companyId, `contacts/${contactId}/conversations/`),
  );
  return data;
}

export async function listKnowledgeBases(companyId: string) {
  const { data } = await http.get<Page<KnowledgeBase>>(companyPath(companyId, "knowledge-bases/"));
  return data;
}

export async function getKnowledgeBase(companyId: string, baseId: number): Promise<KnowledgeBase> {
  const { data } = await http.get<KnowledgeBase>(companyPath(companyId, `knowledge-bases/${baseId}/`));
  return data;
}

export async function createKnowledgeBase(companyId: string, values: { name: string; is_active: boolean }) {
  const { data } = await http.post<KnowledgeBase>(companyPath(companyId, "knowledge-bases/"), values);
  return data;
}

export async function updateKnowledgeBase(
  companyId: string,
  baseId: number,
  values: Partial<Pick<KnowledgeBase, "name" | "is_active">>,
) {
  const { data } = await http.patch<KnowledgeBase>(
    companyPath(companyId, `knowledge-bases/${baseId}/`),
    values,
  );
  return data;
}

export async function deleteKnowledgeBase(companyId: string, baseId: number) {
  await http.delete(companyPath(companyId, `knowledge-bases/${baseId}/`));
}

export async function listDocuments(companyId: string, baseId: number) {
  const { data } = await http.get<Page<KnowledgeDocument>>(
    companyPath(companyId, `knowledge-bases/${baseId}/documents/`),
  );
  return data;
}

export async function uploadDocument(companyId: string, baseId: number, file: File) {
  return uploadDocumentWithTitle(companyId, baseId, file.name, file);
}

export async function uploadDocumentWithTitle(companyId: string, baseId: number, title: string, file: File) {
  const body = new FormData();
  body.set("title", title);
  body.set("file", file);
  const { data } = await http.post<KnowledgeDocument>(
    companyPath(companyId, `knowledge-bases/${baseId}/documents/`),
    body,
  );
  return data;
}

export async function uploadDocuments(companyId: string, baseId: number, files: File[]) {
  return mapWithConcurrency(files, 3, (file) =>
    uploadDocumentWithTitle(companyId, baseId, file.name.replace(/\.[^.]+$/, ""), file));
}

export async function deleteDocument(companyId: string, baseId: number, documentId: number) {
  await http.delete(companyPath(companyId, `knowledge-bases/${baseId}/documents/${documentId}/`));
}

export async function reprocessDocument(companyId: string, baseId: number, documentId: number) {
  const { data } = await http.post<KnowledgeDocument>(
    companyPath(companyId, `knowledge-bases/${baseId}/documents/${documentId}/reprocess/`),
  );
  return data;
}

export async function listMediaCategories(companyId: string): Promise<MediaCategory[]> {
  const { data } = await http.get<MediaCategory[]>(companyPath(companyId, "media-categories/"));
  return data;
}

export async function createMediaCategory(
  companyId: string,
  values: Pick<MediaCategory, "name" | "parent">,
): Promise<MediaCategory> {
  const { data } = await http.post<MediaCategory>(companyPath(companyId, "media-categories/"), values);
  return data;
}

export async function updateMediaCategory(
  companyId: string,
  categoryId: number,
  values: Partial<Pick<MediaCategory, "name" | "parent">>,
): Promise<MediaCategory> {
  const { data } = await http.patch<MediaCategory>(
    companyPath(companyId, `media-categories/${categoryId}/`),
    values,
  );
  return data;
}

export async function deleteMediaCategory(companyId: string, categoryId: number): Promise<void> {
  await http.delete(companyPath(companyId, `media-categories/${categoryId}/`));
}

export async function listMediaAssets(
  companyId: string,
  params: Record<string, string | number> = {},
): Promise<Page<MediaAsset>> {
  const { data } = await http.get<Page<MediaAsset>>(companyPath(companyId, "media-assets/"), { params });
  return data;
}

export interface MediaAssetInput {
  business_unit_id?: string;
  name: string;
  description: string;
  category: number | null;
  tags: string[];
  keywords: string[];
  product_service: string;
  search_text: string;
  is_active: boolean;
  allow_ai_send: boolean;
}

export async function createMediaAsset(
  companyId: string,
  values: MediaAssetInput,
  file: File,
): Promise<MediaAsset> {
  const body = new FormData();
  body.set("name", values.name);
  if (values.business_unit_id) body.set("business_unit_id", values.business_unit_id);
  body.set("description", values.description);
  if (values.category !== null) body.set("category", String(values.category));
  body.set("tags", JSON.stringify(values.tags));
  body.set("keywords", JSON.stringify(values.keywords));
  body.set("product_service", values.product_service);
  body.set("search_text", values.search_text);
  body.set("is_active", String(values.is_active));
  body.set("allow_ai_send", String(values.allow_ai_send));
  body.set("file", file);
  const { data } = await http.post<MediaAsset>(companyPath(companyId, "media-assets/"), body);
  return data;
}

export async function createMediaAssets(
  companyId: string,
  values: MediaAssetInput,
  files: File[],
): Promise<MediaAsset[]> {
  return mapWithConcurrency(files, 3, (file) => createMediaAsset(companyId, {
    ...values,
    name: files.length === 1 && values.name.trim()
      ? values.name.trim()
      : file.name.replace(/\.[^.]+$/, ""),
  }, file));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  action: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await action(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

export async function getMediaAssetBlob(downloadUrl: string): Promise<Blob> {
  const parsedUrl = new URL(downloadUrl, `${apiOrigin}/`);
  // Media URLs belong to this API. Always use its configured origin so an
  // internal host emitted by a reverse-proxied backend never leaks to clients.
  const resolvedUrl = downloadUrl.startsWith("/") || /^https?:\/\//i.test(downloadUrl)
    ? new URL(`${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`, `${apiOrigin}/`).toString()
    : downloadUrl;
  const { data } = await http.get<Blob>(resolvedUrl, { responseType: "blob", timeout: 60_000 });
  return data;
}

export async function updateMediaAsset(
  companyId: string,
  assetId: string,
  values: MediaAssetInput,
): Promise<MediaAsset> {
  const { data } = await http.patch<MediaAsset>(companyPath(companyId, `media-assets/${assetId}/`), values);
  return data;
}

export async function deleteMediaAsset(companyId: string, assetId: string): Promise<void> {
  await http.delete(companyPath(companyId, `media-assets/${assetId}/`));
}

export async function listNumbers(companyId: string, params: Record<string, string | number> = {}) {
  const { data } = await http.get<Page<WhatsAppNumber>>(
    companyPath(companyId, "whatsapp-numbers/"),
    { params },
  );
  return data;
}

export async function getNumberQuota(companyId: string): Promise<{
  number_capacity: number;
  active_numbers: number;
  can_add_number: boolean;
  access_active: boolean;
  can_purchase: boolean;
  extra_number_price: string;
}> {
  const { data } = await http.get(companyPath(companyId, "billing/quota/"));
  return data;
}

export async function getNumber(companyId: string, numberId: number): Promise<WhatsAppNumber> {
  const { data } = await http.get<WhatsAppNumber>(
    companyPath(companyId, `whatsapp-numbers/${numberId}/`),
  );
  return data;
}

export async function createNumber(companyId: string, values: WhatsAppNumberInput): Promise<WhatsAppNumber> {
  const { data } = await http.post<WhatsAppNumber>(
    companyPath(companyId, "whatsapp-numbers/"),
    values,
  );
  return data;
}

export async function updateNumber(
  companyId: string,
  numberId: number,
  values: Partial<WhatsAppNumberInput>,
) {
  const { data } = await http.patch<WhatsAppNumber>(
    companyPath(companyId, `whatsapp-numbers/${numberId}/`),
    values,
  );
  return data;
}

export async function deleteNumber(companyId: string, numberId: number): Promise<void> {
  await http.delete(companyPath(companyId, `whatsapp-numbers/${numberId}/`));
}

export async function disconnectNumber(companyId: string, numberId: number): Promise<WhatsAppNumber> {
  const { data } = await http.post<WhatsAppNumber>(companyPath(companyId, `whatsapp-numbers/${numberId}/disconnect/`));
  return data;
}

export async function getEmbeddedSignupConfig(companyId: string): Promise<EmbeddedSignupConfig> {
  const { data } = await http.get<EmbeddedSignupConfig>(
    companyPath(companyId, "whatsapp/embedded-signup/config/"),
  );
  return data;
}

export async function completeEmbeddedSignup(
  companyId: string,
  payload: { code: string; waba_id: string; phone_number_id?: string; event: string; state: string; standard_migration_consent: boolean },
): Promise<WhatsAppNumber> {
  const { data } = await http.post<WhatsAppNumber>(
    companyPath(companyId, "whatsapp/embedded-signup/complete/"), payload,
  );
  return data;
}

export async function listOrders(companyId: string, status = "") {
  const { data } = await http.get<Page<Order>>(companyPath(companyId, "orders/"), {
    params: status ? { status } : undefined,
  });
  return data;
}

export async function getOrder(companyId: string, orderId: string) {
  const { data } = await http.get<Order>(companyPath(companyId, `orders/${orderId}/`));
  return data;
}

export async function assignOrderCatalogItem(companyId: string, orderId: string, catalogItemId: string) {
  const { data } = await http.patch<Order>(companyPath(companyId, `orders/${orderId}/`), { catalog_item_id: catalogItemId });
  return data;
}

export async function decideOrder(companyId: string, orderId: string, action: "approve" | "reject" | "notify") {
  const { data } = await http.post<Order>(companyPath(companyId, `orders/${orderId}/${action}/`));
  return data;
}

export interface PaymentIntegration {
  provider: "asaas" | "mercado_pago";
  environment: "sandbox" | "production";
  state: "connected" | "disconnected" | "review";
  credential_hint: string;
  account_id: string;
  account_name: string;
  validated_at: string | null;
  is_default: boolean;
  webhook_ready: boolean;
  payments_enabled: boolean;
  send_payment_confirmation: boolean;
}

export async function listPaymentIntegrations(companyId: string) {
  const { data } = await http.get<PaymentIntegration[]>(companyPath(companyId, "payment-integrations/"));
  return data;
}

export async function getCheckoutBranding(companyId: string) {
  const { data } = await http.get<{ checkout_logo_asset_id: string | null }>(companyPath(companyId, "payment-integrations/branding/"));
  return data;
}

export async function uploadCheckoutLogo(companyId: string, file: File) {
  const body = new FormData();
  body.set("file", file);
  const { data } = await http.post<{ checkout_logo_asset_id: string }>(companyPath(companyId, "payment-integrations/branding/"), body);
  return data;
}

export async function saveCheckoutBranding(companyId: string, assetId: string) {
  const { data } = await http.post<{ checkout_logo_asset_id: string | null }>(companyPath(companyId, "payment-integrations/"),
    { action: "branding", checkout_logo_asset_id: assetId });
  return data;
}

export async function paymentIntegrationAction(companyId: string, payload: Record<string, string>) {
  const { data } = await http.post<PaymentIntegration>(companyPath(companyId, "payment-integrations/"), payload);
  return data;
}

export async function startMercadoPagoOAuth(companyId: string) {
  const { data } = await http.post<{ url: string }>(companyPath(companyId, "payment-integrations/mercado-pago/start/"));
  return data;
}

export async function reviewOrder(companyId: string, orderId: string, payload: Record<string, unknown>) {
  const { data } = await http.patch<Order>(companyPath(companyId, `orders/${orderId}/`), payload);
  return data;
}

export async function orderCheckoutAction(companyId: string, orderId: string, action: "link" | "send" | "resend" | "status" | "cancel") {
  const { data } = await http.post<{ checkout_url: string; checkout_state: string; notice_status: string; notice_error: string }>(companyPath(companyId, `orders/${orderId}/checkout/${action}/`));
  return data;
}

export async function getOrderSendHistory(companyId: string, orderId: string) {
  const { data } = await http.post<{ messages: Array<{ id: number; status: string; created_at: string; sent_at: string | null }> }>(
    companyPath(companyId, `orders/${orderId}/checkout/history/`));
  return data.messages;
}

export interface PublicOrderCheckout {
  environment?: "sandbox" | "production";
  order_number: string;
  company_name: string;
  logo_url: string;
  customer_name: string;
  contact_whatsapp: string;
  items: Array<{ name: string; kind: string; description?: string; quantity: string; unit_price: string; line_total: string; image_url?: string }>;
  subtotal: string;
  discount_amount: string;
  surcharge_amount: string;
  shipping_amount: string;
  total: string;
  payment_method: "pix" | "credit_card";
  installments: number;
  status: string;
  provider_url: string;
}

export async function getPublicOrderCheckout(token: string) {
  const { data } = await http.get<PublicOrderCheckout>(`/public/orders/${token}/`);
  return data;
}

export async function listMembers(companyId: string) {
  const { data } = await http.get<Membership[]>(companyPath(companyId, "members/"));
  return data;
}

export async function createStaff(values: { username: string; password: string; email?: string; role: "admin" | "agent"; company_ids: string[] }) {
  const { data } = await http.post<{ user: User; company_ids: string[] }>("/team/staff/", values);
  return data;
}

export async function changeInitialPassword(current_password: string, new_password: string) {
  const { data } = await http.post<{ user: User }>("/auth/initial-password/", { current_password, new_password });
  return data.user;
}

export async function addMember(
  companyId: string,
  values: { username?: string; email?: string; role: "admin" | "agent" },
) {
  const { data } = await http.post<Membership & { invited?: boolean }>(companyPath(companyId, "members/"), values);
  return data;
}

export async function updateMember(companyId: string, memberId: number, role: string) {
  const { data } = await http.patch<Membership>(
    companyPath(companyId, `members/${memberId}/`),
    { role },
  );
  return data;
}

export async function removeMember(companyId: string, memberId: number): Promise<void> {
  await http.delete(companyPath(companyId, `members/${memberId}/`));
}

export interface AppointmentSettings {
  business_unit_id: string;
  public_token: string;
  is_enabled: boolean;
  timezone_name: string;
  opens_at: string;
  closes_at: string;
  slot_interval_minutes: number;
  default_duration_minutes: number;
  buffer_minutes: number;
  max_simultaneous: number;
  closed_weekdays: number[];
  blocked_dates: string[];
  require_address: boolean;
  booking_window_days: number;
  minimum_notice_minutes: number;
}

export interface AppointmentRecord {
  id: string;
  contact_id: number;
  customer_name: string;
  customer_phone: string;
  service_name: string;
  business_unit_id: string;
  start_at: string;
  end_at: string;
  customer_address: string;
  status: string;
  payment_status: string;
  cancellation_requested_at: string | null;
  created_at: string;
}

export interface PublicAppointmentData {
  company_name: string;
  business_unit_name: string;
  timezone: string;
  require_address: boolean;
  services: { id: string; name: string; description: string; duration_minutes: number | null; price: string | null }[];
  slots?: { start_at: string; end_at: string }[];
}

export async function getAppointmentSettings(companyId: string): Promise<AppointmentSettings> {
  const { data } = await http.get<AppointmentSettings>(companyPath(companyId, "appointment-settings/"));
  return data;
}

export async function updateAppointmentSettings(companyId: string, values: Partial<AppointmentSettings>): Promise<AppointmentSettings> {
  const { data } = await http.patch<AppointmentSettings>(companyPath(companyId, "appointment-settings/"), values);
  return data;
}

export async function listAppointments(companyId: string): Promise<AppointmentRecord[]> {
  const { data } = await http.get<AppointmentRecord[]>(companyPath(companyId, "appointments/"));
  return data;
}

export async function changeAppointment(companyId: string, appointmentId: string, action: string) {
  const { data } = await http.post(companyPath(companyId, `appointments/${appointmentId}/${action}/`));
  return data as { id: string; status: string };
}

export async function getPublicAppointments(token: string, params: Record<string, string> = {}): Promise<PublicAppointmentData> {
  const { data } = await http.get<PublicAppointmentData>(`/public/appointments/${token}/`, { params });
  return data;
}

export async function bookPublicAppointment(token: string, values: { request_key: string; service_id: string; start_at: string; name: string; phone: string; address?: string }) {
  const { data } = await http.post(`/public/appointments/${token}/`, values);
  return data as { id: string; service_name: string; start_at: string; end_at: string; status: string; customer_token: string; created: boolean };
}

export async function managePublicAppointment(customerToken: string, values: Record<string, unknown>) {
  const { data } = await http.post(`/public/appointment-management/${customerToken}/`, values);
  return data as { saved?: boolean; status?: string; detail?: string };
}

export async function getPublicAppointmentManagement(customerToken: string) {
  const { data } = await http.get(`/public/appointment-management/${customerToken}/`);
  return data as { service_name: string; business_unit_name: string; timezone: string; start_at: string; status: string };
}
