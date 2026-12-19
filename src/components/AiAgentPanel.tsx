"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Send,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  PauseCircle,
  PlayCircle,
  Sparkles,
  User,
} from "lucide-react";
import type { AiAgentSettings, AiMessage, AiProvider } from "@/types/database";

interface ModelOption {
  id: string;
  label: string;
}

interface AiAgentPanelProps {
  igUsername?: string;
  /** The Instagram account whose agent this panel edits. */
  accountId?: string | null;
  onStatusChange?: (enabled: boolean) => void;
}

export function AiAgentPanel({
  igUsername,
  accountId,
  onStatusChange,
}: AiAgentPanelProps) {
  const accountQuery = accountId
    ? `?account=${encodeURIComponent(accountId)}`
    : "";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [keys, setKeys] = useState<{ groq: boolean; anthropic: boolean }>({
    groq: false,
    anthropic: false,
  });
  const [models, setModels] = useState<Record<AiProvider, ModelOption[]>>({
    groq: [
      { id: "openai/gpt-oss-120b", label: "OpenAI GPT-OSS 120B (Best Quality)" },
      { id: "openai/gpt-oss-20b", label: "OpenAI GPT-OSS 20B (Ultra-Fast)" },
      { id: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B (Smart & Fast)" },
    ],
    anthropic: [
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku (Fast)" },
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (Best Quality)" },
    ],
  });

  const [isEnabled, setIsEnabled] = useState(false);
  const [provider, setProvider] = useState<AiProvider>("groq");
  const [model, setModel] = useState("openai/gpt-oss-120b");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [knowledgeBase, setKnowledgeBase] = useState("");
  const [handoffKeywordsText, setHandoffKeywordsText] = useState(
    "human, real person, speak to someone, call me, agent"
  );
  const [handoffMessage, setHandoffMessage] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [maxHistory, setMaxHistory] = useState(12);

  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [recentMessages, setRecentMessages] = useState<AiMessage[]>([]);

  // Test chat state
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: "user" | "assistant"; content: string; handoff?: boolean }>
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);

  const loadAiData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/ai-agent${accountQuery}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        settings: AiAgentSettings;
        keys: { groq: boolean; anthropic: boolean };
        models: Record<AiProvider, ModelOption[]>;
        messages: AiMessage[];
      };

      const s = data.settings;
      setIsEnabled(s.is_enabled);
      setProvider(s.provider);
      setModel(s.model);
      setSystemPrompt(s.system_prompt);
      setKnowledgeBase(s.knowledge_base || "");
      setHandoffKeywordsText((s.handoff_keywords || []).join(", "));
      setHandoffMessage(s.handoff_message);
      setTemperature(Number(s.temperature ?? 0.7));
      setMaxHistory(Number(s.max_history_messages ?? 12));
      setKeys(data.keys);
      if (data.models) setModels(data.models);
      setRecentMessages(data.messages ?? []);
      onStatusChange?.(s.is_enabled);
    } finally {
      setLoading(false);
    }
  }, [onStatusChange, accountQuery]);

  useEffect(() => {
    loadAiData();
  }, [loadAiData]);

  function handleProviderChange(nextProvider: AiProvider) {
    setProvider(nextProvider);
    const firstModel = models[nextProvider]?.[0]?.id;
    if (firstModel) setModel(firstModel);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const handoffKeywords = handoffKeywordsText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);

      const res = await fetch(`/api/ai-agent${accountQuery}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          is_enabled: isEnabled,
          provider,
          model,
          system_prompt: systemPrompt,
          knowledge_base: knowledgeBase,
          handoff_keywords: handoffKeywords,
          handoff_message: handoffMessage,
          temperature,
          max_history_messages: maxHistory,
        }),
      });

      const data = (await res.json()) as {
        settings?: AiAgentSettings;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          type: "error",
          text: data.error || "Failed to save AI Agent settings",
        });
        return;
      }

      onStatusChange?.(isEnabled);
      setStatusMsg({
        type: "success",
        text: isEnabled
          ? "AI DM Agent saved and LIVE on Instagram DMs!"
          : "AI DM Agent settings saved (currently paused).",
      });
    } catch {
      setStatusMsg({ type: "error", text: "Network error saving settings." });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestSend(e: React.FormEvent) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || chatSending) return;

    const prevHistory = chatHistory.map(({ role, content }) => ({
      role,
      content,
    }));
    setChatHistory((prev) => [...prev, { role: "user", content: text }]);
    setChatInput("");
    setChatSending(true);

    try {
      const res = await fetch("/api/ai-agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: prevHistory,
          accountId: accountId || undefined,
          overrides: {
            provider,
            model,
            system_prompt: systemPrompt,
            knowledge_base: knowledgeBase,
            handoff_keywords: handoffKeywordsText
              .split(",")
              .map((k) => k.trim())
              .filter(Boolean),
            handoff_message: handoffMessage,
            temperature,
            max_history_messages: maxHistory,
          },
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        handoff?: boolean;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.reply) {
        setChatHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Error: ${data.error || "Could not generate reply"}`,
          },
        ]);
        return;
      }

      setChatHistory((prev) => [
        ...prev,
        { role: "assistant", content: data.reply!, handoff: data.handoff },
      ]);
    } finally {
      setChatSending(false);
    }
  }

  async function handleToggleContactPause(contactId: string, nextPaused: boolean) {
    await fetch(`/api/contacts/${contactId}/ai-toggle`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ai_paused: nextPaused }),
    });
    setRecentMessages((prev) =>
      prev.map((m) =>
        m.contact_id === contactId && m.contact
          ? { ...m, contact: { ...m.contact, ai_paused: nextPaused } }
          : m
      )
    );
  }

  // Group recent messages by contact for quick live conversation overview
  const latestByContact = Array.from(
    recentMessages.reduce((map, msg) => {
      if (!map.has(msg.contact_id)) {
        map.set(msg.contact_id, msg);
      }
      return map;
    }, new Map<string, AiMessage>()).values()
  );

  if (loading) {
    return (
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-xs text-zinc-400">
        Loading AI Agent configuration...
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: AI Agent Configuration */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                Instagram DM AI Agent
              </h3>
              <p className="text-xs text-zinc-400">
                Automatically chats with anyone who DMs @{igUsername || "your_brand"} (after Follow-Gates)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEnabled((v) => !v)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition ${
              isEnabled
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-zinc-800 border-zinc-700 text-zinc-400"
            }`}
          >
            {isEnabled ? "AI Agent: ON" : "AI Agent: OFF"}
          </button>
        </div>

        {statusMsg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
              statusMsg.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/40 bg-red-500/10 text-red-300"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Provider & Model */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              AI Provider
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleProviderChange("groq")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left transition ${
                  provider === "groq"
                    ? "border-fuchsia-500 bg-fuchsia-500/10 text-white"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <div>Groq</div>
                <div className="text-[10px] font-normal mt-0.5 text-emerald-400">
                  {keys.groq ? "Key Ready ✓" : "Missing Key"}
                </div>
              </button>
              <button
                type="button"
                onClick={() => handleProviderChange("anthropic")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold text-left transition ${
                  provider === "anthropic"
                    ? "border-fuchsia-500 bg-fuchsia-500/10 text-white"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <div>Anthropic Claude</div>
                <div className="text-[10px] font-normal mt-0.5 text-emerald-400">
                  {keys.anthropic ? "Key Ready ✓" : "Missing Key"}
                </div>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Model</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            >
              {(models[provider] ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Persona / System Prompt */}
        <div>
          <label className="block text-xs text-zinc-400 mb-1.5">
            AI Persona &amp; Instructions
          </label>
          <textarea
            rows={4}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        {/* Business Knowledge Base */}
        <div>
          <label className="block text-xs text-zinc-400 mb-1.5">
            Business Knowledge Base (Programs, Pricing, Links, FAQs)
          </label>
          <textarea
            rows={5}
            value={knowledgeBase}
            onChange={(e) => setKnowledgeBase(e.target.value)}
            placeholder="Example:&#10;- GO STEAM teaches kids ages 7-16 Coding, Robotics & AI.&#10;- Registration link: https://gosteamtechltd.com.ng&#10;- Classes run Saturdays & after-school online and in-person."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        {/* Human Takeover / Handoff */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-800">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Human Handoff Keywords (auto-pauses AI)
            </label>
            <input
              type="text"
              value={handoffKeywordsText}
              onChange={(e) => setHandoffKeywordsText(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Memory Window / Creativity
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={2}
                max={30}
                value={maxHistory}
                onChange={(e) => setMaxHistory(Number(e.target.value))}
                className="w-20 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100"
                title="Max past messages remembered"
              />
              <span className="text-[11px] text-zinc-500">msgs</span>
              <input
                type="number"
                step={0.1}
                min={0}
                max={1}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-20 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 ml-auto"
                title="Temperature (0.0 - 1.0)"
              />
              <span className="text-[11px] text-zinc-500">temp</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Human Handoff Reply Message
          </label>
          <input
            type="text"
            value={handoffMessage}
            onChange={(e) => setHandoffMessage(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save AI Agent Settings"}
        </button>
      </form>

      {/* Right: Test Chat + Live Conversations */}
      <div className="lg:col-span-5 space-y-5">
        {/* Live Test Chat */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 flex flex-col overflow-hidden h-[420px]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/60">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-fuchsia-400" />
              <span className="text-xs font-semibold text-white">
                Test Your AI Agent Live
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChatHistory([])}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition"
              title="Reset test chat"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 p-4 space-y-2.5 overflow-y-auto text-xs">
            {chatHistory.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 px-4">
                <Bot className="h-7 w-7 mb-2 opacity-40" />
                <p className="text-zinc-400 font-medium">
                  Send a test Instagram DM
                </p>
                <p className="text-[11px] mt-1">
                  Try asking about your programs, pricing, or type &ldquo;speak to a human&rdquo; to test auto-handoff.
                </p>
              </div>
            ) : (
              chatHistory.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${
                    m.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 whitespace-pre-wrap leading-relaxed ${
                      m.role === "user"
                        ? "rounded-tr-sm bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white"
                        : m.handoff
                        ? "rounded-tl-sm bg-amber-500/15 border border-amber-500/40 text-amber-200"
                        : "rounded-tl-sm bg-zinc-900 border border-zinc-800 text-zinc-100"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleTestSend}
            className="flex gap-2 p-3 border-t border-zinc-800 bg-zinc-900/40"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Type a test DM..."
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatSending || !chatInput.trim()}
              className="rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 px-3.5 py-2 text-white transition disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>

        {/* Recent AI Conversations + Human Takeover */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Live DM Threads &amp; Human Takeover
          </h4>
          {latestByContact.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">
              No live Instagram DM conversations handled by AI yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {latestByContact.map((msg) => {
                const paused = Boolean(msg.contact?.ai_paused);
                return (
                  <div
                    key={msg.contact_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5 truncate">
                        <User className="h-3 w-3 text-zinc-500" />@
                        {msg.contact?.ig_username ||
                          msg.contact?.ig_user_id ||
                          "user"}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {msg.role === "assistant" ? "AI: " : "DM: "}
                        {msg.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleContactPause(msg.contact_id, !paused)
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold shrink-0 transition ${
                        paused
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                          : "bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
                      }`}
                    >
                      {paused ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" /> Resume AI
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" /> Take Over
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
