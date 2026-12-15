-- Allow the Super Admin to inspect the complete doctor application schedule and holidays.
-- Read-only policies; doctors retain ownership of their own write operations.

drop policy if exists "super admin reads doctor schedules" on public.doctor_schedules;
create policy "super admin reads doctor schedules"
on public.doctor_schedules
for select to authenticated
using (public.is_vistraro_super_admin());

drop policy if exists "super admin reads doctor holidays" on public.doctor_holidays;
create policy "super admin reads doctor holidays"
on public.doctor_holidays
for select to authenticated
using (public.is_vistraro_super_admin());

grant select on public.doctor_schedules, public.doctor_holidays to authenticated;
