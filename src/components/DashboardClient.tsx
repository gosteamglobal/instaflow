"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Zap,
  Plus,
  Activity,
  FlaskConical,
  Settings,
  Terminal,
  Lock,
  Unlock,
  CheckCircle2,
  Clock,
  AlertCircle,
  Users,
  Trash2,
  Pencil,
  RefreshCw,
  Camera,
  ExternalLink,
  Database,
  Bot,
} from "lucide-react";
import type {
  Automation,
  Contact,
  Execution,
  SafeInstagramSettings,
  WebhookLog,
} from "@/types/database";
import { AutomationModal } from "@/components/AutomationModal";
import { SimulatorPanel } from "@/components/SimulatorPanel";
import { SettingsPanel } from "@/components/SettingsPanel";
import { AiAgentPanel } from "@/components/AiAgentPanel";

type TabId = "automations" | "ai_agent" | "activity" | "simulator" | "logs" | "settings";

interface HealthStatus {
  supabaseConfigured: boolean;
  schemaReady: boolean;
  message: string;
}

interface ExecutionSummary {
  totalTriggered: number;
  awaitingFollow: number;
  delivered: number;
  failed: number;
  conversionRate: number;
}

export function DashboardClient() {
  const [activeTab, setActiveTab] = useState<TabId>("automations");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [settings, setSettings] = useState<SafeInstagramSettings | null>(null);
  // Which Instagram account the dashboard shows. "" = the primary (GO STEAM);
  // "new" = adding another account in the Settings tab.
  const [accounts, setAccounts] = useState<SafeInstagramSettings[]>([]);
  const [accountId, setAccountId] = useState<string>("");
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [summary, setSummary] = useState<ExecutionSummary>({
    totalTriggered: 0,
    awaitingFollow: 0,
    delivered: 0,
    failed: 0,
    conversionRate: 0,
  });
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [logs, setLogs] = useState<WebhookLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [activitySubTab, setActivitySubTab] = useState<"executions" | "contacts">(
    "executions"
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<Automation | null>(
    null
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      // Settings first: it says which account is shown (default: the primary),
      // so rules, runs and contacts are only ever that account's.
      const picked = accountId && accountId !== "new" ? accountId : "";
      const sRes = await fetch(
        `/api/settings${picked ? `?account=${encodeURIComponent(picked)}` : ""}`
      );
      const sJson = sRes.ok
        ? ((await sRes.clone().json()) as { settings?: SafeInstagramSettings })
        : {};
      const shownId = sJson.settings?.id;
      const q =
        shownId && shownId !== "env-default"
          ? `?account=${encodeURIComponent(shownId)}`
          : "";
      const [hRes, aRes, eRes, cRes, lRes, aiRes] = await Promise.all([
        fetch("/api/health"),
        fetch(`/api/automations${q}`),
        fetch(`/api/executions${q}`),
        fetch(`/api/contacts${q}`),
        fetch("/api/logs"),
        fetch(`/api/ai-agent${q}`),
      ]);

      const hData = (await hRes.json()) as HealthStatus;
      setHealth(hData);

      if (sRes.ok) {
        const sData = (await sRes.json()) as {
          settings: SafeInstagramSettings;
          accounts?: SafeInstagramSettings[];
        };
        setSettings(sData.settings);
        if (sData.accounts) setAccounts(sData.accounts);
      }
      if (aRes.ok) {
        const aData = (await aRes.json()) as { automations: Automation[] };
        setAutomations(aData.automations ?? []);
      }
      if (eRes.ok) {
        const eData = (await eRes.json()) as {
          executions: Execution[];
          summary: ExecutionSummary;
        };
        setExecutions(eData.executions ?? []);
        if (eData.summary) setSummary(eData.summary);
      }
      if (cRes.ok) {
        const cData = (await cRes.json()) as { contacts: Contact[] };
        setContacts(cData.contacts ?? []);
      }
      if (lRes.ok) {
        const lData = (await lRes.json()) as { logs: WebhookLog[] };
        setLogs(lData.logs ?? []);
      }
      if (aiRes.ok) {
        const aiData = (await aiRes.json()) as {
          settings?: { is_enabled?: boolean };
        };
        setAiEnabled(Boolean(aiData.settings?.is_enabled));
      }
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  async function handleToggleActive(auto: Automation) {
    const next = !auto.is_active;
    setAutomations((prev) =>
      prev.map((a) => (a.id === auto.id ? { ...a, is_active: next } : a))
    );
    await fetch(`/api/automations/${auto.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: next }),
    });
  }

  async function handleDelete(auto: Automation) {
    if (!confirm(`Delete automation "${auto.name}"?`)) return;
    await fetch(`/api/automations/${auto.id}`, { method: "DELETE" });
    setAutomations((prev) => prev.filter((a) => a.id !== auto.id));
  }

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: "automations",
      label: "Automations",
      icon: <Zap className="h-4 w-4" />,
      badge: automations.filter((a) => a.is_active).length || undefined,
    },
    {
      id: "ai_agent",
      label: "AI DM Agent",
      icon: <Bot className="h-4 w-4" />,
    },
    {
      id: "activity",
      label: "Activity & Leads",
      icon: <Activity className="h-4 w-4" />,
      badge: executions.length || undefined,
    },
    {
      id: "simulator",
      label: "Flow Simulator",
      icon: <FlaskConical className="h-4 w-4" />,
    },
    {
      id: "logs",
      label: "Webhook Logs",
      icon: <Terminal className="h-4 w-4" />,
    },
    {
      id: "settings",
      label: "Meta Settings",
      icon: <Settings className="h-4 w-4" />,
    },
  ];

  const totalAutoTriggered = automations.reduce(
    (sum, a) => sum + (a.stats_triggered || 0),
    0
  );
  const totalAutoGated = automations.reduce(
    (sum, a) => sum + (a.stats_gated || 0),
    0
  );
  const totalAutoDelivered = automations.reduce(
    (sum, a) => sum + (a.stats_delivered || 0),
    0
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-zinc-950 text-zinc-100">
      {/* Sidebar */}
      <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-zinc-800/80 bg-zinc-950 flex flex-col">
        <div className="p-5 flex items-center gap-3 border-b border-zinc-800/80">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-pink-500 to-amber-500 text-white shadow-lg shadow-fuchsia-500/20">
            <Camera className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-white">
              InstaFlow
            </h1>
            <p className="text-[11px] text-zinc-500">Comment-to-DM Engine</p>
          </div>
        </div>

        <nav className="p-3 space-y-1 flex-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-zinc-900 text-white border border-zinc-800"
                    : "text-zinc-400 hover:bg-zinc-900/50 hover:text-zinc-200 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={active ? "text-fuchsia-400" : ""}>
                    {item.icon}
                  </span>
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {item.badge}
                  </span>
                )}
                {item.id === "ai_agent" && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      aiEnabled
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-zinc-800 text-zinc-500"
                    }`}
                  >
                    {aiEnabled ? "ON" : "OFF"}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Connected Account Status */}
        <div className="p-4 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 text-left hover:border-zinc-700 transition"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-medium text-zinc-400">
                Instagram Account
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  settings?.is_connected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
            </div>
            <p className="text-xs font-semibold text-zinc-100 truncate">
              {settings?.ig_username
                ? `@${settings.ig_username}`
                : "Not connected yet"}
            </p>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur sticky top-0 z-20">
          <div>
            <h2 className="text-lg font-semibold text-white capitalize">
              {activeTab === "automations" && "Comment-to-DM Automations"}
              {activeTab === "ai_agent" && "AI Instagram DM Agent"}
              {activeTab === "activity" && "Activity & Follow-Gate Leads"}
              {activeTab === "simulator" && "Interactive Flow Simulator"}
              {activeTab === "logs" && "Webhook & Graph API Logs"}
              {activeTab === "settings" && "Meta & Instagram Connection"}
            </h2>
            <p className="text-xs text-zinc-400">
              {activeTab === "automations" &&
                "Trigger instant DMs on Instagram comments with automatic Follow-Gate verification"}
              {activeTab === "ai_agent" &&
                "24/7 AI assistant powered by Groq or Claude that chats with your Instagram DMs"}
              {activeTab === "activity" &&
                "Track every commenter, follow-gate check, and reward delivery in real time"}
              {activeTab === "simulator" &&
                "Simulate comments and follow-button clicks against your real rules"}
              {activeTab === "logs" &&
                "Inspect raw inbound Meta webhooks and outbound Graph API calls"}
              {activeTab === "settings" &&
                "Connect your Meta Developer App and copy your live webhook URL"}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <label className="sr-only" htmlFor="account-switch">
              Instagram account
            </label>
            <select
              id="account-switch"
              value={accountId || accounts[0]?.id || ""}
              onChange={(e) => {
                const next = e.target.value;
                setAccountId(next);
                if (next === "new") setActiveTab("settings");
              }}
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 focus:outline-none focus:ring-2 focus:ring-fuchsia-500"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {(a.label || a.ig_username || "Account") +
                    (a.ig_username ? ` (@${a.ig_username})` : "")}
                </option>
              ))}
              <option value="new">+ Add Instagram account</option>
            </select>
            <button
              type="button"
              onClick={refreshAll}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingAutomation(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-4 py-2 text-xs font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition shadow-lg shadow-fuchsia-600/20"
            >
              <Plus className="h-4 w-4" />
              New Automation
            </button>
          </div>
        </header>

        <div className="p-6 space-y-6 flex-1">
          {/* Setup Banner if Supabase not configured / schema missing */}
          {health && (!health.supabaseConfigured || !health.schemaReady) && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
              <Database className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-200">
                  Supabase Setup Required
                </p>
                <p className="text-xs text-amber-300/90 mt-0.5">
                  {health.message}
                </p>
              </div>
            </div>
          )}

          {/* TAB 1: AUTOMATIONS */}
          {activeTab === "automations" && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Active Flows</p>
                  <p className="text-2xl font-bold text-white mt-1">
                    {automations.filter((a) => a.is_active).length}
                    <span className="text-xs font-normal text-zinc-500 ml-1">
                      / {automations.length}
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Comments Triggered</p>
                  <p className="text-2xl font-bold text-white mt-1">
                    {totalAutoTriggered.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Follow-Gated</p>
                  <p className="text-2xl font-bold text-amber-300 mt-1">
                    {totalAutoGated.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Rewards Delivered</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1">
                    {totalAutoDelivered.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Automations Grid */}
              {automations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/20 p-12 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-fuchsia-500/15 text-fuchsia-400 mb-3">
                    <Zap className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-semibold text-zinc-100">
                    Create your first Comment-to-DM Flow
                  </h3>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto mt-1">
                    Set trigger keywords on any post or reel, turn on the Follow-Gate so commenters must follow first, and deliver your link automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAutomation(null);
                      setModalOpen(true);
                    }}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition"
                  >
                    <Plus className="h-4 w-4" /> Create Automation
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {automations.map((auto) => (
                    <div
                      key={auto.id}
                      className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 flex flex-col justify-between gap-4 hover:border-zinc-700 transition"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {auto.media_thumbnail_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={auto.media_thumbnail_url}
                                alt={auto.name}
                                className="h-12 w-12 rounded-xl object-cover border border-zinc-800 shrink-0"
                              />
                            ) : (
                              <div className="h-12 w-12 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center justify-center shrink-0">
                                <Camera className="h-5 w-5 text-fuchsia-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-white truncate">
                                {auto.name}
                              </h3>
                              <p className="text-xs text-zinc-400 truncate">
                                {auto.post_scope === "any"
                                  ? "Applies to ANY Post or Reel"
                                  : `Post ID: ${auto.ig_media_id}`}
                              </p>
                            </div>
                          </div>

                          {/* Active Toggle */}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(auto)}
                            className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition shrink-0 ${
                              auto.is_active
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                : "bg-zinc-800 border-zinc-700 text-zinc-400"
                            }`}
                          >
                            {auto.is_active ? "Active" : "Paused"}
                          </button>
                        </div>

                        {/* Badges: Trigger & Follow-Gate */}
                        <div className="flex flex-wrap items-center gap-2">
                          {auto.require_follow ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/30 px-2.5 py-1 text-[11px] font-medium text-fuchsia-300">
                              <Lock className="h-3 w-3" /> Follow-Gate ON
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 border border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                              <Unlock className="h-3 w-3" /> Instant DM (No Gate)
                            </span>
                          )}

                          {auto.trigger_type === "any_comment" ? (
                            <span className="rounded-lg bg-sky-500/15 border border-sky-500/30 px-2.5 py-1 text-[11px] font-medium text-sky-300">
                              Trigger: Any Comment
                            </span>
                          ) : (
                            auto.keywords.map((kw) => (
                              <span
                                key={kw}
                                className="rounded-lg bg-zinc-800/90 border border-zinc-700 px-2 py-1 text-[11px] font-mono text-zinc-200"
                              >
                                {kw}
                              </span>
                            ))
                          )}
                        </div>

                        {/* Reward snippet */}
                        <p className="text-xs text-zinc-400 line-clamp-2 bg-zinc-950/70 rounded-xl p-3 border border-zinc-800/70">
                          {auto.reward_message}
                        </p>
                      </div>

                      {/* Stats & Actions */}
                      <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80">
                        <div className="flex items-center gap-4 text-xs">
                          <div>
                            <span className="text-zinc-500">Triggered: </span>
                            <span className="font-semibold text-zinc-200">
                              {auto.stats_triggered}
                            </span>
                          </div>
                          <div>
                            <span className="text-zinc-500">Gated: </span>
                            <span className="font-semibold text-amber-300">
                              {auto.stats_gated}
                            </span>
                          </div>
                          <div>
                            <span className="text-zinc-500">Delivered: </span>
                            <span className="font-semibold text-emerald-400">
                              {auto.stats_delivered}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {auto.media_permalink && (
                            <a
                              href={auto.media_permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition"
                              title="View on Instagram"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAutomation(auto);
                              setModalOpen(true);
                            }}
                            className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition"
                            title="Edit flow"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(auto)}
                            className="rounded-lg p-2 text-zinc-400 hover:bg-red-500/15 hover:text-red-400 transition"
                            title="Delete flow"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 1.5: AI DM AGENT */}
          {activeTab === "ai_agent" && (
            <AiAgentPanel
              key={settings?.id || "primary"}
              igUsername={settings?.ig_username}
              accountId={settings?.id}
              onStatusChange={(enabled) => setAiEnabled(enabled)}
            />
          )}

          {/* TAB 2: ACTIVITY & LEADS */}
          {activeTab === "activity" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Recent Runs</p>
                  <p className="text-2xl font-bold text-white mt-1">
                    {summary.totalTriggered}
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Awaiting Follow</p>
                  <p className="text-2xl font-bold text-amber-300 mt-1">
                    {summary.awaitingFollow}
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Delivered</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1">
                    {summary.delivered}
                  </p>
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
                  <p className="text-xs text-zinc-400">Delivery Rate</p>
                  <p className="text-2xl font-bold text-fuchsia-400 mt-1">
                    {summary.conversionRate}%
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActivitySubTab("executions")}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    activitySubTab === "executions"
                      ? "bg-zinc-800 text-white"
                      : "text-zinc-400 hover:bg-zinc-900"
                  }`}
                >
                  Executions ({executions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActivitySubTab("contacts")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    activitySubTab === "contacts"
                      ? "bg-zinc-800 text-white"
                      : "text-zinc-400 hover:bg-zinc-900"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  Contacts / Leads ({contacts.length})
                </button>
              </div>

              {activitySubTab === "executions" ? (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-400 bg-zinc-900/70">
                      <tr>
                        <th className="px-4 py-3 font-medium">User</th>
                        <th className="px-4 py-3 font-medium">Comment</th>
                        <th className="px-4 py-3 font-medium">Flow</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Checks</th>
                        <th className="px-4 py-3 font-medium">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {executions.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-10 text-center text-zinc-500"
                          >
                            No comment executions yet. Try the Flow Simulator or comment on a live post!
                          </td>
                        </tr>
                      ) : (
                        executions.map((ex) => (
                          <tr key={ex.id} className="hover:bg-zinc-900/60">
                            <td className="px-4 py-3 font-medium text-zinc-100 whitespace-nowrap">
                              @{ex.contact?.ig_username || ex.contact?.ig_user_id || "unknown"}
                              {ex.is_simulated && (
                                <span className="ml-1.5 rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-300">
                                  SIM
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-zinc-300 max-w-[220px] truncate">
                              {ex.comment_text}
                            </td>
                            <td className="px-4 py-3 text-zinc-300 whitespace-nowrap">
                              {ex.automation?.name || "—"}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {ex.status === "delivered" && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] text-emerald-300">
                                  <CheckCircle2 className="h-3 w-3" /> Delivered
                                </span>
                              )}
                              {ex.status === "awaiting_follow" && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] text-amber-300">
                                  <Clock className="h-3 w-3" /> Awaiting Follow
                                </span>
                              )}
                              {ex.status === "failed" && (
                                <span
                                  title={ex.error_message || ""}
                                  className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-[11px] text-red-300"
                                >
                                  <AlertCircle className="h-3 w-3" /> Failed
                                </span>
                              )}
                              {ex.status !== "delivered" &&
                                ex.status !== "awaiting_follow" &&
                                ex.status !== "failed" && (
                                  <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-zinc-400">
                                    {ex.status}
                                  </span>
                                )}
                            </td>
                            <td className="px-4 py-3 text-zinc-400">
                              {ex.follow_check_attempts}
                            </td>
                            <td className="px-4 py-3 text-zinc-500 whitespace-nowrap">
                              {new Date(ex.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-400 bg-zinc-900/70">
                      <tr>
                        <th className="px-4 py-3 font-medium">Username</th>
                        <th className="px-4 py-3 font-medium">IGSID</th>
                        <th className="px-4 py-3 font-medium">Follower Status</th>
                        <th className="px-4 py-3 font-medium">Last Interaction</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {contacts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-10 text-center text-zinc-500"
                          >
                            No contacts captured yet.
                          </td>
                        </tr>
                      ) : (
                        contacts.map((c) => (
                          <tr key={c.id} className="hover:bg-zinc-900/60">
                            <td className="px-4 py-3 font-medium text-zinc-100">
                              @{c.ig_username || "unknown"}
                            </td>
                            <td className="px-4 py-3 font-mono text-zinc-400">
                              {c.ig_user_id}
                            </td>
                            <td className="px-4 py-3">
                              {c.is_follower === true ? (
                                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] text-emerald-300">
                                  Follower
                                </span>
                              ) : c.is_follower === false ? (
                                <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] text-amber-300">
                                  Not Following
                                </span>
                              ) : (
                                <span className="text-zinc-500">Unknown</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-zinc-500">
                              {new Date(c.last_interaction_at).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SIMULATOR */}
          {activeTab === "simulator" && (
            <SimulatorPanel
              automations={automations}
              igUsername={settings?.ig_username}
              accountId={settings?.id}
              onActivityCreated={refreshAll}
            />
          )}

          {/* TAB 4: WEBHOOK LOGS */}
          {activeTab === "logs" && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
              <div className="divide-y divide-zinc-800/80">
                {logs.length === 0 ? (
                  <p className="p-10 text-center text-xs text-zinc-500">
                    No webhook or outbound API logs recorded yet.
                  </p>
                ) : (
                  logs.map((log) => (
                    <details key={log.id} className="group">
                      <summary className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-zinc-900/70 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] uppercase font-semibold ${
                              log.direction === "inbound"
                                ? "bg-sky-500/15 text-sky-300"
                                : "bg-fuchsia-500/15 text-fuchsia-300"
                            }`}
                          >
                            {log.direction}
                          </span>
                          <span className="font-mono font-medium text-zinc-200">
                            {log.event_type}
                          </span>
                          {log.http_status !== null && (
                            <span
                              className={`font-mono text-[11px] ${
                                log.http_status >= 200 && log.http_status < 300
                                  ? "text-emerald-400"
                                  : "text-red-400"
                              }`}
                            >
                              HTTP {log.http_status}
                            </span>
                          )}
                        </div>
                        <span className="text-zinc-500">
                          {new Date(log.created_at).toLocaleString()}
                        </span>
                      </summary>
                      <pre className="px-4 pb-4 pt-1 text-[11px] font-mono text-zinc-300 overflow-x-auto bg-zinc-950/70">
                        {JSON.stringify(log.payload, null, 2)}
                      </pre>
                    </details>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {activeTab === "settings" && (
            <SettingsPanel
              key={accountId === "new" ? "new" : settings?.id || "primary"}
              settings={accountId === "new" ? null : settings}
              isNew={accountId === "new"}
              onUpdated={(next) => {
                setSettings(next);
                if (accountId === "new") setAccountId(next.id);
                else refreshAll();
              }}
            />
          )}
        </div>
      </main>

      {/* Automation Builder Modal */}
      {modalOpen && (
        <AutomationModal
          initial={editingAutomation}
          igUsername={settings?.ig_username}
          accountId={settings?.id}
          onClose={() => setModalOpen(false)}
          onSaved={refreshAll}
        />
      )}
    </div>
  );
}
