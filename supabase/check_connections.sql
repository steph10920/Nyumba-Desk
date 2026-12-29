-- Read-only: lists anything the app uses that the database does not have. No rows means all present.
select 'function' as kind, f as missing from unnest(array['ensure_mpesa_key','get_agreement','has_intasend_secret','has_wa_token','move_out',
  'my_owner','request_signature','set_intasend_secret','set_wa_token','sign_agreement']) f
where not exists (select 1 from pg_proc where proname = f and pronamespace = 'public'::regnamespace)
union all
select 'table', t from unnest(array['activity_log','agreement_templates','agreements','automation_settings','charges','expenses','invites','invoice_sent',
  'leases','maintenance','mpesa_payments','payments','profiles','properties','property_agreements','settlements','tenants','units','workspace_settings','write_offs']) t
where to_regclass('public.' || t) is null
union all
select 'column', c from unnest(array['properties.pay_type','properties.pay_number','properties.pay_account','leases.rent_history','leases.next_rent',
  'leases.next_rent_from','agreements.signed_at','tenants.property_id']) c
where not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name || '.' || column_name = c)
order by 1, 2;
