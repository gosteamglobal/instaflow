import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { getInstagramSettings, getPrimaryAccountId } from "@/lib/settings";
import { sendDirectMessage } from "@/lib/instagram";
import { logWebhookEvent } from "@/lib/engine";
import type { AiAgentSettings, AiProvider, Contact } from "@/types/database";

export const DEFAULT_AI_SETTINGS: AiAgentSettings = {
  id: "default",
  is_enabled: false,
  provider: "groq",
  model: "openai/gpt-oss-120b",
  system_prompt:
    "You are a friendly, concise Instagram DM assistant for GO STEAM. Reply naturally like a real human on Instagram DMs (short 1-3 sentence messages, warm tone, helpful, no robotic walls of text). Answer questions using the Knowledge Base below. If you do not know something or the user wants to book/pay/talk to a person, offer to connect them with the team.",
  knowledge_base: "",
  handoff_keywords: [
    "human",
    "real person",
    "speak to someone",
    "call me",
    "agent",
  ],
  handoff_message:
    "Got it! I've paused the bot and notified our team — a real person will reply to you here shortly 🙌",
  max_history_messages: 12,
  temperature: 0.7,
};

export const AI_MODELS: Record<
  AiProvider,
  Array<{ id: string; label: string }>
> = {
  groq: [
    { id: "openai/gpt-oss-120b", label: "OpenAI GPT-OSS 120B (Best Quality)" },
    { id: "openai/gpt-oss-20b", label: "OpenAI GPT-OSS 20B (Ultra-Fast)" },
    { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B (Smart & Fast)" },
  ],
  anthropic: [
    { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku (Fast)" },
    { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (Best Quality)" },
  ],
};

export function getAiKeyAvailability() {
  return {
    groq: Boolean(process.env.GROQ_API_KEY?.trim()),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
  };
}

/**
 * The AI agent of one Instagram account. Each account has its own agent
 * (own prompt, knowledge and on/off switch). No id = the primary account's.
 */
export async function getAiAgentSettings(
  accountId?: string | null
): Promise<AiAgentSettings> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_AI_SETTINGS;
  }

  try {
    const supabase = getSupabaseAdmin();
    const primaryId = await getPrimaryAccountId();
    const target = accountId || primaryId;
    let query = supabase.from("ai_agent_settings").select("*");
    query =
      target && target === primaryId
        ? query.or(`account_id.eq.${target},account_id.is.null`)
        : target
        ? query.eq("account_id", target)
        : query;
    const { data, error } = await query
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle<AiAgentSettings>();

    // An account without its own agent gets a switched-off default, never
    // another account's agent.
    if (!error && !data && target) {
      return { ...DEFAULT_AI_SETTINGS, account_id: target };
    }

    if (error || !data) {
      return DEFAULT_AI_SETTINGS;
    }

    return {
      ...DEFAULT_AI_SETTINGS,
      ...data,
      temperature: Number(data.temperature ?? 0.7),
      max_history_messages: Number(data.max_history_messages ?? 12),
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

/** House style: no em or en dashes in replies (they read as machine-written). */
export function tidyReply(text: string): string {
  return text
    .replace(/[\u2010\u2011\u2012]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s*[\u2014\u2013]\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .trim();
}

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(
        dp[j] + 1,
        dp[j - 1] + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      prev = tmp;
    }
  }
  return dp[b.length];
}

/**
 * Models sometimes misspell links ("leader-catcher", a dropped letter in the
 * domain). Every link in a reply must be one written in the prompt or the
 * knowledge base: a near miss is swapped for the real link, anything else
 * is removed.
 */
export function repairLinks(text: string, sources: string): string {
  const allowed = Array.from(
    new Set(
      (sources.match(URL_RE) || []).map((u) => u.replace(/[.,;:!?]+$/, ""))
    )
  );
  return text.replace(URL_RE, (raw) => {
    const trail = raw.match(/[.,;:!?]+$/)?.[0] || "";
    const u = trail ? raw.slice(0, -trail.length) : raw;
    if (allowed.includes(u)) return raw;
    let best = "";
    let bestD = Infinity;
    for (const a of allowed) {
      const d = editDistance(u.toLowerCase(), a.toLowerCase());
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (best && bestD <= Math.max(4, Math.floor(best.length * 0.2))) {
      return best + trail;
    }
    return trail;
  });
}

function buildCombinedSystemPrompt(settings: AiAgentSettings): string {
  const parts = [settings.system_prompt.trim()];
  if (settings.knowledge_base?.trim()) {
    parts.push(
      `\n--- BUSINESS KNOWLEDGE BASE ---\n${settings.knowledge_base.trim()}\n--- END KNOWLEDGE BASE ---`
    );
  }
  parts.push(
    "\nFormatting rule: Keep every Instagram DM reply concise (under 700 characters), plain text (no heavy markdown tables or headings), friendly and conversational."
  );
  return parts.join("\n");
}

export async function generateAiReply(params: {
  settings: AiAgentSettings;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  userMessage: string;
}): Promise<{ ok: boolean; reply?: string; error?: string }> {
  const { settings, history, userMessage } = params;
  const systemPrompt = buildCombinedSystemPrompt(settings);

  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    ...history.slice(-Math.max(1, settings.max_history_messages)),
    { role: "user", content: userMessage },
  ];

  if (settings.provider === "anthropic") {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return { ok: false, error: "ANTHROPIC_API_KEY is not configured." };
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: settings.model || "claude-3-5-haiku-latest",
        max_tokens: 350,
        temperature: settings.temperature,
        system: systemPrompt,
        messages,
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      content?: Array<{ type: string; text?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        error: json.error?.message || `Anthropic HTTP ${res.status}`,
      };
    }

    const text = json.content
      ?.filter((b) => b.type === "text" && b.text)
      .map((b) => b.text)
      .join("\n")
      .trim();

    if (!text) {
      return { ok: false, error: "Anthropic returned an empty response." };
    }

    return {
      ok: true,
      reply: repairLinks(tidyReply(text), systemPrompt).slice(0, 950),
    };
  }

  // Default: Groq (OpenAI-compatible)
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: "GROQ_API_KEY is not configured." };
  }

  const selectedModel = settings.model || "openai/gpt-oss-120b";
  const groqBody: Record<string, unknown> = {
    model: selectedModel,
    temperature: settings.temperature,
    max_completion_tokens: 1024,
    messages: [{ role: "system", content: systemPrompt }, ...messages],
  };
  if (selectedModel.startsWith("openai/gpt-oss")) {
    groqBody.reasoning_effort = "low";
  }

  type GroqJson = {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  const callGroq = async (body: Record<string, unknown>) => {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    return { res: r, json: (await r.json().catch(() => ({}))) as GroqJson };
  };

  // The free tier allows ~8k tokens a minute, so a busy minute returns 429.
  // Wait once (as Groq asks), then fall back to the smaller model, so the
  // person is never left without a reply.
  let { res, json } = await callGroq(groqBody);
  if (res.status === 429) {
    const wait = Number(
      json.error?.message?.match(/try again in ([\d.]+)s/)?.[1] ?? 4
    );
    await new Promise((r) =>
      setTimeout(r, Math.min(Math.ceil(wait * 1000) + 300, 8000))
    );
    ({ res, json } = await callGroq(groqBody));
    if (res.status === 429 && selectedModel !== "openai/gpt-oss-20b") {
      ({ res, json } = await callGroq({
        ...groqBody,
        model: "openai/gpt-oss-20b",
      }));
    }
  }

  if (!res.ok) {
    return {
      ok: false,
      error: json.error?.message || `Groq HTTP ${res.status}`,
    };
  }

  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) {
    return { ok: false, error: "Groq returned an empty response." };
  }

  return {
    ok: true,
    reply: repairLinks(tidyReply(text), systemPrompt).slice(0, 950),
  };
}

