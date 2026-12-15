-- Global Vistraro booking fee. Default: ₹5 (500 paise).
-- Fee is controlled by Super Admin and added separately to the doctor's consultation fee.

create table if not exists public.platform_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;

insert into public.platform_settings(setting_key, setting_value)
values ('booking_fee_paise', '500'::jsonb)
on conflict (setting_key) do nothing;

create or replace function public.get_public_booking_fee()
returns integer language sql stable security definer set search_path = ''
as $$
  select coalesce((setting_value #>> '{}')::integer, 500)
  from public.platform_settings where setting_key = 'booking_fee_paise' limit 1
$$;
grant execute on function public.get_public_booking_fee() to anon, authenticated;

create or replace function public.get_admin_booking_fee()
returns integer language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_vistraro_super_admin() is not true then
    raise exception 'Super Admin access required';
  end if;
  return public.get_public_booking_fee();
end
$$;
revoke all on function public.get_admin_booking_fee() from public, anon;
grant execute on function public.get_admin_booking_fee() to authenticated;

create or replace function public.admin_set_booking_fee(p_fee_paise integer)
returns integer language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.is_vistraro_super_admin() is not true then
    raise exception 'Super Admin access required';
  end if;
  if p_fee_paise is null or p_fee_paise < 0 or p_fee_paise > 100000 then
    raise exception 'Platform booking fee must be between ₹0 and ₹1,000';
  end if;
  insert into public.platform_settings(setting_key, setting_value, updated_at)
  values ('booking_fee_paise', to_jsonb(p_fee_paise), now())
  on conflict (setting_key) do update set setting_value = excluded.setting_value, updated_at = now();
  return p_fee_paise;
end
$$;
revoke all on function public.admin_set_booking_fee(integer) from public, anon;
grant execute on function public.admin_set_booking_fee(integer) to authenticated;

create or replace function public.get_public_clinic(p_slug text)
returns table(clinic_id uuid, clinic_name text, doctor_id uuid, doctor_name text, specialty text,
  city text, address text, consultation_fee_paise integer, booking_fee_paise integer,
  opening_time time, closing_time time, slot_minutes integer, timezone text, consultation_mode text)
language sql stable security definer set search_path = ''
as $$
  select c.id,c.name,d.id,d.full_name,d.specialty,c.city,c.address,c.consultation_fee_paise,
    public.get_public_booking_fee(),c.opening_time,c.closing_time,c.slot_minutes,c.timezone,c.consultation_mode
  from public.clinics c join public.doctors d on d.id=c.doctor_id
  where c.qr_slug=p_slug and c.is_active=true and c.booking_enabled=true
    and d.status in ('active','verified') limit 1
$$;
grant execute on function public.get_public_clinic(text) to anon, authenticated;

create or replace function public.create_public_booking(
  p_slug text,p_patient_name text,p_patient_phone text,p_starts_at timestamptz,p_patient_note text default null
)
returns table(appointment_id uuid,booking_code text,payment_id uuid,amount_paise integer,doctor_id uuid,clinic_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  c public.clinics%rowtype; d public.doctors%rowtype; pat_id uuid; ap_id uuid; pay_id uuid;
  code text; total integer; platform_fee integer; local_start timestamp;
  slot_offset integer; schedule_count integer;
begin
  if length(trim(coalesce(p_patient_name,''))) < 2 or length(trim(coalesce(p_patient_name,''))) > 100 then raise exception 'Enter a valid patient name'; end if;
  if p_patient_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian mobile number'; end if;
  if p_starts_at < now() - interval '1 minute' or p_starts_at > now() + interval '90 days' then raise exception 'Choose a valid appointment time within the next 90 days'; end if;
  select * into c from public.clinics where qr_slug=p_slug and is_active=true and booking_enabled=true;
  if not found then raise exception 'Clinic booking is unavailable'; end if;
  select * into d from public.doctors where id=c.doctor_id and status in ('active','verified');
  if not found then raise exception 'Doctor is not accepting bookings'; end if;
  local_start := p_starts_at at time zone coalesce(c.timezone,'Asia/Kolkata');
  if c.opening_time is not null and local_start::time < c.opening_time then raise exception 'Selected time is before clinic opening'; end if;
  if c.closing_time is not null and local_start::time >= c.closing_time then raise exception 'Selected time is after clinic closing'; end if;
  if c.opening_time is not null then
    slot_offset := floor(extract(epoch from (local_start::time-c.opening_time))/60)::integer;
    if slot_offset < 0 or mod(slot_offset,coalesce(c.slot_minutes,15)) <> 0 then raise exception 'Select a valid clinic time slot'; end if;
  end if;
  if exists(select 1 from public.doctor_holidays h where h.clinic_id=c.id and h.holiday_date=local_start::date) then raise exception 'Clinic is closed on the selected date'; end if;
  select count(*) into schedule_count from public.doctor_schedules s where s.clinic_id=c.id;
  if schedule_count > 0 and not exists(
    select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.weekday=extract(dow from local_start)::smallint
      and s.is_available=true and local_start::time>=s.start_time and local_start::time<s.end_time
      and mod(floor(extract(epoch from (local_start::time-s.start_time))/60)::integer,s.slot_minutes)=0
  ) then raise exception 'Doctor is not available at the selected time'; end if;
  platform_fee := public.get_public_booking_fee();
  total := coalesce(c.consultation_fee_paise,0) + platform_fee;
  select id into pat_id from public.patients where phone=p_patient_phone order by created_at desc limit 1;
  if pat_id is null then insert into public.patients(full_name,phone,status) values(trim(p_patient_name),p_patient_phone,'active') returning id into pat_id;
  else update public.patients set full_name=trim(p_patient_name),updated_at=now() where id=pat_id; end if;
  insert into public.appointments(patient_id,doctor_id,clinic_id,starts_at,status,consultation_fee_paise,booking_fee_paise,
    patient_note,patient_name_snapshot,patient_phone_snapshot,payment_required,source)
  values(pat_id,d.id,c.id,p_starts_at,'pending',coalesce(c.consultation_fee_paise,0),platform_fee,
    nullif(trim(p_patient_note),''),trim(p_patient_name),p_patient_phone,true,'qr')
  returning id,booking_code into ap_id,code;
  insert into public.payments(appointment_id,doctor_id,patient_id,purpose,amount_paise,status,provider,metadata)
  values(ap_id,d.id,pat_id,'booking_fee',total,'pending','cashfree',
    jsonb_build_object('clinic_id',c.id,'booking_code',code,'consultation_fee_paise',coalesce(c.consultation_fee_paise,0),'platform_fee_paise',platform_fee))
  returning id into pay_id;
  return query select ap_id,code,pay_id,total,d.id,c.id;
end
$$;
grant execute on function public.create_public_booking(text,text,text,timestamptz,text) to anon, authenticated;
