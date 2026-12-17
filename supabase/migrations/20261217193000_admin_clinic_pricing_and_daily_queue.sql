-- Per-clinic fixed platform fee override and verified-payment token numbering.
alter table public.clinics
  add column if not exists platform_fee_override_paise integer
  check (platform_fee_override_paise is null or platform_fee_override_paise between 0 and 100000);

create or replace function public.admin_set_clinic_platform_fee(p_clinic_id uuid,p_fee_paise integer)
returns integer language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or public.is_vistraro_super_admin() is not true then raise exception 'Super Admin access required'; end if;
  if p_fee_paise is not null and (p_fee_paise<0 or p_fee_paise>100000) then raise exception 'Clinic platform fee must be between ₹0 and ₹1,000'; end if;
  update public.clinics set platform_fee_override_paise=p_fee_paise,updated_at=now() where id=p_clinic_id;
  if not found then raise exception 'Clinic not found'; end if;
  return coalesce(p_fee_paise,-1);
end $$;
revoke all on function public.admin_set_clinic_platform_fee(uuid,integer) from public, anon;
grant execute on function public.admin_set_clinic_platform_fee(uuid,integer) to authenticated;

create or replace function public.get_public_clinic(p_slug text)
returns table(clinic_id uuid,clinic_name text,doctor_id uuid,doctor_name text,specialty text,city text,address text,consultation_fee_paise integer,booking_fee_paise integer,opening_time time,closing_time time,slot_minutes integer,timezone text,consultation_mode text,profile_image_url text,booking_mode text)
language sql stable security definer set search_path=''
as $$
 select c.id,c.name,d.id,d.full_name,d.specialty,c.city,c.address,c.consultation_fee_paise,
 coalesce(c.platform_fee_override_paise,public.resolve_platform_fee(d.id,coalesce(c.consultation_fee_paise,0),public.get_public_booking_fee())),
 c.opening_time,c.closing_time,c.slot_minutes,c.timezone,c.consultation_mode,d.profile_image_url,c.booking_mode
 from public.clinics c join public.doctors d on d.id=c.doctor_id
 where c.qr_slug=p_slug and c.is_active=true and c.booking_enabled=true and d.status in ('active','verified') limit 1
$$;

