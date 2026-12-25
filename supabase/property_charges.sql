alter table public.properties add column if not exists garbage_fee numeric;
alter table public.properties add column if not exists water_rate numeric;
alter table public.leases add column if not exists water_rate numeric;

-- A new lease takes the charges of the property its house is in
create or replace function public.lease_charges() returns trigger language plpgsql as $$
declare p record;
begin
  select pr.garbage_fee, pr.water_rate into p
  from units u join properties pr on pr.id = u.property_id where u.id = new.unit_id;
  if p.garbage_fee is not null then new.garbage_fee := p.garbage_fee; end if;
  if p.water_rate is not null then new.water_rate := p.water_rate; end if;
  return new;
end $$;
drop trigger if exists lease_charges on public.leases;
create trigger lease_charges before insert on public.leases for each row execute function public.lease_charges();

-- A new water rate applies to current tenants. A new garbage fee only applies to new leases,
-- because changing it on an old lease would recalculate past months.
create or replace function public.property_water_rate() returns trigger language plpgsql as $$
begin
  update leases set water_rate = new.water_rate
  where status = 'active' and unit_id in (select id from units where property_id = new.id);
  return new;
end $$;
drop trigger if exists property_water_rate on public.properties;
create trigger property_water_rate after update of water_rate on public.properties
for each row when (old.water_rate is distinct from new.water_rate) execute function public.property_water_rate();

notify pgrst, 'reload schema';