export interface IncomingDmAiResult {
  handled: boolean;
  status: "replied" | "handoff" | "paused" | "disabled" | "duplicate" | "failed";
  reply?: string;
  error?: string;
}

/**
 * Handles an incoming Instagram DM text message via the AI Agent.
 */
export async function processIncomingDmForAi(
  input: {
    senderId: string;
    text: string;
    mid?: string;
  },
  accountId?: string | null
): Promise<IncomingDmAiResult> {
  const aiSettings = await getAiAgentSettings(accountId);
  if (!aiSettings.is_enabled) {
    return { handled: false, status: "disabled" };
  }
  // An account that cannot send DMs yet cannot run its agent either.
  if ((await getInstagramSettings(accountId)).dm_enabled === false) {
    return { handled: false, status: "disabled" };
  }

  const supabase = getSupabaseAdmin();

  // 1. Idempotency check on ig_mid
  if (input.mid) {
    const { data: existing } = await supabase
      .from("ai_messages")
      .select("id")
      .eq("ig_mid", input.mid)
      .maybeSingle();

    if (existing) {
      return { handled: false, status: "duplicate" };
    }
  }

  // 2. Upsert contact
  const nowIso = new Date().toISOString();
  const { data: contact, error: contactErr } = await supabase
    .from("contacts")
    .upsert(
      {
        ig_user_id: input.senderId,
        last_interaction_at: nowIso,
        ...(accountId ? { account_id: accountId } : {}),
      },
      { onConflict: "ig_user_id" }
    )
    .select("*")
    .single<Contact>();

  if (contactErr || !contact) {
    return {
      handled: false,
      status: "failed",
      error: contactErr?.message || "Could not upsert contact",
    };
  }

  // 3. Record inbound user message
  await supabase.from("ai_messages").insert({
    contact_id: contact.id,
    role: "user",
    content: input.text,
    ig_mid: input.mid || null,
    is_simulated: false,
  });

  // 4. Respect per-contact Human Takeover pause
  if (contact.ai_paused) {
    return { handled: false, status: "paused" };
  }

  // Reply from the account that received the DM.
  const igSettings = await getInstagramSettings(accountId);
  const normalized = input.text.trim().toLowerCase();

  // 5. Check handoff keywords
  const triggersHandoff = (aiSettings.handoff_keywords || [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)
    .some((kw) => normalized.includes(kw));

  if (triggersHandoff) {
    await supabase
      .from("contacts")
      .update({ ai_paused: true, ai_paused_at: nowIso })
      .eq("id", contact.id);

    const handoffText = aiSettings.handoff_message;
    await supabase.from("ai_messages").insert({
      contact_id: contact.id,
      role: "assistant",
      content: handoffText,
      provider: "handoff",
      model: "human-takeover",
      is_simulated: false,
    });

    if (igSettings.access_token && igSettings.ig_account_id) {
      const sendRes = await sendDirectMessage(igSettings, input.senderId, {
        text: handoffText,
      });
      await logWebhookEvent({
        direction: "outbound",
        eventType: "ai_handoff_dm",
        payload: {
          recipientId: input.senderId,
          text: handoffText,
          response: sendRes.data,
          error: sendRes.error,
        },
        httpStatus: sendRes.status,
      });
    }

    return { handled: true, status: "handoff", reply: handoffText };
  }

  // 6. Fetch recent conversation history (excluding the message we just inserted by slicing)
  const { data: recentRows } = await supabase
    .from("ai_messages")
    .select("role, content")
    .eq("contact_id", contact.id)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: false })
    .limit(aiSettings.max_history_messages + 1);

  const ordered = (recentRows ?? []).reverse();
  // Drop the last item since it's the current user message we pass explicitly
  const history = (
    ordered.length > 0 ? ordered.slice(0, -1) : []
  ) as Array<{ role: "user" | "assistant"; content: string }>;

  // 7. Generate AI reply
  const gen = await generateAiReply({
    settings: aiSettings,
    history,
    userMessage: input.text,
  });

  if (!gen.ok || !gen.reply) {
    await logWebhookEvent({
      direction: "outbound",
      eventType: "ai_dm_error",
      payload: {
        recipientId: input.senderId,
        provider: aiSettings.provider,
        model: aiSettings.model,
        error: gen.error,
      },
      httpStatus: 500,
    });
    return { handled: false, status: "failed", error: gen.error };
  }

  // 8. Save assistant reply & send via Instagram DM
  await supabase.from("ai_messages").insert({
    contact_id: contact.id,
    role: "assistant",
    content: gen.reply,
    provider: aiSettings.provider,
    model: aiSettings.model,
    is_simulated: false,
  });

  if (!igSettings.access_token || !igSettings.ig_account_id) {
    return {
      handled: false,
      status: "failed",
      reply: gen.reply,
      error: "Instagram credentials not configured",
    };
  }

  const sendRes = await sendDirectMessage(igSettings, input.senderId, {
    text: gen.reply,
  });

  await logWebhookEvent({
    direction: "outbound",
    eventType: "ai_dm",
    payload: {
      recipientId: input.senderId,
      provider: aiSettings.provider,
      model: aiSettings.model,
      text: gen.reply,
      response: sendRes.data,
      error: sendRes.error,
    },
    httpStatus: sendRes.status,
  });

  if (!sendRes.ok) {
    return {
      handled: false,
      status: "failed",
      reply: gen.reply,
      error: sendRes.error,
    };
  }

  return { handled: true, status: "replied", reply: gen.reply };
}
