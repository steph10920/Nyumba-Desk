create table public.agreement_templates (
  owner_id uuid primary key,
  landlord_name text not null, id_no text not null, phone text not null,
  location text not null, body text not null
);
create table public.agreements (
  owner_id uuid not null,
  lease_id uuid not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, lease_id)
);

-- the landlord that the signed-in user belongs to
create function public.my_owner() returns uuid language sql stable security definer set search_path = public
as $$ select owner_id from profiles where id = auth.uid() $$;

alter table public.agreements alter column owner_id set default public.my_owner();
alter table public.agreement_templates enable row level security;
alter table public.agreements enable row level security;

create policy read_template on public.agreement_templates for select using (owner_id = public.my_owner());
create policy write_template on public.agreement_templates for all
  using (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'))
  with check (owner_id = public.my_owner() and exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));
create policy read_copy on public.agreements for select using (owner_id = public.my_owner());
create policy add_copy on public.agreements for insert with check (owner_id = public.my_owner());
