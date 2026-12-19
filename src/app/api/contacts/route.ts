import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { cleanAccountId } from "@/lib/settings";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ contacts: [] });
  }

  const supabase = getSupabaseAdmin();
  let query = supabase
    .from("contacts")
    .select("*")
    .order("last_interaction_at", { ascending: false })
    .limit(200);
  const accountId = cleanAccountId(request.nextUrl.searchParams.get("account"));
  if (accountId) query = query.eq("account_id", accountId);
  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ contacts: data ?? [] });
}
