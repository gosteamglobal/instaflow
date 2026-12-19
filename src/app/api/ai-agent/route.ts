import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  AI_MODELS,
  getAiAgentSettings,
  getAiKeyAvailability,
} from "@/lib/ai-agent";
import { cleanAccountId, getPrimaryAccountId } from "@/lib/settings";
import type { AiAgentSettings, AiMessage, AiProvider } from "@/types/database";

export async function GET(request: NextRequest) {
  const accountId = cleanAccountId(request.nextUrl.searchParams.get("account"));
  const settings = await getAiAgentSettings(accountId);
  const keys = getAiKeyAvailability();

  let messages: AiMessage[] = [];
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    // Only this account's conversations (no-account contacts = primary's).
    const primaryId = await getPrimaryAccountId();
    const target = accountId || primaryId;
    let q = supabase
      .from("ai_messages")
      .select(
        target
          ? "*, contact:contacts!inner(id, ig_user_id, ig_username, ai_paused, account_id)"
          : "*, contact:contacts(id, ig_user_id, ig_username, ai_paused)"
      )
      .order("created_at", { ascending: false })
      .limit(80);
    if (target) {
      q =
        target === primaryId
          ? q.or(`account_id.eq.${target},account_id.is.null`, {
              referencedTable: "contact",
            })
          : q.eq("contact.account_id", target);
    }
    const { data } = await q;
    messages = (data ?? []) as AiMessage[];
  }

  return NextResponse.json({
    settings,
    keys,
    models: AI_MODELS,
    messages,
  });
}

export async function PUT(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as Partial<AiAgentSettings>;
    // Which account's agent: ?account=<id>, default the primary account.
    const accountId =
      cleanAccountId(request.nextUrl.searchParams.get("account")) ||
      (await getPrimaryAccountId());
    const current = await getAiAgentSettings(accountId);

    const provider: AiProvider =
      body.provider === "anthropic" ? "anthropic" : "groq";

    const handoffKeywords = Array.isArray(body.handoff_keywords)
      ? body.handoff_keywords.map((k) => k.trim()).filter(Boolean)
      : current.handoff_keywords;

    const payload = {
      account_id: accountId,
      is_enabled:
        typeof body.is_enabled === "boolean"
          ? body.is_enabled
          : current.is_enabled,
      provider,
      model: (body.model ?? current.model).trim(),
      system_prompt: (body.system_prompt ?? current.system_prompt).trim(),
      knowledge_base: (body.knowledge_base ?? current.knowledge_base).trim(),
      handoff_keywords: handoffKeywords,
      handoff_message: (body.handoff_message ?? current.handoff_message).trim(),
      max_history_messages: Math.min(
        30,
        Math.max(2, Number(body.max_history_messages ?? current.max_history_messages))
      ),
      temperature: Math.min(
        1,
        Math.max(0, Number(body.temperature ?? current.temperature))
      ),
    };

    const supabase = getSupabaseAdmin();
    // Update this account's agent row, or create it.
    const existing =
      current.id && current.id !== "default" ? { id: current.id } : null;

    let saved: AiAgentSettings | null = null;
    if (existing?.id) {
      const { data, error } = await supabase
        .from("ai_agent_settings")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single<AiAgentSettings>();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      saved = data;
    } else {
      const { data, error } = await supabase
        .from("ai_agent_settings")
        .insert(payload)
        .select("*")
        .single<AiAgentSettings>();
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      saved = data;
    }

    return NextResponse.json({ settings: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save AI settings" },
      { status: 500 }
    );
  }
}
