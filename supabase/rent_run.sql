-- Scheduled rent increases and invoice "sent" ticks. Run after rent_history.sql.
alter table public.leases
  add column if not exists next_rent numeric check (next_rent > 0),
  add column if not exists next_rent_from text check (next_rent_from ~ '^\d{4}-\d{2}$');

create table if not exists public.invoice_sent (
  lease_id uuid not null references public.leases(id) on delete cascade,
  month text not null, owner_id uuid not null default public.my_owner(), sent_at timestamptz not null default now(),
  primary key (lease_id, month)
);
alter table public.invoice_sent enable row level security;
drop policy if exists staff_invoice_sent on public.invoice_sent;
create policy staff_invoice_sent on public.invoice_sent for all
  using (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager', 'accountant')))
  with check (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager', 'accountant'))
    and exists (select 1 from public.leases l where l.id = lease_id and l.owner_id = public.my_owner()));
grant select, insert, update, delete on public.invoice_sent to authenticated;
grant all on public.invoice_sent to service_role;

-- On the month it starts, the new rent becomes the lease rent (the old one is kept in rent_history)
create or replace function public.apply_rent_increases() returns void language sql security definer set search_path = public as $$
  update leases set rent = next_rent, next_rent = null, next_rent_from = null
  where status = 'active' and next_rent is not null and next_rent_from <= to_char(now() at time zone 'Africa/Nairobi', 'YYYY-MM') $$;
revoke execute on function public.apply_rent_increases() from public, anon, authenticated;

-- 00:10 Kenya time every day
create extension if not exists pg_cron;
select cron.schedule('rent-increases', '10 21 * * *', 'select public.apply_rent_increases()');
