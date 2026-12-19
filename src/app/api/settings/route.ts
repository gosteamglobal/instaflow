import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  getInstagramSettings,
  listInstagramAccounts,
  toSafeSettings,
} from "@/lib/settings";
import { getInstagramProfile } from "@/lib/instagram";
import type { ApiHost, InstagramSettings } from "@/types/database";

/**
 * GET /api/settings?account=<id>
 * -> { settings: the chosen account (or the primary), accounts: every account }
 * Secrets are never returned, only "has_..." flags and a masked preview.
 */
export async function GET(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get("account");
  const accounts = await listInstagramAccounts();
  const settings = await getInstagramSettings(accountId);
  return NextResponse.json({
    settings: toSafeSettings(settings),
    accounts: accounts.map(toSafeSettings),
  });
}

/**
 * PUT /api/settings
 * body.id = an existing account id -> update it
 * body.id = "new"                  -> add another Instagram account
 * no body.id                       -> update the primary account (old behaviour)
 */
export async function PUT(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Check .env.local." },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as Partial<{
      id: string;
      label: string;
      ig_account_id: string;
      ig_username: string;
      access_token: string;
      api_host: ApiHost;
      api_version: string;
      app_secret: string;
      verify_token: string;
    }>;

    const isNew = body.id === "new";
    const current: Partial<InstagramSettings> = isNew
      ? {}
      : await getInstagramSettings(body.id);
    const supabase = getSupabaseAdmin();

    const payload = {
      label: (body.label ?? current.label ?? "").trim(),
      ig_account_id: (body.ig_account_id ?? current.ig_account_id ?? "").trim(),
      ig_username: (body.ig_username ?? current.ig_username ?? "")
        .trim()
        .replace(/^@/, ""),
      access_token:
        body.access_token && body.access_token.trim().length > 0
          ? body.access_token.trim()
          : current.access_token ?? "",
      api_host:
        body.api_host === "graph.instagram.com"
          ? "graph.instagram.com"
          : body.api_host === "graph.facebook.com"
          ? "graph.facebook.com"
          : current.api_host ?? "graph.facebook.com",
      api_version: (body.api_version ?? current.api_version ?? "v22.0").trim(),
      app_secret:
        body.app_secret && body.app_secret.trim().length > 0
          ? body.app_secret.trim()
          : current.app_secret ?? "",
      verify_token: (
        body.verify_token ??
        current.verify_token ??
        "instaflow_verify_token"
      ).trim(),
    };

    let saved: InstagramSettings | null = null;
    const existingId =
      !isNew && current.id && current.id !== "env-default" ? current.id : null;

    if (existingId) {
      const { data, error } = await supabase
        .from("instagram_settings")
        .update(payload)
        .eq("id", existingId)
        .select("*")
        .single<InstagramSettings>();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      saved = data;
    } else {
      const { data, error } = await supabase
        .from("instagram_settings")
        .insert(payload)
        .select("*")
        .single<InstagramSettings>();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      saved = data;
    }

    const accounts = await listInstagramAccounts();
    return NextResponse.json({
      settings: toSafeSettings(saved),
      accounts: accounts.map(toSafeSettings),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/settings?account=<id> -> tests that account's Meta connection
 * and stores its username / is_connected.
 */
export async function POST(request: NextRequest) {
  const accountId = request.nextUrl.searchParams.get("account");
  const settings = await getInstagramSettings(accountId);

  if (!settings.access_token) {
    return NextResponse.json(
      { ok: false, error: "Access token is required before testing connection." },
      { status: 400 }
    );
  }

  const profile = await getInstagramProfile(settings);

  if (!profile.ok || !profile.data) {
    return NextResponse.json(
      {
        ok: false,
        status: profile.status,
        error: profile.error || "Could not verify Instagram account.",
      },
      { status: 400 }
    );
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const patch = {
      ig_account_id: profile.data.id || settings.ig_account_id,
      ig_username: profile.data.username || settings.ig_username,
      is_connected: true,
    };

    if (settings.id && settings.id !== "env-default") {
      await supabase.from("instagram_settings").update(patch).eq("id", settings.id);
    } else {
      await supabase.from("instagram_settings").insert({
        ...patch,
        access_token: settings.access_token,
        api_host: settings.api_host,
        api_version: settings.api_version,
        app_secret: settings.app_secret,
        verify_token: settings.verify_token,
      });
    }
  }

  const updated = await getInstagramSettings(
    settings.id !== "env-default" ? settings.id : null
  );
  return NextResponse.json({
    ok: true,
    profile: profile.data,
    settings: toSafeSettings(updated),
  });
}
