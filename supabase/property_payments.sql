-- Payment details per property
alter table public.properties add column if not exists pay_details text;
