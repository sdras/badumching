-- Push notifications. Run once in the Supabase SQL editor, after schema.sql.
create table if not exists public.push_devices (
  endpoint     text primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  label        text not null,
  timezone     text not null,
  created_at   timestamptz not null default now(),
  last_sent_at timestamptz
);
alter table public.push_devices enable row level security;
create policy "push_devices: own rows" on public.push_devices
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- What has been sent, so nothing goes twice. `counted` rows add up to the daily cap.
create table if not exists public.push_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  key     text not null,
  counted boolean not null default false,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
-- Snoozed reminders waiting for their time.
create table if not exists public.push_queue (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  due_at  timestamptz not null,
  title   text not null,
  body    text not null,
  goal_id text
);
-- No policies on these two: only the server's secret key touches them.
alter table public.push_sent enable row level security;
alter table public.push_queue enable row level security;
