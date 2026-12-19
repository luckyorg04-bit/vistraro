drop policy if exists "super admins read platform notifications" on public.platform_notifications;
create policy "super admins read platform notifications"
on public.platform_notifications
for select
to authenticated
using (public.is_vistraro_super_admin());
