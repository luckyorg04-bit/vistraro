-- Vistraro admin core hardening. Run after the initial schema draft.
-- Owner-only access is derived from public.admin_users, never user-editable metadata.

create or replace function public.is_vistraro_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.user_id = (select auth.uid())
      and au.role = 'super_admin'
  );
$$;

revoke all on function public.is_vistraro_super_admin() from public, anon;
grant execute on function public.is_vistraro_super_admin() to authenticated;

-- Account lifecycle: rejected is distinct from suspended/blocked.
alter type public.account_status add value if not exists 'rejected';

create index if not exists doctors_status_created_idx on public.doctors(status, created_at desc);
create index if not exists patients_created_idx on public.patients(created_at desc);
create index if not exists appointments_created_idx on public.appointments(created_at desc);
create index if not exists appointments_status_starts_idx on public.appointments(status, starts_at);
create index if not exists payments_status_created_idx on public.payments(status, created_at desc);
create index if not exists payments_purpose_status_idx on public.payments(purpose, status);

-- RLS policies: only the explicitly allowlisted super admin can access platform-wide records.
drop policy if exists "super admin manages admin users" on public.admin_users;
create policy "super admin manages admin users" on public.admin_users
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin manages doctors" on public.doctors;
create policy "super admin manages doctors" on public.doctors
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin manages patients" on public.patients;
create policy "super admin manages patients" on public.patients
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin manages clinics" on public.clinics;
create policy "super admin manages clinics" on public.clinics
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin manages appointments" on public.appointments;
create policy "super admin manages appointments" on public.appointments
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin manages payments" on public.payments;
create policy "super admin manages payments" on public.payments
  for all to authenticated
  using (public.is_vistraro_super_admin())
  with check (public.is_vistraro_super_admin());

drop policy if exists "super admin reads audit logs" on public.admin_audit_logs;
create policy "super admin reads audit logs" on public.admin_audit_logs
  for select to authenticated
  using (public.is_vistraro_super_admin());

-- Audit writes happen through a database trigger; no direct client INSERT policy.
create or replace function public.capture_vistraro_admin_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_status text;
  new_status text;
  target text;
  action_name text;
begin
  target := coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id');
  old_status := to_jsonb(old)->>'status';
  new_status := to_jsonb(new)->>'status';

  if tg_op = 'INSERT' then
    action_name := 'created';
  elsif tg_op = 'DELETE' then
    action_name := 'deleted';
  elsif old_status is distinct from new_status then
    action_name := 'status_changed';
  else
    action_name := 'updated';
  end if;

  insert into public.admin_audit_logs(actor_user_id, action, target_table, target_id, metadata)
  values (
    (select auth.uid()),
    tg_table_name || '.' || action_name,
    tg_table_name,
    target,
    jsonb_strip_nulls(jsonb_build_object('before_status', old_status, 'after_status', new_status, 'operation', tg_op))
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.capture_vistraro_admin_audit() from public, anon, authenticated;

drop trigger if exists doctors_admin_audit on public.doctors;
create trigger doctors_admin_audit after insert or update or delete on public.doctors
  for each row execute function public.capture_vistraro_admin_audit();
drop trigger if exists patients_admin_audit on public.patients;
create trigger patients_admin_audit after insert or update or delete on public.patients
  for each row execute function public.capture_vistraro_admin_audit();
drop trigger if exists clinics_admin_audit on public.clinics;
create trigger clinics_admin_audit after insert or update or delete on public.clinics
  for each row execute function public.capture_vistraro_admin_audit();
drop trigger if exists appointments_admin_audit on public.appointments;
create trigger appointments_admin_audit after insert or update or delete on public.appointments
  for each row execute function public.capture_vistraro_admin_audit();
drop trigger if exists payments_admin_audit on public.payments;
create trigger payments_admin_audit after insert or update or delete on public.payments
  for each row execute function public.capture_vistraro_admin_audit();

grant select, insert, update, delete on public.admin_users, public.doctors, public.patients,
  public.clinics, public.appointments, public.payments to authenticated;
grant select on public.admin_audit_logs to authenticated;
