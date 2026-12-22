export type Role = "owner" | "admin" | "agent";
export type ConversationStatus = "open" | "qualifying" | "qualified" | "closed";
export type LeadTemperature = "unknown" | "hot" | "warm" | "cold";
export type OpportunityStatus = "open" | "won" | "lost";
export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  must_change_password?: boolean;
  is_superuser?: boolean;
  is_staff?: boolean;
}

export interface Company {
  id: string;
  name: string;
  slug: string;
  created_at: string;
  role: Role;
  ai_instructions?: string;
  has_ai_preview?: boolean;
  hot_lead_notifications_enabled?: boolean;
  order_notifications_enabled?: boolean;
  hot_lead_notification_phone?: string;
  warm_follow_up_enabled?: boolean;
  business_profile?: "" | "products" | "services" | "both";
  estimated_tax_percent?: string | null;
  desired_margin_percent?: string | null;
  integrations?: {
    whatsapp_configured: boolean;
    whatsapp_connection_mode?: "manual" | "coexistence" | "cloud_api" | null;
    whatsapp_connection_state?: "connected" | "syncing" | "sync_failed" | "history_declined" | "disconnected" | null;
    gemini_configured: boolean;
    webhook_path: string;
  };
}

export interface Session {
  user: User;
  companies: Company[];
}

export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Contact {
  id: number;
  name: string;
  phone: string;
  wa_id: string;
  service_address?: string;
  date_of_birth?: string | null;
  birthday_marketing_consent_at?: string | null;
  birthday_marketing_opted_out_at?: string | null;
  follow_up_consent_at?: string | null;
  follow_up_consent_source?: string;
  follow_up_opted_out_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  unread_count?: number;
  business_unit_id?: string | null;
  id: number;
  contact: Contact;
  whatsapp_number: number;
  status: ConversationStatus;
  lead_stage: string;
  lead_data: Record<string, unknown>;
  lead_temperature?: LeadTemperature;
  purchase_intent_score?: number;
  analysis_summary?: string;
  buying_signals?: string[];
  objections?: string[];
  recommended_action?: string;
  analyzed_at?: string | null;
  opportunity_status?: OpportunityStatus;
  next_follow_up_at?: string | null;
  follow_up_completed_at?: string | null;
  ai_paused: boolean;
  ai_paused_at: string | null;
  assigned_to: User | null;
  last_message_at: string | null;
  created_at: string;
}

export interface Message {
  id: number;
  external_id: string;
  direction: "in" | "out";
  message_type: string;
  text: string;
  source_media_id?: string;
  attachment_url?: string;
  attachment_name?: string;
  attachment_mime_type?: string;
  attachment_size?: number;
  attachment_error?: string;
  status: "received" | "pending" | "sent" | "delivered" | "read" | "failed";
  ai_status: "na" | "queued" | "processing" | "completed" | "skipped" | "failed";
  response_to: number | null;
  created_at: string;
  sent_at?: string | null;
}

export interface Dashboard {
  total_conversations: number;
  open_conversations: number;
  human_conversations: number;
  ai_conversations: number;
  inbound_messages: number;
  outbound_messages: number;
  documents_processing: number;
  documents_failed: number;
  failed_outbound_messages?: number;
  failed_ai_messages?: number;
  orders_needing_attention?: number;
  operational_alerts?: Array<{ kind: "outbound_failed" | "ai_failed"; conversation_id: number; contact_name: string }>;
  hot_leads?: number;
  warm_leads?: number;
  follow_ups_due?: number;
  follow_up_conversations?: Conversation[];
  warm_follow_up_enabled?: boolean;
  warm_follow_up_contacts_today?: number;
  warm_follow_up_delivered_today?: number;
  warm_follow_up_replied_today?: number;
  warm_follow_up_optouts_today?: number;
  warm_follow_up_failed_today?: number;
  warm_follow_up_unknown_today?: number;
  warm_follow_up_attempts?: Array<{ id: number; conversation_id: number; contact_name: string; status: string; created_at: string }>;
  recent_conversations: Conversation[];
}

