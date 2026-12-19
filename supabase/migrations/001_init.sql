-- InstaFlow: Instagram Comment-to-DM + Follow-Gate Automation Schema
-- Run this in your Supabase SQL Editor (or via `supabase db push`)

create extension if not exists pgcrypto;

-- 1. Instagram / Meta App Settings
create table if not exists public.instagram_settings (
  id uuid primary key default gen_random_uuid(),
  ig_account_id text not null default '',
  ig_username text not null default '',
  access_token text not null default '',
  api_host text not null default 'graph.facebook.com'
    check (api_host in ('graph.facebook.com', 'graph.instagram.com')),
  api_version text not null default 'v22.0',
  app_secret text not null default '',
  verify_token text not null default 'instaflow_verify_token',
  is_connected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Automations (Comment-to-DM Flows)
create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_active boolean not null default true,

  -- Post targeting
  post_scope text not null default 'specific'
    check (post_scope in ('specific', 'any')),
  ig_media_id text,
  media_caption text,
  media_thumbnail_url text,
  media_permalink text,

  -- Trigger rules
  trigger_type text not null default 'keywords'
    check (trigger_type in ('keywords', 'any_comment')),
  keywords text[] not null default '{}',
  match_mode text not null default 'contains'
    check (match_mode in ('contains', 'exact')),

  -- Public comment reply
  public_reply_enabled boolean not null default true,
  public_reply_templates text[] not null default array[
    'Sent! Check your DMs 📩',
    'Just messaged you! Check your inbox ✨',
    'Done! Sent it straight to your DMs 🚀'
  ],

  -- Follow-Gate configuration
  require_follow boolean not null default true,
  follow_gate_message text not null default 'Hey! Follow our page first so I can send you the link 👇 Once you follow, tap the button below!',
  follow_gate_button_text text not null default 'I''m Following! Send It',
  follow_retry_message text not null default 'Looks like you haven''t followed yet! Tap Follow on our profile first, then hit the button below 👇',

  -- Reward DM (sent once verified or immediately if follow-gate is off)
  reward_message text not null,
  reward_button_text text,
  reward_button_url text,

  -- Safety & deduplication
  dedupe_per_user boolean not null default true,

  -- Counters (updated atomically via RPC)
  stats_triggered integer not null default 0,
  stats_gated integer not null default 0,
  stats_delivered integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_automations_active_media
  on public.automations (post_scope, ig_media_id)
  where is_active = true;

-- 3. Contacts (Instagram Commenters / Leads)
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  ig_user_id text not null unique,
  ig_username text,
  full_name text,
  is_follower boolean,
  last_checked_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_interaction_at timestamptz not null default now()
);

create index if not exists idx_contacts_last_interaction
  on public.contacts (last_interaction_at desc);

-- 4. Executions (Per-comment automation run + Follow-Gate state)
create table if not exists public.executions (
  id uuid primary key default gen_random_uuid(),
  automation_id uuid not null references public.automations(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  ig_comment_id text not null unique,
  ig_media_id text not null,
  comment_text text not null,
  status text not null default 'pending'
    check (status in ('pending', 'awaiting_follow', 'delivered', 'failed', 'skipped')),
  follow_check_attempts integer not null default 0,
  public_reply_sent boolean not null default false,
  gate_dm_sent_at timestamptz,
  delivered_at timestamptz,
  error_message text,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_executions_automation_contact
  on public.executions (automation_id, contact_id);

create index if not exists idx_executions_contact_status
  on public.executions (contact_id, status)
  where status = 'awaiting_follow';

create index if not exists idx_executions_created_at
  on public.executions (created_at desc);

-- 5. Webhook & API Audit Logs
create table if not exists public.webhook_logs (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('inbound', 'outbound')),
  event_type text not null,
  execution_id uuid references public.executions(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  http_status integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_webhook_logs_created_at
  on public.webhook_logs (created_at desc);

create index if not exists idx_webhook_logs_execution_id
  on public.webhook_logs (execution_id)
  where execution_id is not null;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_instagram_settings_updated_at on public.instagram_settings;
create trigger trg_instagram_settings_updated_at
  before update on public.instagram_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_automations_updated_at on public.automations;
create trigger trg_automations_updated_at
  before update on public.automations
  for each row execute function public.set_updated_at();

drop trigger if exists trg_executions_updated_at on public.executions;
create trigger trg_executions_updated_at
  before update on public.executions
  for each row execute function public.set_updated_at();

-- Atomic stat increment RPC
create or replace function public.increment_automation_stat(
  p_automation_id uuid,
  p_field text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_field = 'triggered' then
    update public.automations set stats_triggered = stats_triggered + 1 where id = p_automation_id;
  elsif p_field = 'gated' then
    update public.automations set stats_gated = stats_gated + 1 where id = p_automation_id;
  elsif p_field = 'delivered' then
    update public.automations set stats_delivered = stats_delivered + 1 where id = p_automation_id;
  end if;
end;
$$;

-- Enable Row Level Security on all tables
-- All Next.js server routes use the Supabase service_role key (which bypasses RLS),
-- keeping tokens and user data completely inaccessible from public anon clients.
alter table public.instagram_settings enable row level security;
alter table public.automations enable row level security;
alter table public.contacts enable row level security;
alter table public.executions enable row level security;
alter table public.webhook_logs enable row level security;

grant usage on schema public to service_role;
grant all on table public.instagram_settings to service_role;
grant all on table public.automations to service_role;
grant all on table public.contacts to service_role;
grant all on table public.executions to service_role;
grant all on table public.webhook_logs to service_role;
grant execute on function public.increment_automation_stat(uuid, text) to service_role;
