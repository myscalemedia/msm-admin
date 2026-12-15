-- My Scale Media admin: the whole database (Supabase Postgres).
-- Safe to run more than once: every statement checks what is already there.
-- Run it in Supabase > SQL Editor, or let the dashboard's setup screen run it for you.

-- ---------------------------------------------------------------- who may sign in
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'admin' check (role in ('owner', 'admin')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.admin_users where user_id = auth.uid()) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------- settings the app keeps for itself
create table if not exists public.app_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- clients (CRM)
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  company text,
  website text,
  instagram text,
  instagram_id text,
  facebook_id text,
  source text not null default 'manual' check (source in ('website', 'gmail', 'instagram', 'facebook', 'manual')),
  status text not null default 'lead' check (status in ('lead', 'active', 'on_hold', 'completed', 'lost')),
  service text,
  budget text,
  notes text,
  last_contact_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists clients_email_key on public.clients (lower(email)) where email is not null;
create unique index if not exists clients_instagram_id_key on public.clients (instagram_id) where instagram_id is not null;
create unique index if not exists clients_facebook_id_key on public.clients (facebook_id) where facebook_id is not null;
create index if not exists clients_created on public.clients (created_at desc);
drop trigger if exists clients_updated on public.clients;
create trigger clients_updated before update on public.clients for each row execute function public.set_updated_at();

create table if not exists public.client_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  body text not null,
  author_email text,
  created_at timestamptz not null default now()
);
create index if not exists client_notes_client on public.client_notes (client_id, created_at desc);

-- ---------------------------------------------------------------- conversations and messages (every channel)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('gmail', 'instagram', 'facebook', 'website')),
  external_id text not null,          -- Gmail thread id, Instagram/Facebook user id, or website reference
  client_id uuid references public.clients(id) on delete set null,
  subject text,
  contact_name text,
  contact_address text,               -- email address, @username or page-scoped id
  last_message_at timestamptz,
  preview text,
  unread_count integer not null default 0,
  archived boolean not null default false,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (channel, external_id)
);
create index if not exists conversations_last on public.conversations (last_message_at desc nulls last);
create index if not exists conversations_client on public.conversations (client_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  channel text not null check (channel in ('gmail', 'instagram', 'facebook', 'website')),
  external_id text,                   -- Gmail message id, Meta message id, website reference
  direction text not null check (direction in ('in', 'out')),
  from_name text,
  from_address text,
  to_address text,
  subject text,
  body_text text,
  body_html text,
  attachments jsonb not null default '[]'::jsonb,
  is_read boolean not null default false,
  sent_at timestamptz not null default now(),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (channel, external_id)
);
create index if not exists messages_conversation on public.messages (conversation_id, sent_at);
create index if not exists messages_sent on public.messages (sent_at desc);
create index if not exists messages_unread on public.messages (channel) where direction = 'in' and not is_read;

-- Keeps each conversation's unread count, last time and preview in step with its messages.
create or replace function public.messages_touch() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(new.conversation_id, old.conversation_id);
begin
  update public.conversations c set
    unread_count = (select count(*) from public.messages m where m.conversation_id = cid and m.direction = 'in' and not m.is_read),
    last_message_at = (select max(m.sent_at) from public.messages m where m.conversation_id = cid),
    preview = (select left(regexp_replace(coalesce(nullif(m.body_text, ''), m.subject, ''), '\s+', ' ', 'g'), 180)
               from public.messages m where m.conversation_id = cid order by m.sent_at desc limit 1)
  where c.id = cid;
  return null;
end $$;
drop trigger if exists messages_touch on public.messages;
create trigger messages_touch after insert or delete or update of is_read, sent_at, body_text on public.messages
  for each row execute function public.messages_touch();

