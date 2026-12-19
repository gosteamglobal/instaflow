import { getSupabaseAdmin } from "@/lib/supabase";
import { getInstagramSettings, getPrimaryAccountId } from "@/lib/settings";
import {
  buildFollowGateMessage,
  buildRewardMessage,
  checkUserFollowStatus,
  sendDirectMessage,
  sendPrivateReply,
  sendPublicCommentReply,
  type InstagramMessagePayload,
} from "@/lib/instagram";
import type { Automation, Contact, Execution } from "@/types/database";

export interface CommentEventInput {
  commentId: string;
  mediaId: string;
  text: string;
  fromId: string;
  fromUsername?: string;
}

export interface PostbackEventInput {
  senderId: string;
  payload: string;
  mid?: string;
}

export interface SimulationOptions {
  simulate?: boolean;
  simulatedIsFollower?: boolean;
}

export interface EngineActionOutcome {
  matched: boolean;
  status:
    | "delivered"
    | "awaiting_follow"
    | "skipped"
    | "failed"
    | "no_match"
    | "duplicate";
  executionId?: string;
  automationId?: string;
  automationName?: string;
  publicReplyText?: string | null;
  dmPayload?: InstagramMessagePayload | null;
  followStatus?: boolean | null;
  reason?: string;
}

export async function logWebhookEvent(params: {
  direction: "inbound" | "outbound";
  eventType: string;
  executionId?: string | null;
  payload: Record<string, unknown>;
  httpStatus?: number | null;
}): Promise<void> {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from("webhook_logs").insert({
      direction: params.direction,
      event_type: params.eventType,
      execution_id: params.executionId ?? null,
      payload: params.payload,
      http_status: params.httpStatus ?? null,
    });
  } catch (err) {
    console.error("[InstaFlow] Failed to write webhook_logs:", err);
  }
}

async function incrementStat(
  automationId: string,
  field: "triggered" | "gated" | "delivered"
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.rpc("increment_automation_stat", {
    p_automation_id: automationId,
    p_field: field,
  });

  if (error) {
    console.error(`[InstaFlow] increment_automation_stat(${field}) error:`, error);
  }
}

/**
 * Pure matching logic for an automation rule against an incoming comment.
 */
export function matchesAutomation(
  automation: Automation,
  mediaId: string,
  commentText: string
): boolean {
  if (!automation.is_active) return false;

  // 1. Check post scope
  if (automation.post_scope === "specific") {
    if (!automation.ig_media_id || automation.ig_media_id !== mediaId) {
      return false;
    }
  }

  // 2. Check trigger rule
  if (automation.trigger_type === "any_comment") {
    return true;
  }

  const normalizedComment = commentText.trim().toLowerCase();
  if (!normalizedComment) return false;

  const keywords = (automation.keywords || [])
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  if (keywords.length === 0) return false;

  if (automation.match_mode === "exact") {
    return keywords.some((kw) => normalizedComment === kw);
  }

  // Default: contains (word/substring match, case-insensitive)
  return keywords.some((kw) => normalizedComment.includes(kw));
}

function pickRandomReply(templates: string[]): string | null {
  const valid = (templates || []).map((t) => t.trim()).filter(Boolean);
  if (valid.length === 0) return null;
  return valid[Math.floor(Math.random() * valid.length)];
}

/**
 * Processes an incoming Instagram comment (real webhook OR simulator).
 */
