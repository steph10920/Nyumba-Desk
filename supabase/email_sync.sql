-- Keeps the email shown in the app up to date after someone confirms a new one
create or replace function public.sync_email() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update profiles set email = new.email where id = new.id;
  return new;
exception when others then
  return new; -- never block the email change itself
end $$;
drop trigger if exists sync_email on auth.users;
create trigger sync_email after update of email on auth.users for each row
  when (old.email is distinct from new.email) execute function public.sync_email();
