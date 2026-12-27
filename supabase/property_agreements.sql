-- One main agreement per property. Run after grants.sql.
create table if not exists public.property_agreements (
  property_id uuid primary key references public.properties(id) on delete cascade,
  owner_id uuid not null default public.my_owner(),
  text text not null check (length(text) between 20 and 100000),
  updated_at timestamptz not null default now()
);
alter table public.property_agreements enable row level security;
drop policy if exists read_property_agreement on public.property_agreements;
create policy read_property_agreement on public.property_agreements for select using (owner_id = public.my_owner());
drop policy if exists write_property_agreement on public.property_agreements;
create policy write_property_agreement on public.property_agreements for all
  using (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager')))
  with check (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager'))
    and exists (select 1 from public.properties p where p.id = property_id and p.owner_id = public.my_owner()));
grant select, insert, update, delete on public.property_agreements to authenticated;
grant all on public.property_agreements to service_role;
