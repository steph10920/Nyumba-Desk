-- Run once in the Supabase SQL editor (after signing.sql). Everyone signs online.
alter table public.agreements
  add column if not exists tenant_id_no text, add column if not exists student_reg text, add column if not exists work_place text,
  add column if not exists witness_name text, add column if not exists witness_id_no text, add column if not exists witness_signature text,
  add column if not exists landlord_signed_name text, add column if not exists landlord_signature text, add column if not exists landlord_signed_at timestamptz;

-- After the tenant signs, only a missing landlord signature may be added. New wording clears the landlord's signature.
create or replace function public.lock_signed() returns trigger language plpgsql as $$
declare mine text[] := array['landlord_signed_name','landlord_signature','landlord_signed_at'];
begin
  if old.signed_at is not null then
    if old.landlord_signature is not null or (to_jsonb(new) - mine) is distinct from (to_jsonb(old) - mine) then
      raise exception 'A signed agreement cannot be changed';
    end if;
  elsif new.body is distinct from old.body then
    new.landlord_signed_name := null; new.landlord_signature := null; new.landlord_signed_at := null;
  end if;
  return new;
end $$;

create or replace function public.landlord_sign(p_lease uuid, p_name text, p_signature text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from leases l join profiles p on p.owner_id = l.owner_id
      where l.id = p_lease and p.id = auth.uid() and p.active and p.role in ('admin', 'manager')) then
    raise exception 'You cannot sign this agreement';
  end if;
  if length(trim(coalesce(p_name, ''))) < 3 or coalesce(p_signature, '') not like 'data:image/png;base64,%' or length(p_signature) > 300000 then
    raise exception 'Type your full name and draw your signature';
  end if;
  update agreements set landlord_signed_name = trim(p_name), landlord_signature = p_signature, landlord_signed_at = now()
    where lease_id = p_lease and owner_id = public.my_owner() and landlord_signature is null;
  if not found then raise exception 'Already signed by the landlord'; end if;
end $$;

drop function if exists public.sign_agreement(text, text, text);
create or replace function public.sign_agreement(p_token text, p_name text, p_signature text, p_id_no text, p_student_reg text,
  p_work_place text, p_witness_name text, p_witness_id_no text, p_witness_signature text) returns void language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_name, ''))) < 3 or length(trim(coalesce(p_witness_name, ''))) < 3
     or coalesce(p_signature, '') not like 'data:image/png;base64,%' or coalesce(p_witness_signature, '') not like 'data:image/png;base64,%'
     or length(p_signature) > 300000 or length(p_witness_signature) > 300000 then
    raise exception 'Both the tenant and the witness must type their name and sign';
  end if;
  if coalesce(trim(p_id_no), '') !~ '^[A-Za-z0-9]{6,12}$' or coalesce(trim(p_witness_id_no), '') !~ '^[A-Za-z0-9]{6,12}$' then
    raise exception 'Enter valid ID or passport numbers';
  end if;
  update agreements set signed_name = trim(p_name), signature = p_signature, signed_at = now(), tenant_id_no = trim(p_id_no),
      student_reg = left(trim(p_student_reg), 40), work_place = left(trim(p_work_place), 100),
      witness_name = trim(p_witness_name), witness_id_no = trim(p_witness_id_no), witness_signature = p_witness_signature
    where sign_token = p_token and signed_at is null and sign_expires > now();
  if not found then raise exception 'This link has expired or was already used'; end if;
end $$;

create or replace function public.get_agreement(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(a) - array['owner_id','lease_id','sign_token','sign_expires','created_at']
  from agreements a where sign_token = p_token and (signed_at is not null or sign_expires > now()) $$;

grant execute on function public.get_agreement(text), public.sign_agreement(text, text, text, text, text, text, text, text, text) to anon, authenticated;
revoke execute on function public.landlord_sign(uuid, text, text) from public, anon;
grant execute on function public.landlord_sign(uuid, text, text) to authenticated;
