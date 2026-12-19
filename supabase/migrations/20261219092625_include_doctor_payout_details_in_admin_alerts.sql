create or replace function public.notify_doctor_settlement_requested()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_doctor_name text;
  v_payout_summary text;
  v_admin record;
  v_admin_payout jsonb;
begin
  if tg_op = 'UPDATE' and old.status = 'requested' then return new; end if;
  if new.status <> 'requested' then return new; end if;
  select d.full_name into v_doctor_name from public.doctors d where d.id = new.doctor_id;
  if new.payout_details_snapshot->>'payout_method' = 'bank' then
    v_payout_summary := 'Bank: ' || coalesce(new.payout_details_snapshot->>'bank_name','') ||
      ' | Holder: ' || coalesce(new.payout_details_snapshot->>'account_holder_name','') ||
      ' | A/C: ' || coalesce(new.payout_details_snapshot->>'bank_account_number','') ||
      ' | IFSC: ' || coalesce(new.payout_details_snapshot->>'ifsc_code','');
    v_admin_payout := jsonb_strip_nulls(jsonb_build_object('payout_method','bank','bank_name',new.payout_details_snapshot->>'bank_name','account_holder_name',new.payout_details_snapshot->>'account_holder_name','bank_account_number',new.payout_details_snapshot->>'bank_account_number','ifsc_code',new.payout_details_snapshot->>'ifsc_code'));
  else
    v_payout_summary := 'UPI: ' || coalesce(new.payout_details_snapshot->>'upi_vpa','');
    v_admin_payout := jsonb_strip_nulls(jsonb_build_object('payout_method','upi','upi_vpa',new.payout_details_snapshot->>'upi_vpa'));
  end if;
  for v_admin in select au.user_id from public.admin_users au loop
    insert into public.platform_notifications(recipient_user_id,recipient_role,title,body,category,data,priority)
    values(v_admin.user_id,'admin','URGENT: Doctor settlement pending',
      coalesce(v_doctor_name,'A doctor') || ' requested settlement of ₹' ||
      to_char(new.amount_paise/100.0,'FM999999990.00') || '. Transfer manually. ' || v_payout_summary,
      'doctor_settlement',
      jsonb_build_object('settlement_request_id',new.id,'doctor_id',new.doctor_id,'amount_paise',new.amount_paise,'screen','settlements','payout_details',v_admin_payout),
      'urgent');
  end loop;
  return new;
end;
$function$;
