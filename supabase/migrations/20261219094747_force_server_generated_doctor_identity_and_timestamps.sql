create or replace function public.protect_doctor_admin_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.is_vistraro_super_admin() then
    if tg_op='UPDATE' then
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
      new.id := gen_random_uuid();
      new.auth_user_id := auth.uid();
      new.created_at := now();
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