export interface NotificationSummary {
  pending_orders: number;
  latest_pending_order: { id: string; customer_name: string; created_at: string } | null;
  unread_messages: number;
  unread_conversations: number;
}

export interface KnowledgeBase {
  business_unit_id: string;
  id: number;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface KnowledgeDocument {
  id: number;
  title: string;
  file_name: string;
  status: DocumentStatus;
  error: string;
  created_at: string;
}

export type MediaFileType = "image" | "video" | "document";
export type MediaStatus = "pending" | "ready" | "failed";

export interface MediaCategory {
  id: number;
  name: string;
  parent: number | null;
  created_at: string;
  updated_at: string;
}

export interface MediaAsset {
  business_unit_id?: string | null;
  id: string;
  name: string;
  description: string;
  category: number | null;
  category_name: string | null;
  tags: string[];
  keywords: string[];
  download_url: string;
  file_type: MediaFileType;
  mime_type: string;
  size: number;
  product_service: string;
  search_text: string;
  is_active: boolean;
  allow_ai_send: boolean;
  status: MediaStatus;
  error: string;
  meta_media_status: "missing" | "valid" | "expired" | "failed";
  created_at: string;
  updated_at: string;
}

export interface WhatsAppNumber {
  business_unit_id?: string | null;
  id: number;
  phone_number_id: string;
  display_phone_number: string;
  business_account_id: string;
  connection_mode?: "manual" | "coexistence" | "cloud_api";
  connection_state?: "connected" | "syncing" | "sync_failed" | "history_declined" | "disconnected";
  business_account_name?: string;
  last_synced_at?: string | null;
  pause_ai_on_app_echo?: boolean;
  connected_at?: string | null;
  connection_error?: string;
  last_inbound_at?: string | null;
  last_outbound_at?: string | null;
  outbound_failures_24h?: number;
  ai_enabled: boolean;
  is_active: boolean;
  created_at: string;
}

export type OrderStatus = "awaiting_approval" | "approved" | "rejected" | "cancelled";
interface OrderContextMessage {
  message_id: number;
  text: string;
}

export interface Order {
  business_unit_id?: string | null;
  id: string;
  conversation: number;
  contact_id: number;
  customer_name: string;
  customer_phone: string;
  status: OrderStatus;
  items: Array<{ catalog_item_id?: string; name: string; kind?: "product" | "service"; quantity?: string; unit_price?: string | number | null; discount_amount?: string; surcharge_amount?: string; line_total?: string; evidence_message_id?: number | null; evidence_text?: string; source?: "ai" | "human"; confidence?: number; reviewed?: boolean }>;
  subtotal?: string | null;
  discount_amount?: string;
  surcharge_amount?: string;
  shipping_amount?: string;
  payment_provider?: "" | "asaas" | "mercado_pago";
  payment_method?: "" | "pix" | "credit_card";
  installments?: number;
  payment_expires_at?: string | null;
  commercial_notes?: string;
  total: string | null;
  requested_for: string;
  notes: string;
  summary: string;
  request_context?: Partial<{
    messages: OrderContextMessage[];
    question: OrderContextMessage;
    reply: OrderContextMessage;
    suggested_items: Array<{ catalog_item_id: string; name: string; kind: "product" | "service"; quantity: string; evidence_message_id: number }>;
  }>;
  approved_by: User | null;
  decided_at: string | null;
  customer_notice_status: "not_sent" | "sending" | "sent" | "failed" | "blocked" | "unknown";
  customer_notice_error: string;
  customer_notice_sent_at: string | null;
  checkout_environment?: "sandbox" | "production" | null;
  checkout_state?: string | null;
  checkout_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmbeddedSignupConfig {
  app_id: string;
  config_id: string;
  api_version: string;
  feature_type: "whatsapp_business_app_onboarding";
  session_info_version: "3";
  signup_version: "v4";
  state: string;
}

export interface WhatsAppNumberInput {
  phone_number_id: string;
  display_phone_number: string;
  business_account_id: string;
  ai_enabled: boolean;
  is_active: boolean;
  pause_ai_on_app_echo?: boolean;
}

export interface Membership {
  id: number;
  user: User;
  role: Role;
}
