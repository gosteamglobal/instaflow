import crypto from "crypto";
import type { InstagramMediaItem, InstagramSettings } from "@/types/database";

export interface GraphApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export interface FollowCheckResult {
  ok: boolean;
  status: number;
  isFollower: boolean | null;
  username?: string;
  name?: string;
  raw: Record<string, unknown>;
  error?: string;
}

export type InstagramMessagePayload =
  | { text: string }
  | {
      attachment: {
        type: "template";
        payload: {
          template_type: "button";
          text: string;
          buttons: Array<
            | { type: "postback"; title: string; payload: string }
            | { type: "web_url"; title: string; url: string }
          >;
        };
      };
    };

function getGraphBaseUrl(settings: Pick<InstagramSettings, "api_host" | "api_version">): string {
  const host = settings.api_host || "graph.facebook.com";
  const version = settings.api_version || "v22.0";
  return `https://${host}/${version}`;
}

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC-SHA256 webhook header.
 * Returns true when appSecret is empty (dev/testing mode) or when signature matches.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!appSecret) {
    return true;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");

  const sigBuf = Buffer.from(signatureHeader, "utf8");
  const expBuf = Buffer.from(expected, "utf8");

  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Builds the Follow-Gate DM payload using Instagram's Button Template
 * with a postback button that triggers follow re-verification when tapped.
 */
export function buildFollowGateMessage(
  messageText: string,
  buttonTitle: string,
  executionId: string
): InstagramMessagePayload {
  // Instagram button titles max out at 20 characters
  const safeTitle = (buttonTitle || "I'm Following!").trim().slice(0, 20);

  return {
    attachment: {
      type: "template",
      payload: {
        template_type: "button",
        text: messageText,
        buttons: [
          {
            type: "postback",
            title: safeTitle,
            payload: `VERIFY_FOLLOW:${executionId}`,
          },
        ],
      },
    },
  };
}

/**
 * Builds the Reward DM payload (either plain text or Button Template with CTA URL).
 */
export function buildRewardMessage(
  messageText: string,
  buttonTitle?: string | null,
  buttonUrl?: string | null
): InstagramMessagePayload {
  const cleanUrl = buttonUrl?.trim();
  const cleanTitle = buttonTitle?.trim();

  if (cleanUrl && cleanTitle) {
    return {
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text: messageText,
          buttons: [
            {
              type: "web_url",
              title: cleanTitle.slice(0, 20),
              url: cleanUrl,
            },
          ],
        },
      },
    };
  }

  return { text: messageText };
}

/**
 * Verifies the connected Instagram Business/Creator account credentials.
 */
