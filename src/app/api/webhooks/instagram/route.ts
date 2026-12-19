import { NextRequest, NextResponse } from "next/server";
import { listInstagramAccounts } from "@/lib/settings";
import type { InstagramSettings } from "@/types/database";
import { verifyWebhookSignature } from "@/lib/instagram";
import {
  logWebhookEvent,
  processCommentEvent,
  processPostbackEvent,
} from "@/lib/engine";
import { processIncomingDmForAi } from "@/lib/ai-agent";
import { isSupabaseConfigured } from "@/lib/supabase";

/**
 * Meta Webhook Verification Handshake (GET)
 * Meta sends: ?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  // Each connected account may use its own verify token.
  const accounts = await listInstagramAccounts();

  if (
    mode === "subscribe" &&
    token &&
    accounts.some((a) => a.verify_token && token === a.verify_token)
  ) {
    if (isSupabaseConfigured()) {
      await logWebhookEvent({
        direction: "inbound",
        eventType: "verify",
        payload: { mode, verified: true },
        httpStatus: 200,
      });
    }
    return new NextResponse(challenge ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed: invalid verify_token" },
    { status: 403 }
  );
}

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    time?: number;
    changes?: Array<{
      field?: string;
      value?: {
        id?: string;
        text?: string;
        from?: { id?: string; username?: string };
        media?: { id?: string; media_product_type?: string };
        parent_id?: string;
      };
    }>;
    messaging?: Array<{
      sender?: { id?: string };
      recipient?: { id?: string };
      timestamp?: number;
      postback?: {
        mid?: string;
        title?: string;
        payload?: string;
      };
      message?: {
        mid?: string;
        text?: string;
        is_echo?: boolean;
        quick_reply?: { payload?: string };
      };
    }>;
  }>;
}

/**
 * Meta Webhook Event Receiver (POST)
 * Handles:
 *  1. `comments` field -> triggers Comment-to-DM + Follow-Gate check
 *  2. `messaging` postbacks / quick replies -> re-checks `is_user_follow_business` and delivers reward
 */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  // Accounts can sit on different Meta apps, each signing with its own secret.
  // Only accounts whose secret signed this request may handle its entries.
  const accounts = await listInstagramAccounts();
  // Fail closed: an account with no app secret never trusts a request.
  const trusted = accounts.filter(
    (a) => a.app_secret && verifyWebhookSignature(rawBody, signature, a.app_secret)
  );

  if (trusted.length === 0) {
    return NextResponse.json(
      { error: "Invalid X-Hub-Signature-256 signature" },
      { status: 401 }
    );
  }

  let body: MetaWebhookBody;
  try {
    body = JSON.parse(rawBody) as MetaWebhookBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured" },
      { status: 500 }
    );
  }

  const results: unknown[] = [];
  const primary = accounts[0];

  // entry.id is the Instagram account the event happened on.
  const accountFor = (igId?: string): InstagramSettings | null => {
    const known = igId ? accounts.find((a) => a.ig_account_id === igId) : undefined;
    // A known account: only if its own secret signed the request, never another's.
    if (known) return trusted.includes(known) ? known : null;
    // Unknown id: only the primary account may take it (the old behaviour).
    return trusted.includes(primary) ? primary : null;
  };

  for (const entry of body.entry ?? []) {
    const account = accountFor(
      entry.id || entry.messaging?.[0]?.recipient?.id
    );
    if (!account) {
      await logWebhookEvent({
        direction: "inbound",
        eventType: "unknown_account",
        payload: { entryId: entry.id ?? null },
        httpStatus: 200,
      });
      continue;
    }
    const accountId = account.id === "env-default" ? null : account.id;

    // 1. Handle Instagram comment events
    for (const change of entry.changes ?? []) {
      if (change.field === "comments" && change.value) {
        const val = change.value;
        await logWebhookEvent({
          direction: "inbound",
          eventType: "comment",
          payload: val as unknown as Record<string, unknown>,
          httpStatus: 200,
        });

        // Ignore replies to comments if you only want top-level comments, or process all:
        // Processing top-level comments (and skipping echoes from our own account inside engine)
        if (val.id && val.from?.id && val.media?.id && typeof val.text === "string") {
          const outcome = await processCommentEvent({
            commentId: val.id,
            mediaId: val.media.id,
            text: val.text,
            fromId: val.from.id,
            fromUsername: val.from.username,
          }, {}, accountId);
          results.push({ type: "comment", ...outcome });
        }
      }
    }

    // 2. Handle Instagram DM postbacks (e.g. "I'm Following! Send It" button tap)
    for (const msgEvent of entry.messaging ?? []) {
      if (msgEvent.message?.is_echo) continue;

      const senderId = msgEvent.sender?.id;
      if (!senderId) continue;

      const postbackPayload =
        msgEvent.postback?.payload || msgEvent.message?.quick_reply?.payload;

      if (postbackPayload && postbackPayload.startsWith("VERIFY_FOLLOW:")) {
        await logWebhookEvent({
          direction: "inbound",
          eventType: "postback",
          payload: msgEvent as unknown as Record<string, unknown>,
          httpStatus: 200,
        });

        const outcome = await processPostbackEvent({
          senderId,
          payload: postbackPayload,
          mid: msgEvent.postback?.mid || msgEvent.message?.mid,
        });
        results.push({ type: "postback", ...outcome });
      } else if (msgEvent.message?.text) {
        // 1) Support users who reply "done" / "followed" in DM text after a Follow-Gate
        const normalized = msgEvent.message.text.trim().toLowerCase();
        let handledByFollowGate = false;

        if (
          ["followed", "following", "done", "sent", "yes", "check"].some((w) =>
            normalized.includes(w)
          )
        ) {
          const outcome = await processPostbackEvent({
            senderId,
            payload: "",
            mid: msgEvent.message.mid,
          });
          if (outcome.matched) {
            handledByFollowGate = true;
            await logWebhookEvent({
              direction: "inbound",
              eventType: "dm_reply_verify",
              payload: msgEvent as unknown as Record<string, unknown>,
              httpStatus: 200,
            });
            results.push({ type: "dm_reply_verify", ...outcome });
          }
        }

        // 2) Otherwise, route the DM to this account's own AI Agent
        // (each account has its own agent; it only answers if switched on).
        if (!handledByFollowGate) {
          await logWebhookEvent({
            direction: "inbound",
            eventType: "dm_message",
            payload: msgEvent as unknown as Record<string, unknown>,
            httpStatus: 200,
          });

          const aiOutcome = await processIncomingDmForAi(
            {
              senderId,
              text: msgEvent.message.text,
              mid: msgEvent.message.mid,
            },
            accountId
          );
          results.push({ type: "ai_dm", ...aiOutcome });
        }
      }
    }
  }

  return NextResponse.json({ ok: true, processed: results.length, results });
}
