create or replace function public.protect_doctor_appointment_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  -- Trusted Admin and SECURITY DEFINER server workflows may update full appointment state.
  if current_user in ('postgres','service_role') or public.is_vistraro_super_admin() then return new; end if;
  new.id := old.id;
  new.booking_code := old.booking_code;
  new.patient_id := old.patient_id;
  new.doctor_id := old.doctor_id;
  new.clinic_id := old.clinic_id;
  new.starts_at := old.starts_at;
  new.token_number := old.token_number;
  new.consultation_fee_paise := old.consultation_fee_paise;
  new.booking_fee_paise := old.booking_fee_paise;
  new.payment_required := old.payment_required;
  new.source := old.source;
  new.service_date := old.service_date;
  new.patient_name_snapshot := old.patient_name_snapshot;
  new.patient_phone_snapshot := old.patient_phone_snapshot;
  new.patient_note := old.patient_note;
  new.created_at := old.created_at;
  if new.status is distinct from old.status then
    if old.status='confirmed' and new.status in ('completed','cancelled','no_show') then null;
    elsif old.status='pending' and new.status='cancelled' then null;
    else raise exception 'This appointment status can only be changed by the queue or Admin'; end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists appointments_protect_doctor_fields on public.appointments;
create trigger appointments_protect_doctor_fields
before update on public.appointments
for each row execute function public.protect_doctor_appointment_fields();
