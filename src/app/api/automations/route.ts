import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import type { Automation } from "@/types/database";
import { cleanAccountId, getInstagramSettings, getPrimaryAccountId } from "@/lib/settings";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ automations: [], notConfigured: true });
  }

  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("automations")
    .select("*")
    .order("created_at", { ascending: false });

  // ?account=<id> -> only that account's rules (no-account rules = primary's).
  const accountId = cleanAccountId(request.nextUrl.searchParams.get("account"));
  if (accountId) {
    const primaryId = await getPrimaryAccountId();
    query =
      accountId === primaryId
        ? query.or(`account_id.eq.${accountId},account_id.is.null`)
        : query.eq("account_id", accountId);
  }
  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ automations: (data ?? []) as Automation[] });
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Check .env.local." },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as Partial<Automation>;

    if (!body.name?.trim()) {
      return NextResponse.json(
        { error: "Automation name is required" },
        { status: 400 }
      );
    }

    if (!body.reward_message?.trim()) {
      return NextResponse.json(
        { error: "Reward DM message is required" },
        { status: 400 }
      );
    }

    const keywords = Array.isArray(body.keywords)
      ? body.keywords.map((k) => k.trim()).filter(Boolean)
      : [];

    const replyTemplates = Array.isArray(body.public_reply_templates)
      ? body.public_reply_templates.map((t) => t.trim()).filter(Boolean)
      : [
          "Sent! Check your DMs 📩",
          "Just messaged you! Check your inbox ✨",
          "Done! Sent it straight to your DMs 🚀",
        ];

    // A new rule belongs to the chosen account (default: the primary).
    const owner = await getInstagramSettings(body.account_id);
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("automations")
      .insert({
        account_id: owner.id !== "env-default" ? owner.id : null,
        name: body.name.trim(),
        is_active: body.is_active ?? true,
        post_scope: body.post_scope === "any" ? "any" : "specific",
        ig_media_id:
          body.post_scope === "any" ? null : body.ig_media_id?.trim() || null,
        media_caption: body.media_caption?.trim() || null,
        media_thumbnail_url: body.media_thumbnail_url?.trim() || null,
        media_permalink: body.media_permalink?.trim() || null,
        trigger_type:
          body.trigger_type === "any_comment" ? "any_comment" : "keywords",
        keywords,
        match_mode: body.match_mode === "exact" ? "exact" : "contains",
        public_reply_enabled: body.public_reply_enabled ?? true,
        public_reply_templates: replyTemplates,
        require_follow: body.require_follow ?? true,
        follow_gate_message:
          body.follow_gate_message?.trim() ||
          "Hey! Follow our page first so I can send you the link 👇 Once you follow, tap the button below!",
        follow_gate_button_text:
          body.follow_gate_button_text?.trim().slice(0, 20) ||
          "I'm Following!",
        follow_retry_message:
          body.follow_retry_message?.trim() ||
          "Looks like you haven't followed yet! Tap Follow on our profile first, then hit the button below 👇",
        reward_message: body.reward_message.trim(),
        reward_button_text: body.reward_button_text?.trim().slice(0, 20) || null,
        reward_button_url: body.reward_button_url?.trim() || null,
        dedupe_per_user: body.dedupe_per_user ?? true,
      })
      .select("*")
      .single<Automation>();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ automation: data }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create automation",
      },
      { status: 500 }
    );
  }
}
