import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

/**
 * Toggles Human Takeover (ai_paused) for a specific Instagram contact.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase not configured" },
      { status: 500 }
    );
  }

  const { id } = await context.params;
  const body = (await request.json()) as { ai_paused: boolean };
  const paused = Boolean(body.ai_paused);

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("contacts")
    .update({
      ai_paused: paused,
      ai_paused_at: paused ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ contact: data });
}
