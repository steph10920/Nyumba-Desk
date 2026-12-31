-- Run once in the Supabase SQL editor BEFORE using the new version.
alter table public.leases add column if not exists bill_from date;

-- OPTIONAL: all current tenants are paid up to December 2026, so start billing in January 2027.
-- Remove the "--" to run it. It affects every account in this database.
-- update public.leases set bill_from = '2027-01-01'
--   where status = 'active' and bill_from is null and start_date < '2027-01-01';