-- ---------------------------------------------------------------- website form submissions
create table if not exists public.website_inquiries (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,           -- MSM-XXXXXX, the number the visitor was given
  form text not null,                 -- quote, book, onboard, meeting, contact
  name text not null,
  email text not null,
  phone text,
  company text,
  website text,
  instagram text,
  service text,
  plan text,
  plan_price text,
  message text,
  details jsonb not null default '{}'::jsonb,
  meeting_at timestamptz,
  meeting_timezone text,
  meeting_platform text,
  status text not null default 'new' check (status in ('new', 'in_progress', 'replied', 'closed', 'spam')),
  client_id uuid references public.clients(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists website_inquiries_received on public.website_inquiries (received_at desc);
create index if not exists website_inquiries_status on public.website_inquiries (status);

-- ---------------------------------------------------------------- meetings
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  inquiry_id uuid references public.website_inquiries(id) on delete set null,
  title text not null,
  starts_at timestamptz,
  duration_min integer not null default 30 check (duration_min between 5 and 600),
  timezone text,                      -- the client's time zone, when known
  platform text not null default 'google_meet' check (platform in ('google_meet', 'zoom', 'whatsapp', 'phone', 'other')),
  join_url text,
  calendar_event_id text,
  zoom_meeting_id text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  attendee_name text,
  attendee_email text,
  notes text,
  confirmation_sent_at timestamptz,
  followup_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meetings_starts on public.meetings (starts_at);
create index if not exists meetings_status on public.meetings (status);
drop trigger if exists meetings_updated on public.meetings;
create trigger meetings_updated before update on public.meetings for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- activity and notifications
-- Every event lands here. "alert" rows also show in the bell until read.
create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  kind text not null,                 -- email, instagram, facebook, inquiry, meeting_request, meeting, client, integration
  title text not null,
  body text,
  link text,
  alert boolean not null default true,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists activity_created on public.activity (created_at desc);
create index if not exists activity_unread on public.activity (created_at desc) where alert and read_at is null;

-- ---------------------------------------------------------------- connected accounts
create table if not exists public.integrations (
  provider text primary key check (provider in ('gmail', 'google_calendar', 'zoom', 'meta')),
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'error')),
  account_label text,
  account_id text,
  scopes text[] not null default '{}',
  settings jsonb not null default '{}'::jsonb,
  connected_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
drop trigger if exists integrations_updated on public.integrations;
create trigger integrations_updated before update on public.integrations for each row execute function public.set_updated_at();

-- Access and refresh tokens, encrypted by the app. No sign-in can read this table: only the server key can.
create table if not exists public.integration_secrets (
  provider text primary key references public.integrations(provider) on delete cascade,
  payload text not null,
  updated_at timestamptz not null default now()
);

-- Browser push subscriptions, one row per browser.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- row level security
-- Signed-in admins (rows in admin_users) can use every business table. Nobody else can, and the anonymous key
-- sees nothing. The server's own key (service role) bypasses these rules for webhooks and syncing.
do $$
declare t text;
begin
  foreach t in array array['app_meta', 'clients', 'client_notes', 'conversations', 'messages', 'website_inquiries', 'meetings', 'activity', 'integrations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

alter table public.admin_users enable row level security;
drop policy if exists admin_users_read on public.admin_users;
create policy admin_users_read on public.admin_users for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.admin_users from anon;
revoke insert, update, delete on public.admin_users from authenticated;

alter table public.integration_secrets enable row level security;
revoke all on public.integration_secrets from anon, authenticated;

alter table public.push_subscriptions enable row level security;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid() and public.is_admin()) with check (user_id = auth.uid() and public.is_admin());
revoke all on public.push_subscriptions from anon;

-- ---------------------------------------------------------------- realtime (live updates in the dashboard)
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['activity', 'conversations', 'messages', 'website_inquiries', 'meetings', 'integrations'] loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null;
      end;
    end loop;
  end if;
end $$;

insert into public.app_meta (key, value) values ('schema_version', '1')
  on conflict (key) do update set value = excluded.value, updated_at = now();
