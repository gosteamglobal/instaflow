export type ApiHost = "graph.facebook.com" | "graph.instagram.com";
export type PostScope = "specific" | "any";
export type TriggerType = "keywords" | "any_comment";
export type MatchMode = "contains" | "exact";
export type ExecutionStatus =
  | "pending"
  | "awaiting_follow"
  | "delivered"
  | "failed"
  | "skipped";
export type AiProvider = "groq" | "anthropic";

export interface InstagramSettings {
  id: string;
  label?: string;
  ig_account_id: string;
  ig_username: string;
  access_token: string;
  api_host: ApiHost;
  api_version: string;
  app_secret: string;
  verify_token: string;
  is_connected: boolean;
  /** false = public comment replies only (the account cannot send DMs yet). */
  dm_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface SafeInstagramSettings
  extends Omit<InstagramSettings, "access_token" | "app_secret"> {
  has_access_token: boolean;
  has_app_secret: boolean;
  access_token_preview: string;
}

export interface Automation {
  id: string;
  account_id?: string | null;
  name: string;
  is_active: boolean;
  post_scope: PostScope;
  ig_media_id: string | null;
  media_caption: string | null;
  media_thumbnail_url: string | null;
  media_permalink: string | null;
  trigger_type: TriggerType;
  keywords: string[];
  match_mode: MatchMode;
  public_reply_enabled: boolean;
  public_reply_templates: string[];
  require_follow: boolean;
  follow_gate_message: string;
  follow_gate_button_text: string;
  follow_retry_message: string;
  reward_message: string;
  reward_button_text: string | null;
  reward_button_url: string | null;
  dedupe_per_user: boolean;
  stats_triggered: number;
  stats_gated: number;
  stats_delivered: number;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  account_id?: string | null;
  ig_user_id: string;
  ig_username: string | null;
  full_name: string | null;
  is_follower: boolean | null;
  last_checked_at: string | null;
  first_seen_at: string;
  last_interaction_at: string;
  ai_paused?: boolean;
  ai_paused_at?: string | null;
}

export interface AiAgentSettings {
  id: string;
  account_id?: string | null;
  is_enabled: boolean;
  provider: AiProvider;
  model: string;
  system_prompt: string;
  knowledge_base: string;
  handoff_keywords: string[];
  handoff_message: string;
  max_history_messages: number;
  temperature: number;
  created_at?: string;
  updated_at?: string;
}

export interface AiMessage {
  id: string;
  contact_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  provider: string | null;
  model: string | null;
  ig_mid: string | null;
  is_simulated: boolean;
  created_at: string;
  contact?: Pick<Contact, "id" | "ig_user_id" | "ig_username" | "ai_paused">;
}

export interface Execution {
  id: string;
  automation_id: string;
  contact_id: string;
  ig_comment_id: string;
  ig_media_id: string;
  comment_text: string;
  status: ExecutionStatus;
  follow_check_attempts: number;
  public_reply_sent: boolean;
  gate_dm_sent_at: string | null;
  delivered_at: string | null;
  error_message: string | null;
  is_simulated: boolean;
  created_at: string;
  updated_at: string;
  // Joined fields
  automation?: Pick<Automation, "id" | "name">;
  contact?: Pick<Contact, "id" | "ig_user_id" | "ig_username" | "full_name" | "is_follower">;
}

export interface WebhookLog {
  id: string;
  direction: "inbound" | "outbound";
  event_type: string;
  execution_id: string | null;
  payload: Record<string, unknown>;
  http_status: number | null;
  created_at: string;
}

export interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM" | string;
  media_product_type?: string;
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  timestamp?: string;
  comments_count?: number;
  like_count?: number;
}
