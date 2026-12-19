-- Doctors may edit their professional profile and consultation fee, but not approval, ownership, payout-provider or platform-controlled fields.
create or replace function public.protect_doctor_admin_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_vistraro_super_admin() then
    if tg_op = 'UPDATE' then
      new.id := old.id;
      new.auth_user_id := old.auth_user_id;
      new.created_at := old.created_at;
      new.booking_fee_paise := old.booking_fee_paise;
      new.profile_completed := old.profile_completed;
      new.rejection_reason := old.rejection_reason;
      new.cashfree_vendor_id := old.cashfree_vendor_id;
      new.cashfree_vendor_status := old.cashfree_vendor_status;
      new.cashfree_vendor_upi_masked := old.cashfree_vendor_upi_masked;
      new.cashfree_vendor_schedule_id := old.cashfree_vendor_schedule_id;
      new.cashfree_vendor_updated_at := old.cashfree_vendor_updated_at;
    else
      new.id := coalesce(new.id,gen_random_uuid());
      new.auth_user_id := auth.uid();
      new.created_at := coalesce(new.created_at,now());
      new.booking_fee_paise := 500;
      new.rejection_reason := null;
      new.cashfree_vendor_id := null;
      new.cashfree_vendor_status := 'not_started';
      new.cashfree_vendor_upi_masked := null;
      new.cashfree_vendor_schedule_id := 1;
      new.cashfree_vendor_updated_at := null;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists doctors_protect_admin_fields on public.doctors;
create trigger doctors_protect_admin_fields
before insert or update on public.doctors
for each row execute function public.protect_doctor_admin_fields();

-- Doctors can edit clinic operating details and consultation fees, but not ownership, activation, QR identity or Admin fee overrides.
create or replace function public.protect_clinic_admin_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_vistraro_super_admin() then
    if tg_op = 'UPDATE' then
      new.id := old.id;
      new.doctor_id := old.doctor_id;
      new.is_active := old.is_active;
      new.created_at := old.created_at;
      new.booking_fee_paise := old.booking_fee_paise;
      new.qr_slug := old.qr_slug;
      new.platform_fee_override_paise := old.platform_fee_override_paise;
    else
      new.booking_fee_paise := 500;
      new.platform_fee_override_paise := null;
    end if;
    new.payment_collection_mode := 'platform';
  end if;
  return new;
end;
$function$;

drop trigger if exists clinics_force_platform_payment_collection_mode on public.clinics;
drop function if exists public.force_vistraro_platform_payment_collection_mode();
drop trigger if exists clinics_protect_admin_fields on public.clinics;
create trigger clinics_protect_admin_fields
before insert or update on public.clinics
for each row execute function public.protect_clinic_admin_fields();