export async function getInstagramProfile(
  settings: Pick<InstagramSettings, "ig_account_id" | "access_token" | "api_host" | "api_version">
): Promise<GraphApiResult<{ id: string; username?: string; name?: string; followers_count?: number }>> {
  const baseUrl = getGraphBaseUrl(settings);
  const fields =
    settings.api_host === "graph.instagram.com"
      ? "user_id,username,name,followers_count"
      : "id,username,name,followers_count";

  const nodeId = settings.ig_account_id || "me";
  const url = `${baseUrl}/${encodeURIComponent(nodeId)}?fields=${fields}&access_token=${encodeURIComponent(settings.access_token)}`;

  const res = await fetch(url, { method: "GET", cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    const errObj = json.error as { message?: string } | undefined;
    return {
      ok: false,
      status: res.status,
      data: null,
      error: errObj?.message || `Graph API HTTP ${res.status}`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: {
      id: String(json.id || json.user_id || settings.ig_account_id),
      username: json.username ? String(json.username) : undefined,
      name: json.name ? String(json.name) : undefined,
      followers_count:
        typeof json.followers_count === "number" ? json.followers_count : undefined,
    },
  };
}

/**
 * Fetches recent posts & reels from the connected Instagram account.
 */
export async function fetchInstagramMedia(
  settings: Pick<InstagramSettings, "ig_account_id" | "access_token" | "api_host" | "api_version">,
  limit = 24
): Promise<GraphApiResult<InstagramMediaItem[]>> {
  const baseUrl = getGraphBaseUrl(settings);
  const nodeId = settings.ig_account_id || "me";
  const fields =
    "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,comments_count,like_count";
  const url = `${baseUrl}/${encodeURIComponent(nodeId)}/media?fields=${fields}&limit=${limit}&access_token=${encodeURIComponent(settings.access_token)}`;

  const res = await fetch(url, { method: "GET", cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as {
    data?: InstagramMediaItem[];
    error?: { message?: string };
  };

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: json.error?.message || `Failed to fetch media (HTTP ${res.status})`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: json.data ?? [],
  };
}

/**
 * Checks whether an Instagram-scoped user (IGSID) follows the business account.
 * Uses Meta's `is_user_follow_business` field on the IGSID node.
 */
const pageTokenCache = new Map<string, { token: string; at: number }>();

/**
 * Facebook-login accounts (graph.facebook.com) can only read a user's profile
 * (is_user_follow_business) with the linked Page's access token; a system-user
 * token gets "(#100) The page is not linked...". Finds the Page whose
 * instagram_business_account is this IG account and returns its token.
 * Falls back to the account token when no Page is found.
 */
async function getProfileToken(
  settings: Pick<InstagramSettings, "access_token" | "api_host" | "api_version"> & {
    ig_account_id?: string | null;
  }
): Promise<string> {
  if (settings.api_host === "graph.instagram.com" || !settings.ig_account_id) {
    return settings.access_token;
  }
  const cacheKey = `${settings.ig_account_id}:${settings.access_token.slice(-12)}`;
  const hit = pageTokenCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.token;
  try {
    const url = `${getGraphBaseUrl(settings)}/me/accounts?fields=access_token,instagram_business_account&limit=100&access_token=${encodeURIComponent(settings.access_token)}`;
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ access_token?: string; instagram_business_account?: { id?: string } }>;
    };
    const page = (json.data || []).find(
      (p) => p.instagram_business_account?.id === settings.ig_account_id && p.access_token
    );
    if (page?.access_token) {
      pageTokenCache.set(cacheKey, { token: page.access_token, at: Date.now() });
      return page.access_token;
    }
  } catch {
    // fall through to the account token
  }
  return settings.access_token;
}

export async function checkUserFollowStatus(
  settings: Pick<InstagramSettings, "access_token" | "api_host" | "api_version"> & {
    ig_account_id?: string | null;
  },
  igUserId: string
): Promise<FollowCheckResult> {
  const baseUrl = getGraphBaseUrl(settings);
  const token = await getProfileToken(settings);
  const url = `${baseUrl}/${encodeURIComponent(igUserId)}?fields=name,username,is_user_follow_business&access_token=${encodeURIComponent(token)}`;

  try {
    const res = await fetch(url, { method: "GET", cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      const errObj = json.error as { message?: string } | undefined;
      return {
        ok: false,
        status: res.status,
        isFollower: null,
        raw: json,
        error: errObj?.message || `Follow check failed (HTTP ${res.status})`,
      };
    }

    const isFollower =
      typeof json.is_user_follow_business === "boolean"
        ? json.is_user_follow_business
        : null;

    return {
      ok: true,
      status: res.status,
      isFollower,
      username: json.username ? String(json.username) : undefined,
      name: json.name ? String(json.name) : undefined,
      raw: json,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      isFollower: null,
      raw: {},
      error: err instanceof Error ? err.message : "Network error during follow check",
    };
  }
}

/**
 * Sends an Instagram Private Reply DM tied to a specific comment_id.
 * Allowed once per comment within 7 days.
 */
export async function sendPrivateReply(
  settings: Pick<InstagramSettings, "ig_account_id" | "access_token" | "api_host" | "api_version">,
  commentId: string,
  message: InstagramMessagePayload
): Promise<GraphApiResult> {
  const baseUrl = getGraphBaseUrl(settings);
  const nodeId = settings.ig_account_id || "me";
  const url = `${baseUrl}/${encodeURIComponent(nodeId)}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.access_token}`,
    },
    body: JSON.stringify({
      recipient: { comment_id: commentId },
      message,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = json.error as { message?: string } | undefined;
    return {
      ok: false,
      status: res.status,
      data: json,
      error: errObj?.message || `Private reply failed (HTTP ${res.status})`,
    };
  }

  return { ok: true, status: res.status, data: json };
}

/**
 * Sends a standard Instagram Direct Message to an IGSID (inside the 24-hour window,
 * e.g. immediately after the user taps "I'm Following! Send It").
 */
export async function sendDirectMessage(
  settings: Pick<InstagramSettings, "ig_account_id" | "access_token" | "api_host" | "api_version">,
  recipientId: string,
  message: InstagramMessagePayload
): Promise<GraphApiResult> {
  const baseUrl = getGraphBaseUrl(settings);
  const nodeId = settings.ig_account_id || "me";
  const url = `${baseUrl}/${encodeURIComponent(nodeId)}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.access_token}`,
    },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = json.error as { message?: string } | undefined;
    return {
      ok: false,
      status: res.status,
      data: json,
      error: errObj?.message || `Direct message failed (HTTP ${res.status})`,
    };
  }

  return { ok: true, status: res.status, data: json };
}

/**
 * Sends a public reply directly under the user's Instagram comment.
 */
export async function sendPublicCommentReply(
  settings: Pick<InstagramSettings, "access_token" | "api_host" | "api_version">,
  commentId: string,
  message: string
): Promise<GraphApiResult> {
  const baseUrl = getGraphBaseUrl(settings);
  const url = `${baseUrl}/${encodeURIComponent(commentId)}/replies`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.access_token}`,
    },
    body: JSON.stringify({ message }),
  });

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = json.error as { message?: string } | undefined;
    return {
      ok: false,
      status: res.status,
      data: json,
      error: errObj?.message || `Public comment reply failed (HTTP ${res.status})`,
    };
  }

  return { ok: true, status: res.status, data: json };
}
