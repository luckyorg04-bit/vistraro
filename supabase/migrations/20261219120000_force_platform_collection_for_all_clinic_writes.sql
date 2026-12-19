create or replace function public.protect_clinic_admin_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_vistraro_super_admin() then
    if tg_op='UPDATE' then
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
  end if;
  new.payment_collection_mode := 'platform';
  return new;
end;
$function$;
