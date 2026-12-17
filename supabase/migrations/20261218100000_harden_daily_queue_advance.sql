-- Keep the daily queue state authoritative for the Doctor App NEXT action.
-- Token numbers are allocated only by verified payment; this function only advances the live queue.
create or replace function public.advance_clinic_token(p_clinic_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  d_id uuid;
  tz text;
  day_date date;
  old_token integer;
  next_token integer;
  next_appointment uuid;
  max_issued integer;
begin
  select c.doctor_id,c.timezone into d_id,tz
  from public.clinics c
  join public.doctors d on d.id=c.doctor_id
  where c.id=p_clinic_id
    and d.auth_user_id=(select auth.uid())
    and d.status in ('verified','active')
    and c.is_active=true
  for update of c;

  if d_id is null then raise exception 'Clinic not available for this doctor'; end if;

  day_date := (now() at time zone coalesce(tz,'Asia/Kolkata'))::date;

  insert into public.clinic_daily_token_state(clinic_id,doctor_id,service_date)
  values(p_clinic_id,d_id,day_date)
  on conflict (clinic_id,service_date) do nothing;

  select coalesce(q.current_token,0),coalesce(q.last_token,0)
    into old_token,max_issued
  from public.clinic_daily_token_state q
  where q.clinic_id=p_clinic_id and q.service_date=day_date
  for update;

  -- Repair the issued counter if older paid appointments exist but state was not updated.
  select greatest(max_issued,coalesce(max(a.token_number),0))
    into max_issued
  from public.appointments a
  where a.clinic_id=p_clinic_id
    and a.service_date=day_date
    and a.token_number is not null;

  update public.clinic_daily_token_state
  set last_token=max_issued,updated_at=now()
  where clinic_id=p_clinic_id and service_date=day_date;

  select a.id,a.token_number
    into next_appointment,next_token
  from public.appointments a
  where a.clinic_id=p_clinic_id
    and a.doctor_id=d_id
    and a.service_date=day_date
    and a.token_number>old_token
    and a.status in ('confirmed','pending')
    and (a.payment_required=false or exists(
      select 1 from public.payments p
      where p.appointment_id=a.id and p.status='paid'
    ))
  order by a.token_number asc
  limit 1
  for update;

  if next_appointment is null or next_token is null then
    return old_token;
  end if;

  update public.appointments
  set status='completed',updated_at=now()
  where clinic_id=p_clinic_id
    and service_date=day_date
    and token_number=old_token
    and status='confirmed'
    and old_token>0;

  update public.appointments
  set status='confirmed',updated_at=now()
  where id=next_appointment;

  update public.clinic_daily_token_state
  set current_token=next_token,last_token=greatest(last_token,next_token),updated_at=now()
  where clinic_id=p_clinic_id and service_date=day_date;

  insert into public.queue_call_events(clinic_id,doctor_id,appointment_id,token_number,event_type)
  values(p_clinic_id,d_id,next_appointment,next_token,'patient_called')
  on conflict (appointment_id,event_type) do nothing;

  return next_token;
end
$$;

create or replace function public.get_doctor_queue(p_clinic_id uuid)
returns table(current_token integer,last_token integer,is_accepting boolean,service_date date)
language plpgsql
security definer
set search_path = ''
as $$
declare d_id uuid; tz text; day_date date;
begin
  select c.doctor_id,c.timezone into d_id,tz
  from public.clinics c join public.doctors d on d.id=c.doctor_id
  where c.id=p_clinic_id and d.auth_user_id=(select auth.uid())
    and d.status in ('verified','active') and c.is_active=true;
  if d_id is null then raise exception 'Clinic not available for this doctor'; end if;
  day_date := (now() at time zone coalesce(tz,'Asia/Kolkata'))::date;
  insert into public.clinic_daily_token_state(clinic_id,doctor_id,service_date)
  values(p_clinic_id,d_id,day_date) on conflict (clinic_id,service_date) do nothing;
  update public.clinic_daily_token_state q
  set last_token=greatest(q.last_token,coalesce((
    select max(a.token_number) from public.appointments a
    where a.clinic_id=p_clinic_id and a.service_date=day_date and a.token_number is not null
  ),0)),updated_at=now()
  where q.clinic_id=p_clinic_id and q.service_date=day_date;
  return query select q.current_token,q.last_token,q.is_accepting,q.service_date
  from public.clinic_daily_token_state q
  where q.clinic_id=p_clinic_id and q.service_date=day_date;
end
$$;

revoke all on function public.advance_clinic_token(uuid) from public,anon;
grant execute on function public.advance_clinic_token(uuid) to authenticated;
revoke all on function public.get_doctor_queue(uuid) from public,anon;
grant execute on function public.get_doctor_queue(uuid) to authenticated;
