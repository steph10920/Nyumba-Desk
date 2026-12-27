-- Move-out settlements, expenses and the activity log. Run after agreements.sql.

create or replace function public.has_role(variadic roles text[]) returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from profiles where id = auth.uid() and active and role = any(roles)) $$;

create table public.expenses (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null default public.my_owner(),
  property_id uuid not null references public.properties(id), spent_on date not null,
  description text not null, amount numeric not null check (amount > 0), created_at timestamptz not null default now()
);
create table public.settlements (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null default public.my_owner(),
  lease_id uuid not null unique, moved_out date not null, deposit numeric not null, unpaid numeric not null,
  damages numeric not null default 0 check (damages >= 0), refund numeric not null, note text, created_at timestamptz not null default now()
);
alter table public.expenses enable row level security;
alter table public.settlements enable row level security;
create policy money_staff on public.expenses for all
  using (owner_id = public.my_owner() and public.has_role('admin','manager','accountant'))
  with check (owner_id = public.my_owner() and public.has_role('admin','manager','accountant'));
create policy lease_staff on public.settlements for all
  using (owner_id = public.my_owner() and public.has_role('admin','manager'))
  with check (owner_id = public.my_owner() and public.has_role('admin','manager'));

-- One transaction: save the settlement, pay unpaid bills from the deposit, end the lease
create or replace function public.move_out(p_lease uuid, p_date date, p_deposit numeric, p_unpaid numeric, p_damages numeric, p_note text, p_parts jsonb)
returns void language plpgsql as $$
begin
  insert into settlements (lease_id, moved_out, deposit, unpaid, damages, refund, note)
  values (p_lease, p_date, p_deposit, p_unpaid, p_damages, p_deposit - p_unpaid - p_damages, p_note);
  if p_damages > 0 then
    insert into charges (owner_id, lease_id, type, period, amount, note)
    values (my_owner(), p_lease, 'other', to_char(p_date, 'YYYY-MM'), p_damages, 'Damages at move-out');
  end if;
  insert into payments (owner_id, lease_id, type, amount, paid_on, reference)
  select my_owner(), p_lease, x->>'type', (x->>'amount')::numeric, p_date, 'Deposit deduction' from jsonb_array_elements(p_parts) x;
  update leases set status = 'ended', end_date = p_date where id = p_lease;
  if not found then raise exception 'You cannot end this lease'; end if;
end $$;

-- Activity log, written by the database so the app cannot skip it
create table public.activity_log (
  id bigint generated always as identity primary key, owner_id uuid, user_id uuid, action text not null,
  table_name text not null, old_row jsonb, new_row jsonb, at timestamptz not null default now()
);
alter table public.activity_log enable row level security;
create policy admin_reads on public.activity_log for select using (owner_id = public.my_owner() and public.has_role('admin'));
create or replace function public.log_change() returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end; n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into activity_log (owner_id, user_id, action, table_name, old_row, new_row)
  values ((coalesce(n, o)->>'owner_id')::uuid, auth.uid(), tg_op, tg_table_name, o, n);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['payments','charges','leases','tenants','write_offs','expenses','settlements'] loop
    execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function public.log_change()', t);
  end loop;
end $$;
