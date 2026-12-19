import { NextRequest, NextResponse } from "next/server";
import { cleanAccountId, getPrimaryAccountId } from "@/lib/settings";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      executions: [],
      summary: {
        totalTriggered: 0,
        awaitingFollow: 0,
        delivered: 0,
        failed: 0,
        conversionRate: 0,
      },
    });
  }

  const supabase = getSupabaseAdmin();
  // ?account=<id> -> only runs of that account's rules.
  const accountId = cleanAccountId(request.nextUrl.searchParams.get("account"));
  const primaryId = accountId ? await getPrimaryAccountId() : null;
  const filtered = Boolean(accountId);
  let query = supabase
    .from("executions")
    .select(
      filtered
        ? "*, automation:automations!inner(id, name, account_id), contact:contacts(id, ig_user_id, ig_username, full_name, is_follower)"
        : "*, automation:automations(id, name), contact:contacts(id, ig_user_id, ig_username, full_name, is_follower)"
    )
    .order("created_at", { ascending: false })
    .limit(100);
  if (accountId) {
    query =
      accountId === primaryId
        ? query.or(`account_id.eq.${accountId},account_id.is.null`, {
            referencedTable: "automation",
          })
        : query.eq("automation.account_id", accountId);
  }
  const { data: executions, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const list = executions ?? [];
  const totalTriggered = list.length;
  const awaitingFollow = list.filter((e) => e.status === "awaiting_follow").length;
  const delivered = list.filter((e) => e.status === "delivered").length;
  const failed = list.filter((e) => e.status === "failed").length;
  const conversionRate =
    totalTriggered > 0 ? Math.round((delivered / totalTriggered) * 100) : 0;

  return NextResponse.json({
    executions: list,
    summary: {
      totalTriggered,
      awaitingFollow,
      delivered,
      failed,
      conversionRate,
    },
  });
}
