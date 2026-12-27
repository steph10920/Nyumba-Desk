-- Private storage for tenant IDs and signed agreements. Run after agreements.sql (uses my_owner()).
insert into storage.buckets (id, name, public, file_size_limit) values ('tenant-docs', 'tenant-docs', false, 10485760) on conflict do nothing;

create or replace function public.can_see_documents() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from profiles where id = auth.uid() and active and role in ('admin', 'manager')) $$;

create policy tenant_docs on storage.objects for all
  using (bucket_id = 'tenant-docs' and (storage.foldername(name))[1] = public.my_owner()::text and public.can_see_documents())
  with check (bucket_id = 'tenant-docs' and (storage.foldername(name))[1] = public.my_owner()::text and public.can_see_documents());
