-- One active lease per house, and caretakers may add tenants and assign houses. Run after agreements.sql.

-- Refuse a house that is already occupied, whoever tries it
create or replace function public.check_house() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and exists (select 1 from leases where unit_id = new.unit_id and status = 'active' and id is distinct from new.id) then
    raise exception 'This house is already occupied. Choose a vacant house.';
  end if;
  -- A caretaker cannot choose the rent: it is the listed rent of the house
  if tg_op = 'INSERT' and exists (select 1 from profiles where id = auth.uid() and role = 'caretaker') then
    select rent into new.rent from units where id = new.unit_id;
  end if;
  return new;
end $$;
drop trigger if exists check_house on public.leases;
create trigger check_house before insert or update of unit_id, status on public.leases for each row execute function public.check_house();

-- Stops two people assigning the same house at the same moment.
-- If this line fails, a house already has two active leases (see the check query).
create unique index if not exists one_active_lease on public.leases (unit_id) where status = 'active';

create or replace function public.is_caretaker() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from profiles where id = auth.uid() and active and role = 'caretaker') $$;

drop policy if exists caretaker_adds_tenants on public.tenants;
create policy caretaker_adds_tenants on public.tenants for insert
  with check (public.is_caretaker() and owner_id = public.my_owner());

drop policy if exists caretaker_assigns_house on public.leases;
create policy caretaker_assigns_house on public.leases for insert
  with check (public.is_caretaker() and owner_id = public.my_owner() and status = 'active'
    and exists (select 1 from public.units u where u.id = unit_id and u.owner_id = public.my_owner())
    and exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = public.my_owner()));