export async function processCommentEvent(
  event: CommentEventInput,
  options: SimulationOptions = {},
  accountId?: string | null
): Promise<EngineActionOutcome> {
  const supabase = getSupabaseAdmin();
  const settings = await getInstagramSettings(accountId);
  const primaryId = await getPrimaryAccountId();
  const isPrimary = !primaryId || settings.id === primaryId;
  const isSimulated = Boolean(options.simulate);

  // 1. Ignore comments made by the business account itself
  if (
    !isSimulated &&
    settings.ig_account_id &&
    event.fromId === settings.ig_account_id
  ) {
    return { matched: false, status: "skipped", reason: "Ignored self-comment" };
  }

  // 2. Idempotency check (Meta may retry the same webhook)
  const { data: existingExec } = await supabase
    .from("executions")
    .select("id, status")
    .eq("ig_comment_id", event.commentId)
    .maybeSingle();

  if (existingExec) {
    return {
      matched: true,
      status: "duplicate",
      executionId: existingExec.id,
      reason: "Comment already processed",
    };
  }

  // 3. Find matching active automations (specific post match takes precedence over "any")
  const { data: activeAutomations, error: autoErr } = await supabase
    .from("automations")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (autoErr || !activeAutomations || activeAutomations.length === 0) {
    return {
      matched: false,
      status: "no_match",
      reason: "No active automations found",
    };
  }

  // Only this account's rules. A rule with no account belongs to the primary account.
  const matching = (activeAutomations as Automation[]).filter(
    (a) =>
      (a.account_id ? a.account_id === settings.id : isPrimary) &&
      matchesAutomation(a, event.mediaId, event.text)
  );

  if (matching.length === 0) {
    return {
      matched: false,
      status: "no_match",
      reason: "Comment did not match any active automation rule",
    };
  }

  // Prioritize specific-post rules over global "any" rules
  const automation =
    matching.find((a) => a.post_scope === "specific") || matching[0];

  // 4. Upsert contact
  const nowIso = new Date().toISOString();
  const { data: contact, error: contactErr } = await supabase
    .from("contacts")
    .upsert(
      {
        ig_user_id: event.fromId,
        ig_username: event.fromUsername || null,
        last_interaction_at: nowIso,
        ...(settings.id !== "env-default" ? { account_id: settings.id } : {}),
      },
      { onConflict: "ig_user_id" }
    )
    .select("*")
    .single<Contact>();

  if (contactErr || !contact) {
    return {
      matched: true,
      status: "failed",
      automationId: automation.id,
      automationName: automation.name,
      reason: contactErr?.message || "Failed to upsert contact",
    };
  }

  // 5. Optional per-user deduplication (don't spam same user if already delivered)
  if (automation.dedupe_per_user && !isSimulated) {
    const { data: priorDelivered } = await supabase
      .from("executions")
      .select("id")
      .eq("automation_id", automation.id)
      .eq("contact_id", contact.id)
      .eq("status", "delivered")
      .limit(1)
      .maybeSingle();

    if (priorDelivered) {
      return {
        matched: true,
        status: "skipped",
        automationId: automation.id,
        automationName: automation.name,
        reason: "User already received this automation reward",
      };
    }
  }

  // 6. Create execution record
  const { data: execution, error: execErr } = await supabase
    .from("executions")
    .insert({
      automation_id: automation.id,
      contact_id: contact.id,
      ig_comment_id: event.commentId,
      ig_media_id: event.mediaId,
      comment_text: event.text,
      status: "pending",
      is_simulated: isSimulated,
    })
    .select("*")
    .single<Execution>();

  if (execErr || !execution) {
    return {
      matched: true,
      status: "failed",
      automationId: automation.id,
      automationName: automation.name,
      reason: execErr?.message || "Failed to create execution",
    };
  }

  await incrementStat(automation.id, "triggered");

  // 7. Optional public comment reply (non-blocking if it fails)
  let publicReplyText: string | null = null;
  let publicReplySent = false;

  if (automation.public_reply_enabled) {
    publicReplyText = pickRandomReply(automation.public_reply_templates);
    if (publicReplyText) {
      if (isSimulated) {
        publicReplySent = true;
        await logWebhookEvent({
          direction: "outbound",
          eventType: "public_reply",
          executionId: execution.id,
          payload: { simulated: true, commentId: event.commentId, message: publicReplyText },
          httpStatus: 200,
        });
      } else if (settings.access_token) {
        const pubRes = await sendPublicCommentReply(
          settings,
          event.commentId,
          publicReplyText
        );
        publicReplySent = pubRes.ok;
        await logWebhookEvent({
          direction: "outbound",
          eventType: "public_reply",
          executionId: execution.id,
          payload: {
            commentId: event.commentId,
            message: publicReplyText,
            response: pubRes.data,
            error: pubRes.error,
          },
          httpStatus: pubRes.status,
        });
      }
    }
  }

  // 7b. Public reply only: this account cannot send DMs yet (e.g. its Instagram
  // is not linked to a Facebook Page). The public reply is the whole flow, so
  // no follow check and no DM, and nothing is logged as a failed DM.
  if (settings.dm_enabled === false) {
    await supabase
      .from("executions")
      .update({
        status: "skipped",
        public_reply_sent: publicReplySent,
        error_message: "Public reply only: DMs are off for this account",
      })
      .eq("id", execution.id);

    return {
      matched: true,
      status: "skipped",
      executionId: execution.id,
      automationId: automation.id,
      automationName: automation.name,
      publicReplyText,
      reason: "Public reply only (DMs off for this account)",
    };
  }

  // 8. Check Follow-Gate!
  let shouldDeliverImmediately = !automation.require_follow;
  let followStatus: boolean | null = null;

  if (automation.require_follow) {
    if (isSimulated) {
      followStatus = Boolean(options.simulatedIsFollower);
      shouldDeliverImmediately = followStatus;
      await logWebhookEvent({
        direction: "outbound",
        eventType: "follow_check",
        executionId: execution.id,
        payload: {
          simulated: true,
          igUserId: event.fromId,
          is_user_follow_business: followStatus,
        },
        httpStatus: 200,
      });
    } else if (settings.access_token) {
      const check = await checkUserFollowStatus(settings, event.fromId);
      followStatus = check.isFollower;
      shouldDeliverImmediately = check.isFollower === true;

      await logWebhookEvent({
        direction: "outbound",
        eventType: "follow_check",
        executionId: execution.id,
        payload: {
          igUserId: event.fromId,
          is_user_follow_business: check.isFollower,
          raw: check.raw,
          error: check.error,
        },
        httpStatus: check.status,
      });

      // Update contact profile if returned
      await supabase
        .from("contacts")
        .update({
          is_follower: check.isFollower,
          full_name: check.name ?? contact.full_name,
          ig_username: check.username ?? contact.ig_username,
          last_checked_at: new Date().toISOString(),
        })
        .eq("id", contact.id);
    }

    if (isSimulated) {
      await supabase
        .from("contacts")
        .update({
          is_follower: followStatus,
          last_checked_at: new Date().toISOString(),
        })
        .eq("id", contact.id);
    }
  }

  // 9. Send Private Reply (either Reward DM or Follow-Gate DM with button)
  const dmPayload: InstagramMessagePayload = shouldDeliverImmediately
    ? buildRewardMessage(
        automation.reward_message,
        automation.reward_button_text,
        automation.reward_button_url
      )
    : buildFollowGateMessage(
        automation.follow_gate_message,
        automation.follow_gate_button_text,
        execution.id
      );

  let sendOk = false;
  let sendError: string | undefined;

  if (isSimulated) {
    sendOk = true;
    await logWebhookEvent({
      direction: "outbound",
      eventType: "private_reply",
      executionId: execution.id,
      payload: {
        simulated: true,
        commentId: event.commentId,
        mode: shouldDeliverImmediately ? "reward" : "follow_gate",
        message: dmPayload,
      },
      httpStatus: 200,
    });
  } else {
    if (!settings.access_token || !settings.ig_account_id) {
      sendOk = false;
      sendError = "Instagram credentials not configured in Settings";
    } else {
      const sendRes = await sendPrivateReply(settings, event.commentId, dmPayload);
      sendOk = sendRes.ok;
      sendError = sendRes.error;
      await logWebhookEvent({
        direction: "outbound",
        eventType: "private_reply",
        executionId: execution.id,
        payload: {
          commentId: event.commentId,
          mode: shouldDeliverImmediately ? "reward" : "follow_gate",
          message: dmPayload,
          response: sendRes.data,
          error: sendRes.error,
        },
        httpStatus: sendRes.status,
      });
    }
  }

  if (!sendOk) {
    await supabase
      .from("executions")
      .update({
        status: "failed",
        public_reply_sent: publicReplySent,
        error_message: sendError || "Failed to send Private Reply",
      })
      .eq("id", execution.id);

    return {
      matched: true,
      status: "failed",
      executionId: execution.id,
      automationId: automation.id,
      automationName: automation.name,
      publicReplyText,
      dmPayload,
      followStatus,
      reason: sendError,
    };
  }

  const finalStatus = shouldDeliverImmediately ? "delivered" : "awaiting_follow";

  await supabase
    .from("executions")
    .update({
      status: finalStatus,
      public_reply_sent: publicReplySent,
      follow_check_attempts: automation.require_follow ? 1 : 0,
      gate_dm_sent_at: shouldDeliverImmediately ? null : new Date().toISOString(),
      delivered_at: shouldDeliverImmediately ? new Date().toISOString() : null,
      error_message: null,
    })
    .eq("id", execution.id);

  await incrementStat(
    automation.id,
    shouldDeliverImmediately ? "delivered" : "gated"
  );

  return {
    matched: true,
    status: finalStatus,
    executionId: execution.id,
    automationId: automation.id,
    automationName: automation.name,
    publicReplyText,
    dmPayload,
    followStatus,
  };
}

