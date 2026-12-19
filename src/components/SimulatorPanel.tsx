"use client";

import React, { useState } from "react";
import {
  Play,
  RotateCcw,
  UserCheck,
  UserX,
  Send,
  ExternalLink,
  CheckCircle2,
  Lock,
} from "lucide-react";
import type { Automation } from "@/types/database";
import type { InstagramMessagePayload } from "@/lib/instagram";

interface ChatBubble {
  id: string;
  sender: "user" | "bot" | "system";
  text: string;
  button?: {
    type: "postback" | "web_url";
    title: string;
    payload?: string;
    url?: string;
  };
  executionId?: string;
}

interface SimulatorPanelProps {
  automations: Automation[];
  igUsername?: string;
  accountId?: string | null;
  onActivityCreated: () => void;
}

function extractMessageDisplay(payload: InstagramMessagePayload | null | undefined): {
  text: string;
  button?: ChatBubble["button"];
} {
  if (!payload) return { text: "" };
  if ("text" in payload) {
    return { text: payload.text };
  }
  const tpl = payload.attachment.payload;
  const firstBtn = tpl.buttons[0];
  return {
    text: tpl.text,
    button: firstBtn
      ? firstBtn.type === "postback"
        ? { type: "postback", title: firstBtn.title, payload: firstBtn.payload }
        : { type: "web_url", title: firstBtn.title, url: firstBtn.url }
      : undefined,
  };
}

