-- Enforce payout KYC server-side so direct REST calls cannot bypass registration validation.
create or replace function public.request_doctor_settlement()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_doctor public.doctors%rowtype;
  v_payout public.doctor_settlement_preferences%rowtype;
  v_available bigint;
  v_request public.doctor_settlement_requests%rowtype;
  v_admin record;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_doctor from public.doctors where auth_user_id=auth.uid() for update;
  if not found or v_doctor.status not in ('active','verified') then raise exception 'Doctor account is not approved'; end if;
  select * into v_payout from public.doctor_settlement_preferences where doctor_id=v_doctor.id;
  if not found or not v_payout.terms_accepted or v_payout.terms_accepted_at is null then
    raise exception 'Complete payout KYC and accept the settlement terms first';
  end if;
  if upper(coalesce(v_payout.pan_number,'')) !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then
    raise exception 'A valid PAN is required for payout KYC';
  end if;
  if v_payout.payout_method='upi' then
    if coalesce(v_payout.payout_upi_vpa,'') !~ '^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$' then
      raise exception 'A valid UPI ID is required';
    end if;
  elsif v_payout.payout_method='bank' then
    if coalesce(trim(v_payout.account_holder_name),'')='' or
       coalesce(v_payout.bank_account_number,'') !~ '^[0-9]{8,24}$' or
       upper(coalesce(v_payout.ifsc_code,'')) !~ '^[A-Z]{4}0[A-Z0-9]{6}$' or
       coalesce(trim(v_payout.bank_name),'')='' then
      raise exception 'Complete valid bank account details are required';
    end if;
  else
    raise exception 'Choose a valid payout account type';
  end if;
  select coalesce(sum(case when entry_type in ('consultation_credit','adjustment_credit') then amount_paise else -amount_paise end),0)
  into v_available from public.doctor_wallet_ledger where doctor_id=v_doctor.id;
  select v_available - coalesce(sum(amount_paise),0) into v_available
  from public.doctor_settlement_requests where doctor_id=v_doctor.id and status in ('requested','processing');
  if coalesce(v_available,0)<=0 then raise exception 'No available balance to settle'; end if;
  insert into public.doctor_settlement_requests(doctor_id,amount_paise,payout_details_snapshot)
  values(v_doctor.id,v_available,jsonb_build_object(
    'payout_method',v_payout.payout_method,
    'upi_vpa',v_payout.payout_upi_vpa,
    'account_holder_name',v_payout.account_holder_name,
    'bank_account_number',v_payout.bank_account_number,
    'ifsc_code',v_payout.ifsc_code,
    'bank_name',v_payout.bank_name,
    'pan_number',v_payout.pan_number
  )) returning * into v_request;
  for v_admin in select user_id from public.admin_users loop
    insert into public.platform_notifications(recipient_user_id,recipient_role,title,body,category,data)
    values(v_admin.user_id,'admin','URGENT: Doctor settlement requested',
      v_doctor.full_name||' requested a manual settlement of ₹'||to_char(v_available/100.0,'FM999999990.00'),
      'settlement',jsonb_build_object('settlement_request_id',v_request.id,'doctor_id',v_doctor.id,'amount_paise',v_available));
  end loop;
  return jsonb_build_object('request_id',v_request.id,'amount_paise',v_request.amount_paise,'status',v_request.status);
end;
$$;
revoke all on function public.request_doctor_settlement() from public,anon;
grant execute on function public.request_doctor_settlement() to authenticated;
