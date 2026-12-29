-- Move-in and move-out condition reports. Run after grants.sql.
create table if not exists public.inspections (
  lease_id uuid not null references public.leases(id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),
  owner_id uuid not null default public.my_owner(),
  items jsonb not null, done_on date not null default current_date,
  sign_token text unique, sign_expires timestamptz, signed_name text, signature text, signed_at timestamptz,
  primary key (lease_id, kind)
);
alter table public.inspections enable row level security;
drop policy if exists staff_inspections on public.inspections;
create policy staff_inspections on public.inspections for all
  using (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager', 'caretaker')))
  with check (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager', 'caretaker'))
    and exists (select 1 from public.leases l where l.id = lease_id and l.owner_id = public.my_owner()));
grant select, insert, update on public.inspections to authenticated;
grant all on public.inspections to service_role;

-- A report the tenant signed cannot be changed
create or replace function public.lock_signed_report() returns trigger language plpgsql as $$
begin
  if old.signed_at is not null then raise exception 'A signed report cannot be changed'; end if;
  return new;
end $$;
drop trigger if exists lock_signed_report on public.inspections;
create trigger lock_signed_report before update on public.inspections for each row execute function public.lock_signed_report();

-- The tenant's private link
create or replace function public.get_inspection(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('kind', kind, 'items', items, 'done_on', done_on, 'signed_name', signed_name, 'signature', signature, 'signed_at', signed_at)
  from inspections where sign_token = p_token and (signed_at is not null or sign_expires > now()) $$;
create or replace function public.sign_inspection(p_token text, p_name text, p_signature text) returns void language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 3 or p_signature not like 'data:image/png;base64,%' or length(p_signature) > 300000 then
    raise exception 'Type your full name and draw your signature';
  end if;
  update inspections set signed_name = trim(p_name), signature = p_signature, signed_at = now()
    where sign_token = p_token and signed_at is null and sign_expires > now();
  if not found then raise exception 'This link has expired or was already used'; end if;
end $$;
grant execute on function public.get_inspection(text), public.sign_inspection(text, text, text) to anon, authenticated;
