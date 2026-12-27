-- Only needed if you ran records.sql before this fix
create or replace function public.move_out(p_lease uuid, p_date date, p_deposit numeric, p_unpaid numeric, p_damages numeric, p_note text, p_parts jsonb)
returns void language plpgsql as $$
begin
  insert into settlements (lease_id, moved_out, deposit, unpaid, damages, refund, note)
  values (p_lease, p_date, p_deposit, p_unpaid, p_damages, p_deposit - p_unpaid - p_damages, p_note);
  if p_damages > 0 then
    insert into charges (owner_id, lease_id, type, period, amount, note)
    values (my_owner(), p_lease, 'other', to_char(p_date, 'YYYY-MM'), p_damages, 'Damages at move-out');
  end if;
  insert into payments (owner_id, lease_id, type, amount, paid_on, reference)
  select my_owner(), p_lease, x->>'type', (x->>'amount')::numeric, p_date, 'Deposit deduction' from jsonb_array_elements(p_parts) x;
  update leases set status = 'ended', end_date = p_date where id = p_lease;
  if not found then raise exception 'You cannot end this lease'; end if;
end $$;
