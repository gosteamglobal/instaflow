// Add a comment-keyword automation to InstaFlow.
// Usage: node scripts/add-automation.mjs path/to/rule.json
//
// rule.json example:
// {
//   "name": "Robot arm reel → free build guide",
//   "keyword": "ROBOT",
//   "ig_media_id": "",            // optional: limit to one post; empty = any post
//   "message": "Here's the free robot arm build guide 👇",
//   "button_text": "Get the guide",
//   "url": "https://drive.google.com/...",
//   "require_follow": true,
//   "account": "iamisaacoyedeji"  // optional: account username or name; empty = GO STEAM (primary)
// }
//
// Keywords match "contains", case-insensitive, so pick a distinctive word
// (ROBOT, CAMP26). A short common one like "hub" also fires on "github".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "").trim()]; })
);

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/add-automation.mjs rule.json"); process.exit(1); }
const r = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
for (const k of ["name", "keyword", "message", "url"]) {
  if (!r[k]) { console.error(`rule.json is missing "${k}"`); process.exit(1); }
}

const headers = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
  "Content-Type": "application/json",
};
const base = env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/automations";

// Which Instagram account owns the rule (default: the primary = oldest).
const accounts = await (await fetch(
  env.NEXT_PUBLIC_SUPABASE_URL + "/rest/v1/instagram_settings?select=id,label,ig_username&order=created_at.asc",
  { headers }
)).json();
const want = (r.account || "").trim().replace(/^@/, "").toLowerCase();
const owner = want
  ? accounts.find((a) => [a.ig_username, a.label].some((v) => (v || "").toLowerCase() === want))
  : accounts[0];
if (!owner) {
  console.error(`No InstaFlow account "${r.account}". Accounts: ${accounts.map((a) => a.label || a.ig_username).join(", ")}`);
  process.exit(1);
}
const isPrimary = owner.id === accounts[0].id;

// Refuse a keyword that overlaps an active rule on the same account: one comment would fire both.
const kw = r.keyword.trim().toLowerCase();
const scope = isPrimary
  ? `&or=(account_id.eq.${owner.id},account_id.is.null)`
  : `&account_id=eq.${owner.id}`;
const active = await (await fetch(base + "?is_active=eq.true&select=name,keywords" + scope, { headers })).json();
const clash = active.find((a) => (a.keywords || []).some((k) => {
  k = k.toLowerCase(); return k.includes(kw) || kw.includes(k);
}));
if (clash) { console.error(`Keyword "${r.keyword}" overlaps active rule "${clash.name}" (${clash.keywords}).`); process.exit(1); }

const row = {
  account_id: owner.id,
  name: r.name,
  is_active: true,
  post_scope: r.ig_media_id ? "specific" : "any",
  ig_media_id: r.ig_media_id || null,
  trigger_type: "keywords",
  keywords: [r.keyword.trim()],
  match_mode: "contains",
  public_reply_enabled: true,
  require_follow: r.require_follow !== false,
  reward_message: r.message,
  reward_button_text: r.button_text || "Open",
  reward_button_url: r.url,
  dedupe_per_user: true,
};

const res = await fetch(base, { method: "POST", headers: { ...headers, Prefer: "return=representation" }, body: JSON.stringify(row) });
const out = await res.json();
if (!res.ok) { console.error(res.status, JSON.stringify(out)); process.exit(1); }
console.log("Added for", owner.label || owner.ig_username, ":", out[0].id, out[0].name, "keyword:", out[0].keywords, "scope:", out[0].post_scope);
