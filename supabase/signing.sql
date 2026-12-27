-- Online signing of tenancy agreements. Run after agreements.sql.
alter table public.agreements
  add column if not exists sign_token text,
  add column if not exists sign_expires timestamptz,
  add column if not exists signed_name text,
  add column if not exists signature text,
  add column if not exists signed_at timestamptz;
create unique index if not exists agreements_token on public.agreements (sign_token);

-- Staff create a private link, valid for 14 days
create or replace function public.request_signature(p_lease uuid) returns text language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from leases l join profiles p on p.owner_id = l.owner_id
      where l.id = p_lease and p.id = auth.uid() and p.active and p.role in ('admin', 'manager')) then
    raise exception 'You cannot send this agreement';
  end if;
  update agreements set sign_token = t, sign_expires = now() + interval '14 days' where lease_id = p_lease and signed_at is null;
  if not found then raise exception 'This agreement is already signed or not prepared yet'; end if;
  return t;
end $$;

-- The tenant needs no account: the long random link is the key, and shows only this agreement
create or replace function public.get_agreement(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('body', body, 'signed_name', signed_name, 'signature', signature, 'signed_at', signed_at)
  from agreements where sign_token = p_token and (signed_at is not null or sign_expires > now()) $$;

create or replace function public.sign_agreement(p_token text, p_name text, p_signature text) returns void language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 3 or p_signature not like 'data:image/png;base64,%' or length(p_signature) > 300000 then
    raise exception 'Type your full name and draw your signature';
  end if;
  update agreements set signed_name = trim(p_name), signature = p_signature, signed_at = now()
    where sign_token = p_token and signed_at is null and sign_expires > now();
  if not found then raise exception 'This link has expired or was already used'; end if;
end $$;

-- A signed agreement cannot be changed
create or replace function public.lock_signed() returns trigger language plpgsql as $$
begin
  if old.signed_at is not null then raise exception 'A signed agreement cannot be changed'; end if;
  return new;
end $$;
drop trigger if exists lock_signed on public.agreements;
create trigger lock_signed before update on public.agreements for each row execute function public.lock_signed();
grant execute on function public.get_agreement(text), public.sign_agreement(text, text, text) to anon, authenticated;