create or replace function public.create_public_booking(p_slug text,p_patient_name text,p_patient_phone text,p_starts_at timestamptz,p_patient_note text default null)
returns table(appointment_id uuid,booking_code text,payment_id uuid,amount_paise integer,doctor_id uuid,clinic_id uuid)
language plpgsql security definer set search_path=''
as $$
declare c public.clinics%rowtype; d public.doctors%rowtype; pat_id uuid; ap_id uuid; pay_id uuid; code text; total integer; platform_fee integer; local_start timestamp; offset_min integer; schedule_count integer; service_day date; consultation_amount integer;
begin
 if length(trim(coalesce(p_patient_name,'')))<2 or length(trim(coalesce(p_patient_name,'')))>100 then raise exception 'Enter a valid customer name'; end if;
 if p_patient_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number'; end if;
 if p_starts_at is null or p_starts_at>now()+interval '90 days' then raise exception 'Choose a valid booking date within the next 90 days'; end if;
 select * into c from public.clinics where qr_slug=p_slug and is_active and booking_enabled;
 if not found then raise exception 'Clinic booking is unavailable'; end if;
 select * into d from public.doctors where id=c.doctor_id and status in ('active','verified');
 if not found then raise exception 'Clinic is not accepting bookings'; end if;
 service_day:=(p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata'))::date;
 if service_day<(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then raise exception 'Choose today or a future date'; end if;
 if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=service_day) then raise exception 'Clinic is closed on the selected date'; end if;
 select count(*) into schedule_count from public.doctor_schedules s where s.clinic_id=c.id;
 if c.booking_mode='queue' then
  if c.opening_time is null or c.closing_time is null then raise exception 'Clinic has not configured operating hours'; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from service_day)::smallint and s.is_available and c.opening_time<s.end_time and c.closing_time>s.start_time) then raise exception 'Clinic is not available on the selected date'; end if;
  if service_day=(now() at time zone coalesce(c.timezone,'Asia/Kolkata'))::date then local_start:=greatest(now() at time zone coalesce(c.timezone,'Asia/Kolkata'),service_day+c.opening_time); else local_start:=service_day+c.opening_time; end if;
  if local_start::time>=c.closing_time then raise exception 'The queue is closed for the selected date'; end if;
 else
  local_start:=p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata');
  if c.opening_time is not null and local_start::time<c.opening_time then raise exception 'Selected time is before opening'; end if;
  if c.closing_time is not null and local_start::time>=c.closing_time then raise exception 'Selected time is after closing'; end if;
  if schedule_count=0 and c.opening_time is not null then offset_min:=floor(extract(epoch from(local_start::time-c.opening_time))/60)::integer; if offset_min<0 or c.slot_minutes<=0 or mod(offset_min,c.slot_minutes)<>0 then raise exception 'Select a valid time slot'; end if; end if;
  if schedule_count>0 and not exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from local_start)::smallint and s.is_available and local_start::time>=s.start_time and local_start::time<s.end_time and s.slot_minutes>0 and mod(floor(extract(epoch from(local_start::time-s.start_time))/60)::integer,s.slot_minutes)=0) then raise exception 'Clinic is not available at the selected time'; end if;
  perform pg_advisory_xact_lock(hashtext(c.id::text||local_start::text));
  if exists(select 1 from public.appointments a where a.clinic_id=c.id and a.starts_at=(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')) and a.status in ('pending','confirmed')) then raise exception 'This slot was just booked. Select another available slot.'; end if;
 end if;
 consultation_amount:=coalesce(c.consultation_fee_paise,0);
 platform_fee:=coalesce(c.platform_fee_override_paise,public.resolve_platform_fee(d.id,consultation_amount,public.get_public_booking_fee()));
 total:=consultation_amount+platform_fee;
 select id into pat_id from public.patients where phone=p_patient_phone order by created_at desc limit 1;
 if pat_id is null then insert into public.patients(full_name,phone,status) values(trim(p_patient_name),p_patient_phone,'active') returning id into pat_id;
 else update public.patients set full_name=trim(p_patient_name),updated_at=now() where id=pat_id; end if;
 insert into public.appointments as ap(patient_id,doctor_id,clinic_id,starts_at,status,consultation_fee_paise,booking_fee_paise,patient_note,patient_name_snapshot,patient_phone_snapshot,payment_required,source,service_date)
 values(pat_id,d.id,c.id,(local_start at time zone coalesce(c.timezone,'Asia/Kolkata')),'pending',consultation_amount,platform_fee,nullif(trim(p_patient_note),''),trim(p_patient_name),p_patient_phone,true,'qr',service_day)
 returning ap.id,ap.booking_code into ap_id,code;
 insert into public.payments(appointment_id,doctor_id,patient_id,purpose,amount_paise,status,provider,metadata)
 values(ap_id,d.id,pat_id,'booking_fee',total,'pending','cashfree',jsonb_build_object('clinic_id',c.id,'booking_code',code,'booking_mode',c.booking_mode,'service_date',service_day,'consultation_fee_paise',consultation_amount,'platform_fee_paise',platform_fee,'platform_fee_mode',case when c.platform_fee_override_paise is not null then 'clinic_fixed' when consultation_amount>0 then 'percentage' else 'fixed' end))
 returning id into pay_id;
 return query select ap_id,code,pay_id,total,d.id,c.id;
end $$;

create unique index if not exists appointments_clinic_service_date_token_uidx
 on public.appointments(clinic_id,service_date,token_number)
 where clinic_id is not null and service_date is not null and token_number is not null;
