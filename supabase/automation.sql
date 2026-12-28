-- Rent reminders and late fees. Run after agreements.sql (it uses my_owner()).
create table if not exists public.automation_settings (
  owner_id uuid primary key,
  reminders boolean not null default false,
  due_day int not null default 5 check (due_day between 1 and 28),
  days_before int not null default 3 check (days_before between 0 and 20),
  days_after int not null default 3 check (days_after between 1 and 20),
  late_fees boolean not null default false,
  grace_days int not null default 5 check (grace_days between 0 and 20),
  fee numeric not null default 0 check (fee >= 0),
  fee_is_percent boolean not null default false
);
alter table public.automation_settings enable row level security;
drop policy if exists admin_automation on public.automation_settings;
create policy admin_automation on public.automation_settings for all
  using (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- What has been done already, so nothing repeats and a deleted (waived) fee stays deleted
create table public.job_log (
  lease_id uuid not null, period text not null, kind text not null,
  done_at timestamptz not null default now(),
  primary key (lease_id, period, kind)
);
alter table public.job_log enable row level security;

-- Run daily at 09:00 Kenya time. Replace YOUR_PROJECT and YOUR_CRON_SECRET first.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('daily-jobs', '0 6 * * *', $$
  select net.http_post(
    url := 'https://YOUR_PROJECT.supabase.co/functions/v1/daily-jobs',
    headers := '{"x-cron-secret":"YOUR_CRON_SECRET"}'::jsonb
  );
$$);
