-- Fixes "permission denied for table ...". Run after signing.sql. Safe to run again.
-- Access is only given to tables protected by row level security, so landlords cannot see each other.
do $$ declare t text; begin
  foreach t in array array['profiles','properties','units','tenants','leases','payments','charges','write_offs','maintenance',
      'invites','workspace_settings','agreement_templates','agreements','expenses','settlements','activity_log',
      'automation_settings','mpesa_payments','payment_requests','workspace_secrets','job_log'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('grant all on public.%I to service_role', t); -- used by the server functions
    if t in ('workspace_secrets', 'job_log') then continue; end if; -- never readable from the app
    if (select relrowsecurity from pg_class where oid = to_regclass('public.' || t)) then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    else
      raise warning 'Skipped %: row level security is off', t;
    end if;
  end loop;
end $$;

-- Admins and managers may edit an agreement until the tenant signs it
drop policy if exists edit_copy on public.agreements;
create policy edit_copy on public.agreements for update
  using (owner_id = public.my_owner() and signed_at is null
    and exists (select 1 from public.profiles where id = auth.uid() and active and role in ('admin', 'manager')))
  with check (owner_id = public.my_owner());

-- Anything listed here has no row protection: send it to your developer
select relname as unprotected_table from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;
