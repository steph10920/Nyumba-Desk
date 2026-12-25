alter table public.tenants add column if not exists property_id uuid references public.properties(id) on delete set null;
notify pgrst, 'reload schema';
