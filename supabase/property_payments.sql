-- Payment details per property
alter table public.properties
  add column if not exists pay_details text,
  add column if not exists pay_type text,
  add column if not exists pay_number text,
  add column if not exists pay_account text;
