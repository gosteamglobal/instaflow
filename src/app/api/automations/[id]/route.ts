import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { Automation } from "@/types/database";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("automations")
    .select("*")
    .eq("id", id)
    .single<Automation>();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  return NextResponse.json({ automation: data });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  try {
    const body = (await request.json()) as Partial<Automation>;
    const patch: Record<string, unknown> = {};

    const allowedKeys: Array<keyof Automation> = [
      "name",
      "is_active",
      "post_scope",
      "ig_media_id",
      "media_caption",
      "media_thumbnail_url",
      "media_permalink",
      "trigger_type",
      "keywords",
      "match_mode",
      "public_reply_enabled",
      "public_reply_templates",
      "require_follow",
      "follow_gate_message",
      "follow_gate_button_text",
      "follow_retry_message",
      "reward_message",
      "reward_button_text",
      "reward_button_url",
      "dedupe_per_user",
    ];

    for (const key of allowedKeys) {
      if (key in body) {
        patch[key] = body[key];
      }
    }

    if (typeof patch.follow_gate_button_text === "string") {
      patch.follow_gate_button_text = patch.follow_gate_button_text
        .trim()
        .slice(0, 20);
    }
    if (typeof patch.reward_button_text === "string") {
      patch.reward_button_text =
        patch.reward_button_text.trim().slice(0, 20) || null;
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("automations")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single<Automation>();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ automation: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("automations").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
