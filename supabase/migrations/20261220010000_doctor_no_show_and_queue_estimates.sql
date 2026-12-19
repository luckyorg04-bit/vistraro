create or replace function public.doctor_mark_patient_no_show(p_appointment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d_id uuid;
  changed integer;
begin
  select d.id into d_id
  from public.doctors d
  where d.auth_user_id = (select auth.uid())
    and d.status in ('active','verified')
  limit 1;
  if d_id is null then raise exception 'Active doctor account required'; end if;

  update public.appointments a
  set status = 'cancelled',
      cancellation_reason = 'patient_no_show',
      cancelled_at = now(),
      updated_at = now()
  where a.id = p_appointment_id
    and a.doctor_id = d_id
    and a.status in ('confirmed','pending');
  get diagnostics changed = row_count;
  if changed = 0 then raise exception 'Appointment is no longer eligible for no-show cancellation'; end if;
  return true;
end;
$$;
revoke all on function public.doctor_mark_patient_no_show(uuid) from public, anon;
grant execute on function public.doctor_mark_patient_no_show(uuid) to authenticated;
