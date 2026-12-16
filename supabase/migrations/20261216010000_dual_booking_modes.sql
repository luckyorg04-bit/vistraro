-- Source-controlled copy of the Vistraro queue/fixed booking migration.
alter table public.clinics add column if not exists booking_mode text not null default 'fixed' check (booking_mode in ('queue','fixed'));
drop function if exists public.get_public_clinic(text);
CREATE OR REPLACE FUNCTION public.create_public_booking(p_slug text, p_patient_name text, p_patient_phone text, p_starts_at timestamp with time zone, p_patient_note text DEFAULT NULL::text)
 RETURNS TABLE(appointment_id uuid, booking_code text, payment_id uuid, amount_paise integer, doctor_id uuid, clinic_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clinics%rowtype; d public.doctors%rowtype; pat_id uuid; ap_id uuid; pay_id uuid; code text; total integer; platform_fee integer; local_start timestamp; offset_min integer; schedule_count integer; service_day date;
begin
 if length(trim(coalesce(p_patient_name,'')))<2 or length(trim(coalesce(p_patient_name,'')))>100 then raise exception 'Enter a valid patient name'; end if;
 if p_patient_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number'; end if;
 if p_starts_at is null or p_starts_at>now()+interval '90 days' then raise exception 'Choose a valid appointment date within the next 90 days'; end if;
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found then raise exception 'Clinic booking is unavailable'; end if;
 select * into d from public.doctors where id=c.doctor_id and status in ('active','verified');
 if not found then raise exception 'Doctor is not accepting bookings'; end if;
 service_day:=(p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata'))::date;
 if service_day<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then raise exception 'Choose today or a future date'; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=service_day) then raise exception 'Clinic is closed on the selected date'; end if;
 select count(*) into schedule_count from public.doctor_schedules s where s.clinic_id=c.id;
 if c.booking_mode='queue' then
  if c.opening_time is null or c.closing_time is null then raise exception 'Doctor has not configured clinic hours'; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from service_day)::smallint and s.is_available and c.opening_time<s.end_time and c.closing_time>s.start_time) then raise exception 'Doctor is not available on the selected date'; end if;
  if service_day=(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then local_start:=greatest(now() at time zone coalesce(c.timezone,'Asia/Kolkata'),service_day+c.opening_time); else local_start:=service_day+c.opening_time; end if;
  if local_start::time>=c.closing_time then raise exception 'The clinic queue is closed for today'; end if;
 else
  local_start:=p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata');
  if c.opening_time is not null and local_start::time<c.opening_time then raise exception 'Selected time is before clinic opening'; end if;
  if c.closing_time is not null and local_start::time>=c.closing_time then raise exception 'Selected time is after clinic closing'; end if;
  if c.opening_time is not null then offset_min:=floor(extract(epoch from(local_start::time-c.opening_time))/60)::integer; if offset_min<0 or c.slot_minutes<=0 or mod(offset_min,c.slot_minutes)<>0 then raise exception 'Select a valid clinic time slot'; end if; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from local_start)::smallint and s.is_available and local_start::time>=s.start_time and local_start::time<s.end_time and s.slot_minutes>0 and mod(floor(extract(epoch from(local_start::time-s.start_time))/60)::integer,s.slot_minutes)=0) then raise exception 'Doctor is not available at the selected time'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text||local_start::text));
  if exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) then raise exception 'This slot was just booked. Select another available slot.'; end if;
 end if;
 platform_fee:=public.get_public_booking_fee(); total:=coalesce(c.consultation_fee_paise,0)+platform_fee;
 select id into pat_id from public.patients where phone=p_patient_phone order by created_at desc limit 1;
 if pat_id is null then insert into public.patients(full_name,phone,status) values(trim(p_patient_name),p_patient_phone,'active') returning id into pat_id; else update public.patients set full_name=trim(p_patient_name),updated_at=now() where id=pat_id; end if;
 insert into public.appointments as ap(patient_id,doctor_id,clinic_id,starts_at,status,consultation_fee_paise,booking_fee_paise,patient_note,patient_name_snapshot,patient_phone_snapshot,payment_required,source)
 values(pat_id,d.id,c.id,(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')),'pending',coalesce(c.consultation_fee_paise,0),platform_fee,nullif(trim(p_patient_note),''),trim(p_patient_name),p_patient_phone,true,'qr')
 returning ap.id,ap.booking_code into ap_id,code;
 insert into public.payments(appointment_id,doctor_id,patient_id,purpose,amount_paise,status,provider,metadata)
 values(ap_id,d.id,pat_id,'booking_fee',total,'pending','cashfree',jsonb_build_object('clinic_id',c.id,'booking_code',code,'booking_mode',c.booking_mode,'consultation_fee_paise',coalesce(c.consultation_fee_paise,0),'platform_fee_paise',platform_fee)) returning id into pay_id;
 return query select ap_id,code,pay_id,total,d.id,c.id;
end $function$
;

CREATE OR REPLACE FUNCTION public.get_public_clinic(p_slug text)
 RETURNS TABLE(clinic_id uuid, clinic_name text, doctor_id uuid, doctor_name text, specialty text, city text, address text, consultation_fee_paise integer, booking_fee_paise integer, opening_time time without time zone, closing_time time without time zone, slot_minutes integer, timezone text, consultation_mode text, profile_image_url text, booking_mode text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select c.id,c.name,d.id,d.full_name,d.specialty,c.city,c.address,c.consultation_fee_paise,public.get_public_booking_fee(),c.opening_time,c.closing_time,c.slot_minutes,c.timezone,c.consultation_mode,d.profile_image_url,c.booking_mode from public.clinics c join public.doctors d on d.id=c.doctor_id where c.qr_slug=p_slug and c.is_active=true and c.booking_enabled=true and d.status in ('active','verified') limit 1 $function$
;

CREATE OR REPLACE FUNCTION public.get_public_slots(p_slug text, p_date date)
 RETURNS TABLE(slot_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clinics%rowtype; n integer;
begin
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found or c.booking_mode<>'fixed' then return; end if;
 if p_date<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date or p_date>(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date+90 then return; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=p_date) then return; end if;
 select count(*) into n from public.doctor_schedules s where s.clinic_id=c.id;
 if n>0 then
  return query select ((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata'))
  from public.doctor_schedules s cross join lateral generate_series(s.start_time-time '00:00',s.end_time-time '00:00'-make_interval(mins=>s.slot_minutes),make_interval(mins=>s.slot_minutes)) g(t)
  where s.clinic_id=c.id and s.is_available and s.weekday=extract(dow from p_date)::smallint and s.slot_minutes>0
  and ((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
  and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed'))
  order by g.t;
 else
  if c.opening_time is null or c.closing_time is null or c.slot_minutes<=0 then return; end if;
  return query select ((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata'))
  from generate_series(c.opening_time-time '00:00',c.closing_time-time '00:00'-make_interval(mins=>c.slot_minutes),make_interval(mins=>c.slot_minutes)) g(t)
  where ((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
  and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=((p_date::timestamp+g.t) at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed'))
  order by g.t;
 end if;
end $function$
;

revoke all on function public.get_public_slots(text,date) from public; grant execute on function public.get_public_slots(text,date) to anon,authenticated;
grant execute on function public.get_public_clinic(text) to anon,authenticated;
revoke all on function public.create_public_booking(text,text,text,timestamptz,text) from public; grant execute on function public.create_public_booking(text,text,text,timestamptz,text) to anon,authenticated;

-- Correct timestamp-based slot generation (PostgreSQL has no interval-only generate_series overload).
create or replace function public.get_public_slots(p_slug text,p_date date)
returns table(slot_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
declare c public.clinics%rowtype; n integer;
begin
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found or c.booking_mode<>'fixed' then return; end if;
 if p_date<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date or p_date>(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date+90 then return; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=p_date) then return; end if;
 select count(*) into n from public.doctor_schedules s where s.clinic_id=c.id;
 if n>0 then
  return query select (g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) from public.doctor_schedules s
  cross join lateral generate_series(p_date+s.start_time,p_date+s.end_time-make_interval(mins=>s.slot_minutes),make_interval(mins=>s.slot_minutes)) g(t)
  where s.clinic_id=c.id and s.is_available and s.weekday=extract(dow from p_date)::smallint and s.slot_minutes>0
   and (g.t at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
   and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) order by g.t;
 else
  if c.opening_time is null or c.closing_time is null or c.slot_minutes<=0 then return; end if;
  return query select (g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) from generate_series(p_date+c.opening_time,p_date+c.closing_time-make_interval(mins=>c.slot_minutes),make_interval(mins=>c.slot_minutes)) g(t)
  where (g.t at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
   and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) order by g.t;
 end if;
end $$;
revoke all on function public.get_public_slots(text,date) from public;
grant execute on function public.get_public_slots(text,date) to anon,authenticated;

-- Final fixed-slot validation uses the active weekday schedule's own interval.
CREATE OR REPLACE FUNCTION public.create_public_booking(p_slug text, p_patient_name text, p_patient_phone text, p_starts_at timestamp with time zone, p_patient_note text DEFAULT NULL::text)
 RETURNS TABLE(appointment_id uuid, booking_code text, payment_id uuid, amount_paise integer, doctor_id uuid, clinic_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clinics%rowtype; d public.doctors%rowtype; pat_id uuid; ap_id uuid; pay_id uuid; code text; total integer; platform_fee integer; local_start timestamp; offset_min integer; schedule_count integer; service_day date;
begin
 if length(trim(coalesce(p_patient_name,'')))<2 or length(trim(coalesce(p_patient_name,'')))>100 then raise exception 'Enter a valid patient name'; end if;
 if p_patient_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number'; end if;
 if p_starts_at is null or p_starts_at>now()+interval '90 days' then raise exception 'Choose a valid appointment date within the next 90 days'; end if;
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found then raise exception 'Clinic booking is unavailable'; end if;
 select * into d from public.doctors where id=c.doctor_id and status in ('active','verified');
 if not found then raise exception 'Doctor is not accepting bookings'; end if;
 service_day:=(p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata'))::date;
 if service_day<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then raise exception 'Choose today or a future date'; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=service_day) then raise exception 'Clinic is closed on the selected date'; end if;
 select count(*) into schedule_count from public.doctor_schedules s where s.clinic_id=c.id;
 if c.booking_mode='queue' then
  if c.opening_time is null or c.closing_time is null then raise exception 'Doctor has not configured clinic hours'; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from service_day)::smallint and s.is_available and c.opening_time<s.end_time and c.closing_time>s.start_time) then raise exception 'Doctor is not available on the selected date'; end if;
  if service_day=(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then local_start:=greatest(now() at time zone coalesce(c.timezone,'Asia/Kolkata'),service_day+c.opening_time); else local_start:=service_day+c.opening_time; end if;
  if local_start::time>=c.closing_time then raise exception 'The clinic queue is closed for today'; end if;
 else
  local_start:=p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata');
  if c.opening_time is not null and local_start::time<c.opening_time then raise exception 'Selected time is before clinic opening'; end if;
  if c.closing_time is not null and local_start::time>=c.closing_time then raise exception 'Selected time is after clinic closing'; end if;
  if schedule_count=0 and c.opening_time is not null then offset_min:=floor(extract(epoch from(local_start::time-c.opening_time))/60)::integer; if offset_min<0 or c.slot_minutes<=0 or mod(offset_min,c.slot_minutes)<>0 then raise exception 'Select a valid clinic time slot'; end if; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from local_start)::smallint and s.is_available and local_start::time>=s.start_time and local_start::time<s.end_time and s.slot_minutes>0 and mod(floor(extract(epoch from(local_start::time-s.start_time))/60)::integer,s.slot_minutes)=0) then raise exception 'Doctor is not available at the selected time'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text||local_start::text));
  if exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) then raise exception 'This slot was just booked. Select another available slot.'; end if;
 end if;
 platform_fee:=public.get_public_booking_fee(); total:=coalesce(c.consultation_fee_paise,0)+platform_fee;
 select id into pat_id from public.patients where phone=p_patient_phone order by created_at desc limit 1;
 if pat_id is null then insert into public.patients(full_name,phone,status) values(trim(p_patient_name),p_patient_phone,'active') returning id into pat_id; else update public.patients set full_name=trim(p_patient_name),updated_at=now() where id=pat_id; end if;
 insert into public.appointments as ap(patient_id,doctor_id,clinic_id,starts_at,status,consultation_fee_paise,booking_fee_paise,patient_note,patient_name_snapshot,patient_phone_snapshot,payment_required,source)
 values(pat_id,d.id,c.id,(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')),'pending',coalesce(c.consultation_fee_paise,0),platform_fee,nullif(trim(p_patient_note),''),trim(p_patient_name),p_patient_phone,true,'qr')
 returning ap.id,ap.booking_code into ap_id,code;
 insert into public.payments(appointment_id,doctor_id,patient_id,purpose,amount_paise,status,provider,metadata)
 values(ap_id,d.id,pat_id,'booking_fee',total,'pending','cashfree',jsonb_build_object('clinic_id',c.id,'booking_code',code,'booking_mode',c.booking_mode,'consultation_fee_paise',coalesce(c.consultation_fee_paise,0),'platform_fee_paise',platform_fee)) returning id into pay_id;
 return query select ap_id,code,pay_id,total,d.id,c.id;
end $function$
;

-- Guard invalid schedule intervals while generating candidate slots.
CREATE OR REPLACE FUNCTION public.get_public_slots(p_slug text, p_date date)
 RETURNS TABLE(slot_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.clinics%rowtype; n integer;
begin
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found or c.booking_mode<>'fixed' then return; end if;
 if p_date<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date or p_date>(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date+90 then return; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=p_date) then return; end if;
 select count(*) into n from public.doctor_schedules s where s.clinic_id=c.id;
 if n>0 then
  return query select (g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) from public.doctor_schedules s
  cross join lateral generate_series(p_date+s.start_time,p_date+s.end_time-make_interval(mins=>greatest(s.slot_minutes,1)),make_interval(mins=>greatest(s.slot_minutes,1))) g(t)
  where s.clinic_id=c.id and s.is_available and s.weekday=extract(dow from p_date)::smallint and s.slot_minutes>0
   and (g.t at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
   and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) order by g.t;
 else
  if c.opening_time is null or c.closing_time is null or c.slot_minutes<=0 then return; end if;
  return query select (g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) from generate_series(p_date+c.opening_time,p_date+c.closing_time-make_interval(mins=>c.slot_minutes),make_interval(mins=>c.slot_minutes)) g(t)
  where (g.t at time zone coalesce(c.timezone,'Asia/Kolkata'))>now()
   and not exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(g.t at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) order by g.t;
 end if;
end $function$
;
