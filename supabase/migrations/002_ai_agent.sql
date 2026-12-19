-- InstaFlow Migration 002: AI DM Agent & Human Takeover
create table if not exists public.ai_agent_settings (
  id uuid primary key default gen_random_uuid(),
  is_enabled boolean not null default false,
  provider text not null default 'groq' check (provider in ('groq', 'anthropic')),
  model text not null default 'llama-3.3-70b-versatile',
  system_prompt text not null default 'You are a friendly, concise Instagram DM assistant for GO STEAM. Reply naturally like a real human on Instagram DMs (short 1-3 sentence messages, warm tone, helpful, no robotic walls of text). Answer questions using the Knowledge Base below. If you do not know something or the user wants to book/pay/talk to a person, offer to connect them with the team.',
  knowledge_base text not null default '',
  handoff_keywords text[] not null default array['human', 'real person', 'speak to someone', 'call me', 'agent'],
  handoff_message text not null default 'Got it! I''ve paused the bot and notified our team — a real person will reply to you here shortly 🙌',
  max_history_messages integer not null default 12,
  temperature numeric(3,2) not null default 0.70,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.contacts
  add column if not exists ai_paused boolean not null default false,
  add column if not exists ai_paused_at timestamptz;

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  provider text,
  model text,
  ig_mid text unique,
  is_simulated boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_messages_contact_created
  on public.ai_messages (contact_id, created_at desc);

drop trigger if exists trg_ai_agent_settings_updated_at on public.ai_agent_settings;
create trigger trg_ai_agent_settings_updated_at
  before update on public.ai_agent_settings
  for each row execute function public.instaflow_set_updated_at();

alter table public.ai_agent_settings enable row level security;
alter table public.ai_messages enable row level security;

grant all on table public.ai_agent_settings to service_role;
grant all on table public.ai_messages to service_role;