/**
 * Processes an Instagram DM postback (e.g., user tapped "I'm Following! Send It").
 * Re-verifies `is_user_follow_business` and delivers the reward if they now follow!
 */
export async function processPostbackEvent(
  event: PostbackEventInput,
  options: SimulationOptions = {}
): Promise<EngineActionOutcome> {
  const supabase = getSupabaseAdmin();
  const isSimulated = Boolean(options.simulate);

  // Extract executionId from payload "VERIFY_FOLLOW:<execution_id>"
  let execution: (Execution & { automation: Automation; contact: Contact }) | null =
    null;

  if (event.payload.startsWith("VERIFY_FOLLOW:")) {
    const executionId = event.payload.replace("VERIFY_FOLLOW:", "").trim();
    const { data } = await supabase
      .from("executions")
      .select("*, automation:automations(*), contact:contacts(*)")
      .eq("id", executionId)
      .maybeSingle();

    if (data) {
      execution = data as unknown as Execution & {
        automation: Automation;
        contact: Contact;
      };
    }
  }

  // Fallback: look up most recent awaiting_follow execution for this senderId
  if (!execution) {
    const { data: contact } = await supabase
      .from("contacts")
      .select("id")
      .eq("ig_user_id", event.senderId)
      .maybeSingle();

    if (contact) {
      const { data } = await supabase
        .from("executions")
        .select("*, automation:automations(*), contact:contacts(*)")
        .eq("contact_id", contact.id)
        .eq("status", "awaiting_follow")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        execution = data as unknown as Execution & {
          automation: Automation;
          contact: Contact;
        };
      }
    }
  }

  if (!execution || !execution.automation) {
    return {
      matched: false,
      status: "no_match",
      reason: "No pending follow-gate execution found for this user",
    };
  }

  if (execution.status === "delivered") {
    return {
      matched: true,
      status: "duplicate",
      executionId: execution.id,
      automationId: execution.automation_id,
      automationName: execution.automation.name,
      reason: "Reward was already delivered",
    };
  }

  const automation = execution.automation;
  // Reply from the account that owns the rule, not whichever account is first.
  const settings = await getInstagramSettings(automation.account_id);
  const igUserId = event.senderId || execution.contact?.ig_user_id;

  // Re-check follow status via Meta Graph API (or simulator flag)
  let isFollower = false;

  if (isSimulated) {
    isFollower = Boolean(options.simulatedIsFollower);
    await logWebhookEvent({
      direction: "outbound",
      eventType: "follow_check",
      executionId: execution.id,
      payload: {
        simulated: true,
        igUserId,
        recheck: true,
        is_user_follow_business: isFollower,
      },
      httpStatus: 200,
    });
  } else if (settings.access_token) {
    const check = await checkUserFollowStatus(settings, igUserId);
    // Strict gate (Isaac 2026-12-18: "the gate must make them follow"):
    // only a confirmed follow from Meta unlocks the reward. Without Advanced
    // Access, Meta refuses this check for people with no role on the app.
    isFollower = check.isFollower === true;

    await logWebhookEvent({
      direction: "outbound",
      eventType: "follow_check",
      executionId: execution.id,
      payload: {
        igUserId,
        recheck: true,
        is_user_follow_business: check.isFollower,
        raw: check.raw,
        error: check.error,
      },
      httpStatus: check.status,
    });
  }

  // Update contact follow status
  await supabase
    .from("contacts")
    .update({
      is_follower: isFollower,
      last_checked_at: new Date().toISOString(),
      last_interaction_at: new Date().toISOString(),
    })
    .eq("id", execution.contact_id);

  // Decide which DM to send: Reward DM (if now following) or Follow Retry DM (if still not following)
  const dmPayload: InstagramMessagePayload = isFollower
    ? buildRewardMessage(
        automation.reward_message,
        automation.reward_button_text,
        automation.reward_button_url
      )
    : buildFollowGateMessage(
        automation.follow_retry_message,
        automation.follow_gate_button_text,
        execution.id
      );

  let sendOk = false;
  let sendError: string | undefined;

  if (isSimulated) {
    sendOk = true;
    await logWebhookEvent({
      direction: "outbound",
      eventType: "dm",
      executionId: execution.id,
      payload: {
        simulated: true,
        recipientId: igUserId,
        mode: isFollower ? "reward" : "follow_retry",
        message: dmPayload,
      },
      httpStatus: 200,
    });
  } else {
    const sendRes = await sendDirectMessage(settings, igUserId, dmPayload);
    sendOk = sendRes.ok;
    sendError = sendRes.error;
    await logWebhookEvent({
      direction: "outbound",
      eventType: "dm",
      executionId: execution.id,
      payload: {
        recipientId: igUserId,
        mode: isFollower ? "reward" : "follow_retry",
        message: dmPayload,
        response: sendRes.data,
        error: sendRes.error,
      },
      httpStatus: sendRes.status,
    });
  }

  if (!sendOk) {
    await supabase
      .from("executions")
      .update({
        follow_check_attempts: execution.follow_check_attempts + 1,
        error_message: sendError || "Failed to send follow-up DM",
      })
      .eq("id", execution.id);

    return {
      matched: true,
      status: "failed",
      executionId: execution.id,
      automationId: automation.id,
      automationName: automation.name,
      dmPayload,
      followStatus: isFollower,
      reason: sendError,
    };
  }

  if (isFollower) {
    await supabase
      .from("executions")
      .update({
        status: "delivered",
        follow_check_attempts: execution.follow_check_attempts + 1,
        delivered_at: new Date().toISOString(),
        error_message: null,
      })
      .eq("id", execution.id);

    await incrementStat(automation.id, "delivered");

    return {
      matched: true,
      status: "delivered",
      executionId: execution.id,
      automationId: automation.id,
      automationName: automation.name,
      dmPayload,
      followStatus: true,
    };
  }

  await supabase
    .from("executions")
    .update({
      status: "awaiting_follow",
      follow_check_attempts: execution.follow_check_attempts + 1,
      error_message: null,
    })
    .eq("id", execution.id);

  return {
    matched: true,
    status: "awaiting_follow",
    executionId: execution.id,
    automationId: automation.id,
    automationName: automation.name,
    dmPayload,
    followStatus: false,
  };
}
