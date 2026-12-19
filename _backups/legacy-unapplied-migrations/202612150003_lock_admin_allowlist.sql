-- Restrict admin_users writes to the one-time security-definer bootstrap function.
drop policy if exists "super admin manages admin users" on public.admin_users;
drop policy if exists "super admin reads admin users" on public.admin_users;
create policy "super admin reads admin users" on public.admin_users
 for select to authenticated using(public.is_vistraro_super_admin());
revoke insert,update,delete on public.admin_users from authenticated;
grant select on public.admin_users to authenticated;
