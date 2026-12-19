"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  PlugZap,
  AlertTriangle,
  KeyRound,
} from "lucide-react";
import type { ApiHost, SafeInstagramSettings } from "@/types/database";

interface SettingsPanelProps {
  settings: SafeInstagramSettings | null;
  /** True when this form adds another Instagram account. */
  isNew?: boolean;
  onUpdated: (next: SafeInstagramSettings) => void;
}

export function SettingsPanel({ settings, isNew, onUpdated }: SettingsPanelProps) {
  const [label, setLabel] = useState(settings?.label ?? "");
  const [igAccountId, setIgAccountId] = useState(settings?.ig_account_id ?? "");
  const [igUsername, setIgUsername] = useState(settings?.ig_username ?? "");
  const [accessToken, setAccessToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [verifyToken, setVerifyToken] = useState(
    settings?.verify_token ?? "instaflow_verify_token"
  );
  const [apiHost, setApiHost] = useState<ApiHost>(
    settings?.api_host ?? "graph.facebook.com"
  );
  const [apiVersion, setApiVersion] = useState(settings?.api_version ?? "v22.0");

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain.vercel.app";
  const webhookUrl = `${origin}/api/webhooks/instagram`;

  function copyValue(key: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: isNew ? "new" : settings?.id,
          label,
          ig_account_id: igAccountId,
          ig_username: igUsername,
          access_token: accessToken || undefined,
          app_secret: appSecret || undefined,
          verify_token: verifyToken,
          api_host: apiHost,
          api_version: apiVersion,
        }),
      });
      const data = (await res.json()) as {
        settings?: SafeInstagramSettings;
        error?: string;
      };
      if (!res.ok || !data.settings) {
        setStatusMsg({
          type: "error",
          text: data.error || "Failed to save settings",
        });
        return;
      }
      onUpdated(data.settings);
      setAccessToken("");
      setAppSecret("");
      setStatusMsg({
        type: "success",
        text: "Settings saved securely to Supabase.",
      });
    } catch {
      setStatusMsg({ type: "error", text: "Network error saving settings." });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(
        settings?.id
          ? `/api/settings?account=${encodeURIComponent(settings.id)}`
          : "/api/settings",
        { method: "POST" }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: { id: string; username?: string; followers_count?: number };
        settings?: SafeInstagramSettings;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg({
          type: "error",
          text: data.error || "Connection test failed",
        });
        return;
      }
      if (data.settings) {
        onUpdated(data.settings);
        setIgAccountId(data.settings.ig_account_id);
        setIgUsername(data.settings.ig_username);
      }
      setStatusMsg({
        type: "success",
        text: `Connected to @${data.profile?.username || data.profile?.id}${
          typeof data.profile?.followers_count === "number"
            ? ` (${data.profile.followers_count.toLocaleString()} followers)`
            : ""
        }!`,
      });
    } catch {
      setStatusMsg({ type: "error", text: "Connection test failed." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Credentials Form */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-fuchsia-400" />
              {isNew ? "Add another Instagram account" : "Meta & Instagram API Credentials"}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Stored server-side in Supabase (never exposed to the browser).
            </p>
          </div>
          {settings?.is_connected && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected
            </span>
          )}
        </div>

        {statusMsg && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
              statusMsg.type === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/40 bg-red-500/10 text-red-300"
            }`}
          >
            {statusMsg.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div>
          <label htmlFor="account-label" className="block text-xs text-zinc-400 mb-1">
            Account name (shown in the switch at the top)
          </label>
          <input
            id="account-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={isNew ? "e.g. Isaac" : "e.g. GO STEAM"}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Meta API Host
            </label>
            <select
              value={apiHost}
              onChange={(e) => setApiHost(e.target.value as ApiHost)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            >
              <option value="graph.facebook.com">
                graph.facebook.com (Facebook Login)
              </option>
              <option value="graph.instagram.com">
                graph.instagram.com (Instagram Login)
              </option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Graph API Version
            </label>
            <input
              type="text"
              value={apiVersion}
              onChange={(e) => setApiVersion(e.target.value)}
              placeholder="v22.0"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Instagram Business / Creator Account ID
            </label>
            <input
              type="text"
              value={igAccountId}
              onChange={(e) => setIgAccountId(e.target.value)}
              placeholder="17841400000000000"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Instagram Username
            </label>
            <input
              type="text"
              value={igUsername}
              onChange={(e) => setIgUsername(e.target.value)}
              placeholder="your_brand"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Long-Lived Access Token{" "}
            {settings?.has_access_token && (
              <span className="text-emerald-400">
                (Saved: {settings.access_token_preview})
              </span>
            )}
          </label>
          <input
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={
              settings?.has_access_token
                ? "Leave blank to keep existing token"
                : "EAAG..."
            }
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Meta App Secret (for HMAC signature check){" "}
              {settings?.has_app_secret && (
                <span className="text-emerald-400">(Saved)</span>
              )}
            </label>
            <input
              type="password"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              placeholder={
                settings?.has_app_secret
                  ? "Leave blank to keep existing secret"
                  : "Optional in dev, recommended in prod"
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Webhook Verify Token
            </label>
            <input
              type="text"
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-pink-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-fuchsia-500 hover:to-pink-500 transition disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Credentials"}
          </button>
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:bg-zinc-700 transition disabled:opacity-50"
          >
            <PlugZap className="h-4 w-4 text-emerald-400" />
            {testing ? "Testing..." : "Test Live Connection"}
          </button>
        </div>
      </form>

      {/* Right: Webhook Callback Info & Checklist */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            Meta Webhook Configuration
          </h3>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
              Callback URL
            </label>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-sky-300 truncate">
                {webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue("url", webhookUrl)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 hover:text-white transition"
              >
                {copiedField === "url" ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
              Verify Token
            </label>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-fuchsia-300 truncate">
                {verifyToken}
              </code>
              <button
                type="button"
                onClick={() => copyValue("token", verifyToken)}
                className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 hover:text-white transition"
              >
                {copiedField === "token" ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-800 space-y-2 text-xs text-zinc-400">
            <p className="font-semibold text-zinc-200">
              Meta Developer Portal Checklist:
            </p>
            <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
              <li>
                In your Meta App → <strong>Webhooks → Instagram</strong>, paste the Callback URL and Verify Token above.
              </li>
              <li>
                Subscribe to both <code className="text-zinc-200">comments</code> and{" "}
                <code className="text-zinc-200">messages</code> webhook fields.
              </li>
              <li>
                Ensure your token has{" "}
                <code className="text-zinc-200">instagram_manage_comments</code>,{" "}
                <code className="text-zinc-200">instagram_manage_messages</code>, and{" "}
                <code className="text-zinc-200">instagram_basic</code> (or{" "}
                <code className="text-zinc-200">instagram_business_*</code>).
              </li>
              <li>
                In Instagram mobile app: <strong>Settings → Messages and story replies → Message controls → Allow access to messages</strong> = ON.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
