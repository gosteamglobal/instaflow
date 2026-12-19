import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase";
import { processCommentEvent, processPostbackEvent } from "@/lib/engine";
import { cleanAccountId } from "@/lib/settings";

/**
 * Built-in ManyChat Flow Simulator:
 * Lets you test a comment trigger + follow-gate button tap against your real
 * Supabase automations without sending live Instagram DMs.
 */
export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Check .env.local." },
      { status: 500 }
    );
  }

  try {
    const body = (await request.json()) as {
      action: "comment" | "verify_follow";
      mediaId?: string;
      commentText?: string;
      username?: string;
      userId?: string;
      isFollower?: boolean;
      executionId?: string;
      accountId?: string;
    };

    if (body.action === "comment") {
      const rand = Math.random().toString(36).slice(2, 9);
      const outcome = await processCommentEvent(
        {
          commentId: `sim_comment_${Date.now()}_${rand}`,
          mediaId: body.mediaId?.trim() || "sim_media_any",
          text: body.commentText?.trim() || "",
          fromId: body.userId?.trim() || `sim_user_${(body.username || "tester").replace(/^@/, "")}`,
          fromUsername: (body.username || "test_viewer").replace(/^@/, ""),
        },
        {
          simulate: true,
          simulatedIsFollower: Boolean(body.isFollower),
        },
        cleanAccountId(body.accountId)
      );

      return NextResponse.json({ ok: true, outcome });
    }

    if (body.action === "verify_follow") {
      if (!body.executionId) {
        return NextResponse.json(
          { error: "executionId is required for verify_follow simulation" },
          { status: 400 }
        );
      }

      const outcome = await processPostbackEvent(
        {
          senderId:
            body.userId?.trim() ||
            `sim_user_${(body.username || "tester").replace(/^@/, "")}`,
          payload: `VERIFY_FOLLOW:${body.executionId}`,
        },
        {
          simulate: true,
          simulatedIsFollower: Boolean(body.isFollower),
        }
      );

      return NextResponse.json({ ok: true, outcome });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Simulation failed" },
      { status: 500 }
    );
  }
}
