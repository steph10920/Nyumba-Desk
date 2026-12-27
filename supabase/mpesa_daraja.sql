-- M-Pesa Paybill setup. Only adds what is missing; safe to run more than once.
alter table public.workspace_secrets add column if not exists mpesa_key text;
alter table public.units add column if not exists pay_code text;
alter table public.workspace_settings add column if not exists paybill_number text;
alter table public.mpesa_payments
  add column if not exists account_ref text,
  add column if not exists msisdn text,
  add column if not exists paid_on date,
  add column if not exists paid_at timestamptz,
  add column if not exists status text default 'unmatched',
  add column if not exists lease_id uuid;
alter table public.payments
  add column if not exists method text,
  add column if not exists reference text;

create unique index if not exists secrets_mpesa_key on public.workspace_secrets (mpesa_key);
create unique index if not exists units_pay_code on public.units (owner_id, lower(pay_code));

-- Gives an admin the secret key for their own workspace, creating it the first time
create or replace function public.ensure_mpesa_key() returns text
language plpgsql security definer set search_path = public as $$
declare o uuid; k text;
begin
  select owner_id into o from profiles where id = auth.uid() and role = 'admin' and active;
  if o is null then raise exception 'Only an admin can set up M-Pesa'; end if;
  insert into workspace_secrets (owner_id) select o
    where not exists (select 1 from workspace_secrets where owner_id = o);
  update workspace_secrets set mpesa_key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
    where owner_id = o and mpesa_key is null;
  select mpesa_key into k from workspace_secrets where owner_id = o;
  return k;
end $$;
revoke execute on function public.ensure_mpesa_key() from public, anon;
grant execute on function public.ensure_mpesa_key() to authenticated;
