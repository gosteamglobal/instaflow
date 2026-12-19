# InstaFlow: Instagram comment-to-DM automation

A self-hosted alternative to paid DM tools like ManyChat. When someone comments a keyword
on an Instagram post or reel, InstaFlow replies publicly, checks whether they follow the
account, and sends the right private message, with a follow-gate before the reward.

Built by [Isaac Oyedeji](https://iamisaacoyedeji.com/portfolio). It runs in production on
GO STEAM's Instagram, replacing a monthly subscription with a $0 self-hosted system.

**What it shows**

- Verified Meta webhooks (`X-Hub-Signature-256` HMAC check) for comments and message postbacks
- A small rules engine: keyword or any-comment triggers, per-post or global, randomised public replies
- Follow-gate flow with re-verification on button tap, using `is_user_follow_business`
- Multiple Instagram accounts from one dashboard, an optional AI reply agent with a human on/off switch per contact
- Full audit trail: executions, contacts and raw webhook logs in Postgres (Supabase)
- A built-in simulator to test a flow end to end without touching Instagram

Next.js (App Router) · TypeScript · Supabase Postgres · Meta Graph API · Vercel

---

## Setup notes

A self-hosted ManyChat-style Instagram automation platform built with **Next.js (App Router)**, **Supabase (Postgres)**, and the official **Meta Instagram Graph API**.

## How the Follow-Gate Works

1. **Comment Trigger**: A viewer comments your trigger keyword (e.g., `LINK`, `STEAM`, or any comment) on a specific Post/Reel or any Post/Reel.
2. **Webhook Intake**: Meta sends a `comments` webhook to `/api/webhooks/instagram` (verified via `X-Hub-Signature-256` HMAC-SHA256).
3. **Optional Public Reply**: Posts a randomized public reply under their comment (e.g. `"Sent! Check your DMs 📩"`).
4. **Follow-Gate Check**: Queries Meta's `is_user_follow_business` field for the commenter's IGSID:
   - **Already following** → Sends your **Reward DM** (with optional CTA link button) immediately as a Private Reply.
   - **Not following yet** → Sends a **Follow-Gate DM** asking them to follow first, with an interactive `"I'm Following!"` button (`VERIFY_FOLLOW:<execution_id>`).
5. **Re-Verification & Delivery**: When they tap `"I'm Following!"`, Meta fires a `messaging` postback webhook. InstaFlow re-checks `is_user_follow_business`:
   - If `true` → Unlocks and delivers the **Reward DM** immediately!
   - If still `false` → Sends your customizable retry reminder with the verify button again.

---

## Quick Setup (5 Minutes)

### 1. Create Supabase Tables
Open your Supabase project's **SQL Editor** and run the full script in:
`supabase/migrations/001_init.sql`

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Supabase keys:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```
*(You can enter your Meta/Instagram Account ID, Access Token, App Secret, and Verify Token either in `.env.local` or directly in the **Meta Settings** tab of the dashboard.)*

### 3. Run Locally or Deploy to Vercel
```bash
npm run dev
```
Deploy to Vercel (`vercel` or connect GitHub repo) to get a public HTTPS URL for Meta Webhooks.

### 4. Connect Meta Developer Portal Webhooks
1. Go to **Meta App Dashboard → Webhooks → Instagram**.
2. Set **Callback URL** to: `https://your-domain.vercel.app/api/webhooks/instagram`
3. Set **Verify Token** to match your dashboard setting (default: `instaflow_verify_token`).
4. Subscribe to both **`comments`** and **`messages`** fields.
5. In the Instagram mobile app, turn ON: **Settings → Messages and story replies → Message controls → Allow access to messages**.