export function SimulatorPanel({
  automations,
  igUsername,
  accountId,
  onActivityCreated,
}: SimulatorPanelProps) {
  const [selectedAutoId, setSelectedAutoId] = useState<string>(
    automations[0]?.id ?? ""
  );
  const [username, setUsername] = useState("ada_creator");
  const [commentText, setCommentText] = useState("LINK please!");
  const [isFollower, setIsFollower] = useState(false);

  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [pendingExecutionId, setPendingExecutionId] = useState<string | null>(
    null
  );
  const [running, setRunning] = useState(false);

  const selectedAuto = automations.find((a) => a.id === selectedAutoId);

  async function handleSimulateComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;

    setRunning(true);
    const mediaId =
      selectedAuto?.post_scope === "specific" && selectedAuto.ig_media_id
        ? selectedAuto.ig_media_id
        : "sim_media_any";

    setMessages((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        sender: "user",
        text: `Commented: "${commentText.trim()}"`,
      },
    ]);

    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "comment",
          accountId: accountId || undefined,
          mediaId,
          commentText: commentText.trim(),
          username: username.trim() || "test_viewer",
          isFollower,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        outcome?: {
          matched: boolean;
          status: string;
          executionId?: string;
          automationName?: string;
          publicReplyText?: string | null;
          dmPayload?: InstagramMessagePayload | null;
          reason?: string;
        };
      };

      if (!res.ok || !data.outcome) {
        setMessages((prev) => [
          ...prev,
          {
            id: `sys_${Date.now()}`,
            sender: "system",
            text: data.error || "Simulation request failed",
          },
        ]);
        return;
      }

      const out = data.outcome;
      if (!out.matched) {
        setMessages((prev) => [
          ...prev,
          {
            id: `sys_${Date.now()}`,
            sender: "system",
            text: `No automation triggered: ${out.reason || "No match"}`,
          },
        ]);
        return;
      }

      const nextBubbles: ChatBubble[] = [];
      if (out.publicReplyText) {
        nextBubbles.push({
          id: `pub_${Date.now()}`,
          sender: "system",
          text: `Public comment reply: "${out.publicReplyText}"`,
        });
      }

      const dm = extractMessageDisplay(out.dmPayload);
      if (dm.text) {
        nextBubbles.push({
          id: `bot_${Date.now() + 1}`,
          sender: "bot",
          text: dm.text,
          button: dm.button,
          executionId: out.executionId,
        });
      }

      if (out.status === "awaiting_follow" && out.executionId) {
        setPendingExecutionId(out.executionId);
      } else if (out.status === "delivered") {
        setPendingExecutionId(null);
        nextBubbles.push({
          id: `done_${Date.now() + 2}`,
          sender: "system",
          text: `Delivered immediately via "${out.automationName}"`,
        });
      }

      setMessages((prev) => [...prev, ...nextBubbles]);
      onActivityCreated();
    } finally {
      setRunning(false);
    }
  }

  async function handleTapVerifyButton(executionId: string, buttonTitle: string) {
    setRunning(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `tap_${Date.now()}`,
        sender: "user",
        text: buttonTitle,
      },
    ]);

    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_follow",
          executionId,
          username: username.trim() || "test_viewer",
          isFollower,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        outcome?: {
          status: string;
          dmPayload?: InstagramMessagePayload | null;
          followStatus?: boolean | null;
          reason?: string;
        };
      };

      if (!res.ok || !data.outcome) {
        setMessages((prev) => [
          ...prev,
          {
            id: `sys_${Date.now()}`,
            sender: "system",
            text: data.error || "Follow check failed",
          },
        ]);
        return;
      }

      const out = data.outcome;
      const dm = extractMessageDisplay(out.dmPayload);
      const nextBubbles: ChatBubble[] = [
        {
          id: `chk_${Date.now()}`,
          sender: "system",
          text: out.followStatus
            ? "Meta API check: is_user_follow_business = true ✅"
            : "Meta API check: is_user_follow_business = false ❌",
        },
      ];

      if (dm.text) {
        nextBubbles.push({
          id: `bot_${Date.now() + 1}`,
          sender: "bot",
          text: dm.text,
          button: dm.button,
          executionId,
        });
      }

      if (out.status === "delivered") {
        setPendingExecutionId(null);
      }

      setMessages((prev) => [...prev, ...nextBubbles]);
      onActivityCreated();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left Controls */}
      <form
        onSubmit={handleSimulateComment}
        className="lg:col-span-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4 h-fit"
      >
        <div>
          <h3 className="text-base font-semibold text-zinc-100">
            Interactive Follow-Gate Simulator
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Test your real database automations without spamming Instagram. Toggle the user&apos;s follow status before &amp; after tapping the Follow-Gate button!
          </p>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Target Automation (for Post ID matching)
          </label>
          <select
            value={selectedAutoId}
            onChange={(e) => setSelectedAutoId(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          >
            <option value="">Any active automation</option>
            {automations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.is_active ? "Active" : "Paused"})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Simulated Viewer Username
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="ada_creator"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Comment Text
          </label>
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="LINK please!"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        {/* Follower Toggle */}
        <div
          className={`rounded-xl border p-3.5 transition ${
            isFollower
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-amber-500/40 bg-amber-500/10"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {isFollower ? (
                <UserCheck className="h-5 w-5 text-emerald-400 shrink-0" />
              ) : (
                <UserX className="h-5 w-5 text-amber-400 shrink-0" />
              )}
              <div>
                <p className="text-sm font-semibold text-zinc-100">
                  {isFollower
                    ? "User FOLLOWS your account"
                    : "User does NOT follow yet"}
                </p>
                <p className="text-[11px] text-zinc-400">
                  Flip this ON after the gate DM arrives to simulate them hitting Follow!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsFollower((v) => !v)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isFollower
                  ? "bg-emerald-600 text-white hover:bg-emerald-500"
                  : "bg-amber-600 text-white hover:bg-amber-500"
              }`}
            >
              {isFollower ? "Unfollow" : "Follow Now"}
            </button>
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={running}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {running ? "Running..." : "Simulate Comment"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setPendingExecutionId(null);
            }}
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            title="Clear chat"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Right Interactive DM Thread */}
      <div className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-zinc-950 flex flex-col overflow-hidden min-h-[480px]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 flex items-center justify-center text-xs font-bold text-white">
              IG
            </div>
            <div>
              <p className="text-sm font-semibold text-zinc-100">
                @{igUsername || "your_brand"} ↔ @{username || "test_viewer"}
              </p>
              <p className="text-[11px] text-zinc-400">
                {pendingExecutionId
                  ? "Awaiting Follow Verification — toggle 'Follow Now' on the left, then click the button below"
                  : "Live Engine Output"}
              </p>
            </div>
          </div>
          {pendingExecutionId ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-amber-300">
              <Lock className="h-3 w-3" /> Follow-Gated
            </span>
          ) : messages.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> Ready
            </span>
          ) : null}
        </div>

        <div className="flex-1 p-5 space-y-3 overflow-y-auto">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16 text-zinc-500">
              <Send className="h-8 w-8 mb-3 opacity-40" />
              <p className="text-sm font-medium text-zinc-400">
                No simulated messages yet
              </p>
              <p className="text-xs max-w-sm mt-1">
                Click &ldquo;Simulate Comment&rdquo; to trigger your active automation and test the Follow-Gate experience end-to-end.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.sender === "system") {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <span className="rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1 text-[11px] text-zinc-400">
                      {msg.text}
                    </span>
                  </div>
                );
              }

              if (msg.sender === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[78%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm text-white">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-zinc-900 border border-zinc-800 overflow-hidden">
                    <p className="px-4 py-3 text-sm text-zinc-100 whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>
                    {msg.button && msg.button.type === "postback" && msg.executionId && (
                      <button
                        type="button"
                        disabled={running}
                        onClick={() =>
                          handleTapVerifyButton(
                            msg.executionId!,
                            msg.button!.title
                          )
                        }
                        className="w-full border-t border-zinc-800 bg-zinc-900/90 hover:bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-sky-400 transition disabled:opacity-50"
                      >
                        {msg.button.title}
                      </button>
                    )}
                    {msg.button && msg.button.type === "web_url" && (
                      <a
                        href={msg.button.url}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full border-t border-zinc-800 bg-zinc-900/90 hover:bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-sky-400 flex items-center justify-center gap-1.5 transition"
                      >
                        {msg.button.title}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
