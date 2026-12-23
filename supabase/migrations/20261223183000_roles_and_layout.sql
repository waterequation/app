-- Super admins manage staff and settings. Staff work with documents, customers and products.
-- The first staff member becomes a super admin.
alter table public.staff add column role text not null default 'staff' check (role in ('super admin', 'staff'));
update public.staff set role = 'super admin' where email = (select email from public.staff order by created_at limit 1);

create function private.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.staff s on s.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null and s.role = 'super admin'
  );
$$;
revoke all on function private.is_super_admin() from public, anon;
grant execute on function private.is_super_admin() to authenticated;

create or replace function private.keep_one_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where role = 'super admin') then
    raise exception 'At least one super admin must stay.';
  end if;
  return null;
end $$;
drop trigger keep_one_staff on public.staff;
create trigger keep_one_staff after update or delete on public.staff
  for each statement execute function private.keep_one_staff();

grant update (role) on public.staff to authenticated;
drop policy staff_all on public.staff;
create policy staff_read on public.staff for select to authenticated using ((select private.is_staff()));
create policy admin_insert on public.staff for insert to authenticated with check ((select private.is_super_admin()));
create policy admin_update on public.staff for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));
create policy admin_delete on public.staff for delete to authenticated using ((select private.is_super_admin()));

drop policy staff_all on public.settings;
create policy staff_read on public.settings for select to authenticated using ((select private.is_staff()));
create policy admin_update on public.settings for update to authenticated
  using ((select private.is_super_admin())) with check ((select private.is_super_admin()));

-- What shows on the PDF and the words used: {"show": {"vat": false}, "labels": {"title": "Proforma invoice"}}.
-- Anything not listed shows with its usual words.
alter table public.documents add column layout jsonb not null default '{}' check (jsonb_typeof(layout) = 'object');
