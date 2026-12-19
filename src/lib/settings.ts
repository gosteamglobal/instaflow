import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type {
  ApiHost,
  InstagramSettings,
  SafeInstagramSettings,
} from "@/types/database";

function getEnvFallbackSettings(): InstagramSettings {
  const apiHost: ApiHost =
    process.env.META_API_HOST?.trim() === "graph.instagram.com"
      ? "graph.instagram.com"
      : "graph.facebook.com";

  return {
    id: "env-default",
    ig_account_id: process.env.META_IG_ACCOUNT_ID?.trim() || "",
    ig_username: process.env.META_IG_USERNAME?.trim() || "",
    access_token: process.env.META_ACCESS_TOKEN?.trim() || "",
    api_host: apiHost,
    api_version: process.env.META_API_VERSION?.trim() || "v22.0",
    app_secret: process.env.META_APP_SECRET?.trim() || "",
    verify_token:
      process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() || "instaflow_verify_token",
    is_connected: Boolean(
      process.env.META_IG_ACCOUNT_ID && process.env.META_ACCESS_TOKEN
    ),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function mergeWithEnv(
  data: InstagramSettings,
  envFallback: InstagramSettings
): InstagramSettings {
  return {
    ...data,
    ig_account_id: data.ig_account_id || envFallback.ig_account_id,
    ig_username: data.ig_username || envFallback.ig_username,
    access_token: data.access_token || envFallback.access_token,
    app_secret: data.app_secret || envFallback.app_secret,
    verify_token: data.verify_token || envFallback.verify_token,
  };
}

/**
 * All connected Instagram accounts, oldest first. The oldest one is the
 * primary account (GO STEAM): rows with no account_id belong to it, and only
 * it gets the env fallbacks and the AI DM agent.
 */
export async function listInstagramAccounts(): Promise<InstagramSettings[]> {
  const envFallback = getEnvFallbackSettings();
  if (!isSupabaseConfigured()) return [envFallback];

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("instagram_settings")
      .select("*")
      .order("created_at", { ascending: true });

    if (error || !data || data.length === 0) return [envFallback];

    return (data as InstagramSettings[]).map((row, i) =>
      i === 0 ? mergeWithEnv(row, envFallback) : row
    );
  } catch {
    return [envFallback];
  }
}

/**
 * Loads one account's settings. With no id (or an unknown id) it returns the
 * primary account, which is what every caller got before accounts existed.
 */
export async function getInstagramSettings(
  accountId?: string | null
): Promise<InstagramSettings> {
  const accounts = await listInstagramAccounts();
  if (accountId) {
    const found = accounts.find((a) => a.id === accountId);
    if (found) return found;
  }
  return accounts[0];
}

/** Accepts only a UUID, so an account id is safe to put in a filter string. */
export function cleanAccountId(value: string | null | undefined): string | null {
  const v = (value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
    ? v
    : null;
}

/** The id of the primary (oldest) account, or null when none is saved. */
export async function getPrimaryAccountId(): Promise<string | null> {
  const accounts = await listInstagramAccounts();
  const first = accounts[0];
  return first && first.id !== "env-default" ? first.id : null;
}

export function toSafeSettings(
  settings: InstagramSettings
): SafeInstagramSettings {
  const token = settings.access_token || "";
  const preview =
    token.length > 10
      ? `${token.slice(0, 6)}••••••${token.slice(-4)}`
      : token
      ? "••••••••"
      : "";

  return {
    id: settings.id,
    label: settings.label || settings.ig_username || "",
    ig_account_id: settings.ig_account_id,
    ig_username: settings.ig_username,
    api_host: settings.api_host,
    api_version: settings.api_version,
    verify_token: settings.verify_token,
    is_connected: settings.is_connected,
    dm_enabled: settings.dm_enabled !== false,
    created_at: settings.created_at,
    updated_at: settings.updated_at,
    has_access_token: Boolean(token),
    has_app_secret: Boolean(settings.app_secret),
    access_token_preview: preview,
  };
}
