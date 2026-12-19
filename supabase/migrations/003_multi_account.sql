-- InstaFlow 003: several Instagram accounts in one InstaFlow (applied 2026-12-18).
-- Additive only: rows with a null account_id belong to the primary (oldest) account.
alter table public.instagram_settings
  add column if not exists label text not null default '';

create unique index if not exists idx_instagram_settings_ig_account
  on public.instagram_settings (ig_account_id) where ig_account_id <> '';

alter table public.automations
  add column if not exists account_id uuid references public.instagram_settings(id) on delete cascade;

alter table public.contacts
  add column if not exists account_id uuid references public.instagram_settings(id) on delete set null;

create index if not exists idx_automations_account on public.automations (account_id);
create index if not exists idx_contacts_account on public.contacts (account_id);

update public.instagram_settings set label = 'GO STEAM'
  where id = (select id from public.instagram_settings order by created_at asc limit 1) and label = '';

update public.automations set account_id = (select id from public.instagram_settings order by created_at asc limit 1)
  where account_id is null;
update public.contacts set account_id = (select id from public.instagram_settings order by created_at asc limit 1)
  where account_id is null;
