-- 1. Tenants moved out with the old button. Only you know the dates they left.
select l.id as lease_id, t.name, l.start_date
from leases l join tenants t on t.id = l.tenant_id
where l.status = 'ended' and l.end_date is null;

-- For each one, remove the dashes, put in the real date and lease ID, and run:
-- update leases set end_date = '2026-01-31' where id = 'LEASE_ID' and end_date is null;

-- 2. Bill damages from earlier settlements and use any deposit left over. Safe to run twice.
with missing as (
  select s.* from settlements s
  where s.damages > 0 and not exists (
    select 1 from charges c where c.lease_id = s.lease_id and c.note = 'Damages at move-out')
), billed as (
  insert into charges (owner_id, lease_id, type, period, amount, note)
  select owner_id, lease_id, 'other', to_char(moved_out, 'YYYY-MM'), damages, 'Damages at move-out' from missing
)
insert into payments (owner_id, lease_id, type, amount, paid_on, reference)
select owner_id, lease_id, 'other', least(damages, deposit - greatest(least(deposit, unpaid), 0)), moved_out, 'Deposit deduction'
from missing where deposit - greatest(least(deposit, unpaid), 0) > 0;
