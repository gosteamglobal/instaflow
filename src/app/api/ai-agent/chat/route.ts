import { NextRequest, NextResponse } from "next/server";
import { generateAiReply, getAiAgentSettings } from "@/lib/ai-agent";
import type { AiAgentSettings, AiProvider } from "@/types/database";
import { cleanAccountId } from "@/lib/settings";

/**
 * Interactive Test Chat for the AI DM Agent right inside the dashboard.
 * Uses any unsaved overrides from the form so you can tune prompts before saving.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      message: string;
      history?: Array<{ role: "user" | "assistant"; content: string }>;
      overrides?: Partial<AiAgentSettings>;
      accountId?: string;
    };

    if (!body.message?.trim()) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }

    const saved = await getAiAgentSettings(cleanAccountId(body.accountId));
    const provider: AiProvider =
      body.overrides?.provider === "anthropic"
        ? "anthropic"
        : body.overrides?.provider === "groq"
        ? "groq"
        : saved.provider;

    const effective: AiAgentSettings = {
      ...saved,
      ...body.overrides,
      provider,
      model: body.overrides?.model?.trim() || saved.model,
      system_prompt:
        body.overrides?.system_prompt?.trim() || saved.system_prompt,
      knowledge_base:
        body.overrides?.knowledge_base !== undefined
          ? body.overrides.knowledge_base
          : saved.knowledge_base,
    };

    // Check handoff keywords in test chat too!
    const normalized = body.message.trim().toLowerCase();
    const triggersHandoff = (effective.handoff_keywords || [])
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean)
      .some((kw) => normalized.includes(kw));

    if (triggersHandoff) {
      return NextResponse.json({
        ok: true,
        handoff: true,
        reply: effective.handoff_message,
        provider: "handoff",
        model: "human-takeover",
      });
    }

    const res = await generateAiReply({
      settings: effective,
      history: body.history ?? [],
      userMessage: body.message.trim(),
    });

    if (!res.ok || !res.reply) {
      return NextResponse.json(
        { ok: false, error: res.error || "AI generation failed" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      handoff: false,
      reply: res.reply,
      provider: effective.provider,
      model: effective.model,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Test chat failed" },
      { status: 500 }
    );
  }
}
