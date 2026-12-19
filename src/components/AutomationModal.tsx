"use client";

import React, { useState } from "react";
import {
  X,
  Lock,
  MessageSquare,
  Send,
  Sparkles,
  RefreshCw,
  Check,
  ExternalLink,
  Camera,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  Automation,
  InstagramMediaItem,
  MatchMode,
  PostScope,
  TriggerType,
} from "@/types/database";

interface AutomationModalProps {
  initial?: Automation | null;
  igUsername?: string;
  accountId?: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AutomationModal({
  initial,
  igUsername,
  accountId,
  onClose,
  onSaved,
}: AutomationModalProps) {
  const isEdit = Boolean(initial?.id);

  const [name, setName] = useState(initial?.name ?? "");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [postScope, setPostScope] = useState<PostScope>(
    initial?.post_scope ?? "any"
  );
  const [igMediaId, setIgMediaId] = useState(initial?.ig_media_id ?? "");
  const [mediaCaption, setMediaCaption] = useState(
    initial?.media_caption ?? ""
  );
  const [mediaThumbnailUrl, setMediaThumbnailUrl] = useState(
    initial?.media_thumbnail_url ?? ""
  );
  const [mediaPermalink, setMediaPermalink] = useState(
    initial?.media_permalink ?? ""
  );

  const [triggerType, setTriggerType] = useState<TriggerType>(
    initial?.trigger_type ?? "keywords"
  );
  const [keywordsText, setKeywordsText] = useState(
    (initial?.keywords ?? ["LINK", "SEND"]).join(", ")
  );
  const [matchMode, setMatchMode] = useState<MatchMode>(
    initial?.match_mode ?? "contains"
  );

  const [publicReplyEnabled, setPublicReplyEnabled] = useState(
    initial?.public_reply_enabled ?? true
  );
  const [publicReplies, setPublicReplies] = useState<string[]>(
    initial?.public_reply_templates?.length
      ? initial.public_reply_templates
      : [
          "Sent! Check your DMs 📩",
          "Just messaged you! Check your inbox ✨",
          "Done! Sent it straight to your DMs 🚀",
        ]
  );

  const [requireFollow, setRequireFollow] = useState(
    initial?.require_follow ?? true
  );
  const [followGateMessage, setFollowGateMessage] = useState(
    initial?.follow_gate_message ??
      "Hey! Follow our page first so I can send you the link 👇 Once you follow, tap the button below!"
  );
  const [followGateButtonText, setFollowGateButtonText] = useState(
    initial?.follow_gate_button_text ?? "I'm Following!"
  );
  const [followRetryMessage, setFollowRetryMessage] = useState(
    initial?.follow_retry_message ??
      "Looks like you haven't followed yet! Tap Follow on our profile first, then hit the button below 👇"
  );

  const [rewardMessage, setRewardMessage] = useState(
    initial?.reward_message ??
      "Thanks for following! 🎉 Here is the resource you asked for:"
  );
  const [rewardButtonText, setRewardButtonText] = useState(
    initial?.reward_button_text ?? "Open Link"
  );
  const [rewardButtonUrl, setRewardButtonUrl] = useState(
    initial?.reward_button_url ?? ""
  );
  const [dedupePerUser, setDedupePerUser] = useState(
    initial?.dedupe_per_user ?? true
  );

  const [mediaList, setMediaList] = useState<InstagramMediaItem[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoadMedia() {
    setLoadingMedia(true);
    setMediaError(null);
    try {
      const res = await fetch(
        accountId
          ? `/api/instagram/media?account=${encodeURIComponent(accountId)}`
          : "/api/instagram/media"
      );
      const data = (await res.json()) as {
        media?: InstagramMediaItem[];
        error?: string;
      };
      if (data.error) {
        setMediaError(data.error);
      }
      setMediaList(data.media ?? []);
    } catch {
      setMediaError("Could not load Instagram posts.");
    } finally {
      setLoadingMedia(false);
    }
  }

  function handleSelectMedia(item: InstagramMediaItem) {
    setIgMediaId(item.id);
    setMediaCaption((item.caption ?? "").slice(0, 120));
    setMediaThumbnailUrl(item.thumbnail_url || item.media_url || "");
    setMediaPermalink(item.permalink || "");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter an automation name.");
      return;
    }
    if (postScope === "specific" && !igMediaId.trim()) {
      setError("Select an Instagram post or enter its Media ID (or switch to Any Post).");
      return;
    }
    const keywords = keywordsText
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    if (triggerType === "keywords" && keywords.length === 0) {
      setError("Add at least one trigger keyword, or switch to Any Comment.");
      return;
    }
    if (!rewardMessage.trim()) {
      setError("Please enter the Reward DM message.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        is_active: isActive,
        post_scope: postScope,
        ig_media_id: postScope === "specific" ? igMediaId.trim() : null,
        media_caption: postScope === "specific" ? mediaCaption || null : null,
        media_thumbnail_url:
          postScope === "specific" ? mediaThumbnailUrl || null : null,
        media_permalink:
          postScope === "specific" ? mediaPermalink || null : null,
        trigger_type: triggerType,
        keywords,
        match_mode: matchMode,
        public_reply_enabled: publicReplyEnabled,
        public_reply_templates: publicReplies.map((r) => r.trim()).filter(Boolean),
        require_follow: requireFollow,
        follow_gate_message: followGateMessage.trim(),
        follow_gate_button_text: followGateButtonText.trim().slice(0, 20),
        follow_retry_message: followRetryMessage.trim(),
        reward_message: rewardMessage.trim(),
        reward_button_text: rewardButtonText.trim().slice(0, 20) || null,
        reward_button_url: rewardButtonUrl.trim() || null,
        dedupe_per_user: dedupePerUser,
        // New rules belong to the account picked at the top of the dashboard.
        ...(!isEdit && accountId ? { account_id: accountId } : {}),
      };

      const url = isEdit
        ? `/api/automations/${initial!.id}`
        : "/api/automations";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save automation");
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving automation.");
    } finally {
      setSaving(false);
    }
  }

  const parsedKeywords = keywordsText
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="relative flex flex-col w-full max-w-6xl max-h-[92vh] rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 bg-zinc-900/60">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-pink-500 to-amber-500 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                {isEdit ? "Edit Automation Flow" : "New Comment-to-DM Flow"}
              </h2>
              <p className="text-xs text-zinc-400">
                Configure trigger keywords, follow-gate check, and instant DM delivery
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body: 2 Columns (Form + Live Phone Preview) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-hidden">
          {/* Left Form */}
          <form
            id="automation-form"
            onSubmit={handleSubmit}
            className="lg:col-span-7 overflow-y-auto p-6 space-y-6 border-r border-zinc-800/80"
          >
            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            {/* Name & Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                  Flow Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Free Guide Reel — Comment LINK"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>
              <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 cursor-pointer">
                <span className="text-sm font-medium text-zinc-200">Active</span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-fuchsia-500"
                />
              </label>
            </div>

            {/* Step 1: Post Scope */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-300">
                    1
                  </span>
                  Which Post or Reel?
                </h3>
                <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPostScope("any")}
                    className={`px-3 py-1 rounded-md transition ${
                      postScope === "any"
                        ? "bg-zinc-800 text-white font-medium"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Any Post / Reel
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostScope("specific")}
                    className={`px-3 py-1 rounded-md transition ${
                      postScope === "specific"
                        ? "bg-zinc-800 text-white font-medium"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Specific Post
                  </button>
                </div>
              </div>

              {postScope === "specific" && (
                <div className="space-y-3 pt-1">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={igMediaId}
                      onChange={(e) => setIgMediaId(e.target.value)}
                      placeholder="Paste Instagram Media ID (e.g. 17910000000000000)"
                      className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleLoadMedia}
                      disabled={loadingMedia}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700 transition disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          loadingMedia ? "animate-spin" : ""
                        }`}
                      />
                      Load My Posts
                    </button>
                  </div>

                  {mediaError && (
                    <p className="text-xs text-amber-400">{mediaError}</p>
                  )}

                  {mediaList.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                      {mediaList.map((item) => {
                        const selected = item.id === igMediaId;
                        const thumb = item.thumbnail_url || item.media_url;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectMedia(item)}
                            className={`relative aspect-square rounded-xl overflow-hidden border text-left transition ${
                              selected
                                ? "border-fuchsia-500 ring-2 ring-fuchsia-500/40"
                                : "border-zinc-800 hover:border-zinc-600"
                            }`}
                          >
                            {thumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={thumb}
                                alt={item.caption || "Instagram post"}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="h-full w-full bg-zinc-900 flex items-center justify-center">
                                <Camera className="h-5 w-5 text-zinc-600" />
                              </div>
                            )}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-1.5">
                              <p className="text-[10px] text-zinc-200 line-clamp-2">
                                {item.caption || item.media_type}
                              </p>
                            </div>
                            {selected && (
                              <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-500 text-white">
                                <Check className="h-3 w-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Step 2: Trigger Keywords */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-300">
                    2
                  </span>
                  Comment Trigger
                </h3>
                <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setTriggerType("keywords")}
                    className={`px-3 py-1 rounded-md transition ${
                      triggerType === "keywords"
                        ? "bg-zinc-800 text-white font-medium"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Specific Keywords
                  </button>
                  <button
                    type="button"
                    onClick={() => setTriggerType("any_comment")}
                    className={`px-3 py-1 rounded-md transition ${
                      triggerType === "any_comment"
                        ? "bg-zinc-800 text-white font-medium"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Any Comment
                  </button>
                </div>
              </div>

              {triggerType === "keywords" && (
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Keywords (comma-separated, case-insensitive)
                    </label>
                    <input
                      type="text"
                      value={keywordsText}
                      onChange={(e) => setKeywordsText(e.target.value)}
                      placeholder="LINK, STEAM, SEND, GUIDE"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-4 text-xs text-zinc-400">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="matchMode"
                        checked={matchMode === "contains"}
                        onChange={() => setMatchMode("contains")}
                        className="accent-fuchsia-500"
                      />
                      Comment contains keyword
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="matchMode"
                        checked={matchMode === "exact"}
                        onChange={() => setMatchMode("exact")}
                        className="accent-fuchsia-500"
                      />
                      Exact match only
                    </label>
                  </div>
                </div>
              )}

              {/* Public Reply */}
              <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
                    Auto-reply publicly to comment (randomized)
                  </span>
                  <input
                    type="checkbox"
                    checked={publicReplyEnabled}
                    onChange={(e) => setPublicReplyEnabled(e.target.checked)}
                    className="h-4 w-4 accent-fuchsia-500"
                  />
                </label>

                {publicReplyEnabled && (
                  <div className="space-y-1.5">
                    {publicReplies.map((reply, idx) => (
                      <div key={idx} className="flex gap-1.5">
                        <input
                          type="text"
                          value={reply}
                          onChange={(e) => {
                            const next = [...publicReplies];
                            next[idx] = e.target.value;
                            setPublicReplies(next);
                          }}
                          className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 focus:border-fuchsia-500 focus:outline-none"
                        />
                        {publicReplies.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPublicReplies(
                                publicReplies.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPublicReplies([...publicReplies, ""])}
                      className="inline-flex items-center gap-1 text-xs text-fuchsia-400 hover:text-fuchsia-300"
                    >
                      <Plus className="h-3 w-3" /> Add reply variation
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Step 3: Follow-Gate */}
            <section
              className={`rounded-2xl border p-4 space-y-3 transition ${
                requireFollow
                  ? "border-fuchsia-500/40 bg-fuchsia-500/5"
                  : "border-zinc-800 bg-zinc-900/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-500/20 text-fuchsia-300">
                      <Lock className="h-3 w-3" />
                    </span>
                    Require Follow Before Sending (Follow-Gate)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Checks <code className="text-zinc-300">is_user_follow_business</code> via Meta API. Non-followers get a Follow prompt first.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={requireFollow}
                  onChange={(e) => setRequireFollow(e.target.checked)}
                  className="h-5 w-5 accent-fuchsia-500 cursor-pointer"
                />
              </div>

              {requireFollow && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Follow-Gate DM Message (sent to non-followers)
                    </label>
                    <textarea
                      rows={2}
                      value={followGateMessage}
                      onChange={(e) => setFollowGateMessage(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Verify Button Label (max 20 chars)
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={followGateButtonText}
                        onChange={(e) => setFollowGateButtonText(e.target.value)}
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-end">
                      <p className="text-[11px] text-zinc-500 pb-2">
                        {followGateButtonText.length}/20 chars · Fires instant follow re-check when tapped
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Not-Following Retry Message (if they tap without following)
                    </label>
                    <textarea
                      rows={2}
                      value={followRetryMessage}
                      onChange={(e) => setFollowRetryMessage(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Step 4: Reward DM */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Send className="h-3 w-3" />
                </span>
                Reward DM (Sent After Follow Verified)
              </h3>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  DM Message
                </label>
                <textarea
                  rows={3}
                  value={rewardMessage}
                  onChange={(e) => setRewardMessage(e.target.value)}
                  placeholder="Here's your free download link! 🎉"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    CTA Button Label (optional, max 20 chars)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={rewardButtonText}
                    onChange={(e) => setRewardButtonText(e.target.value)}
                    placeholder="Get the Link"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    CTA Link URL (optional)
                  </label>
                  <input
                    type="url"
                    value={rewardButtonUrl}
                    onChange={(e) => setRewardButtonUrl(e.target.value)}
                    placeholder="https://your-site.com/freebie"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 text-xs text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dedupePerUser}
                  onChange={(e) => setDedupePerUser(e.target.checked)}
                  className="accent-fuchsia-500"
                />
                Send once per user (skip if this user already received this reward)
              </label>
            </section>
          </form>

          {/* Right Live Phone Preview */}
          <div className="hidden lg:flex lg:col-span-5 flex-col items-center justify-center bg-zinc-900/30 p-6 overflow-y-auto">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 mb-3">
              Live Instagram DM Preview
            </p>
            <div className="w-full max-w-[330px] rounded-[2.2rem] border-[6px] border-zinc-800 bg-black shadow-2xl overflow-hidden">
              {/* Phone Top Bar */}
              <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-900 bg-zinc-950">
                <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 p-[1.5px]">
                  <div className="h-full w-full rounded-full bg-zinc-950 flex items-center justify-center text-[10px] font-bold text-white">
                    IG
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    @{igUsername || "your_brand"}
                  </p>
                  <p className="text-[10px] text-zinc-500">Instagram DM</p>
                </div>
              </div>

              {/* Chat Canvas */}
              <div className="p-3.5 space-y-3 text-xs min-h-[420px]">
                {/* Comment Trigger Chip */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5">
                  <p className="text-[10px] text-zinc-400 mb-1">
                    Commented on {postScope === "any" ? "any post" : "selected post"}:
                  </p>
                  <p className="text-zinc-100 font-medium">
                    &ldquo;{triggerType === "any_comment" ? "Love this! 🔥" : parsedKeywords[0] || "LINK"}&rdquo;
                  </p>
                  {publicReplyEnabled && publicReplies[0] && (
                    <p className="text-[10px] text-fuchsia-400 mt-1.5">
                      ↳ Public reply: {publicReplies[0]}
                    </p>
                  )}
                </div>

                {/* Follow-Gate DM */}
                {requireFollow && (
                  <>
                    <div className="max-w-[88%] rounded-2xl rounded-tl-sm bg-zinc-900 border border-zinc-800 overflow-hidden">
                      <p className="p-3 text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {followGateMessage || "Follow us first!"}
                      </p>
                      <div className="border-t border-zinc-800 px-3 py-2 text-center font-semibold text-sky-400 bg-zinc-900/80">
                        {followGateButtonText || "I'm Following!"}
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <span className="rounded-2xl rounded-tr-sm bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-1.5 text-[11px] font-medium text-white">
                        {followGateButtonText || "I'm Following!"}
                      </span>
                    </div>

                    <div className="flex items-center justify-center gap-1.5 text-[10px] text-emerald-400">
                      <Check className="h-3 w-3" /> Follow verified via Meta API
                    </div>
                  </>
                )}

                {/* Reward DM */}
                <div className="max-w-[88%] rounded-2xl rounded-tl-sm bg-zinc-900 border border-emerald-500/30 overflow-hidden">
                  <p className="p-3 text-zinc-100 leading-relaxed whitespace-pre-wrap">
                    {rewardMessage || "Here is your link!"}
                  </p>
                  {rewardButtonUrl && rewardButtonText && (
                    <div className="border-t border-zinc-800 px-3 py-2 text-center font-semibold text-sky-400 flex items-center justify-center gap-1">
                      {rewardButtonText}
                      <ExternalLink className="h-3 w-3" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-zinc-800 bg-zinc-900/60">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="automation-form"
            disabled={saving}
            className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-5 py-2 text-sm font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition disabled:opacity-50"
          >
            {saving
              ? "Saving..."
              : isEdit
              ? "Save Changes"
              : "Publish Automation"}
          </button>
        </div>
      </div>
    </div>
  );
}
