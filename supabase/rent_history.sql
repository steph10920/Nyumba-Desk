-- Keeps old rent for past months, and lets staff read the rent due day. Safe to run again.
alter table public.leases add column if not exists rent_history jsonb not null default '[]';

-- When rent or garbage fee changes, remember what applied before this month
create or replace function public.keep_rent_history() returns trigger language plpgsql as $$
declare m text := to_char(now() at time zone 'Africa/Nairobi', 'YYYY-MM');
begin
  if (new.rent is distinct from old.rent or new.garbage_fee is distinct from old.garbage_fee)
     and to_char(coalesce(old.start_date::date, now()::date), 'YYYY-MM') < m
     and not exists (select 1 from jsonb_array_elements(old.rent_history) h where h->>'before' = m) then
    new.rent_history := old.rent_history || jsonb_build_object('before', m, 'rent', old.rent, 'garbage_fee', old.garbage_fee);
  end if;
  return new;
end $$;
drop trigger if exists keep_rent_history on public.leases;
create trigger keep_rent_history before update of rent, garbage_fee on public.leases for each row execute function public.keep_rent_history();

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
drop policy if exists staff_read_automation on public.automation_settings;
create policy staff_read_automation on public.automation_settings for select using (owner_id = public.my_owner());
grant select, insert, update, delete on public.automation_settings to authenticated;
grant all on public.automation_settings to service_role;
