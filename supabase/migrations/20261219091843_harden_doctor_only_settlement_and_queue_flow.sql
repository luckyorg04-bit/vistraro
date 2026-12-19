-- Prevent duplicate Admin alerts: the AFTER INSERT trigger is the single notification source.
create or replace function public.request_doctor_settlement()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_doctor public.doctors%rowtype;
  v_payout public.doctor_settlement_preferences%rowtype;
  v_available bigint;
  v_request public.doctor_settlement_requests%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_doctor from public.doctors where auth_user_id=auth.uid() for update;
  if not found or v_doctor.status not in ('active','verified') then raise exception 'Doctor account is not approved'; end if;
  select * into v_payout from public.doctor_settlement_preferences where doctor_id=v_doctor.id;
  if not found or not v_payout.terms_accepted or v_payout.terms_accepted_at is null then raise exception 'Complete payout KYC and accept the settlement terms first'; end if;
  if upper(coalesce(v_payout.pan_number,'')) !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'A valid PAN is required for payout KYC'; end if;
  if v_payout.payout_method='upi' then
    if coalesce(v_payout.payout_upi_vpa,'') !~ '^[A-Za-z0-9._-]{1,50}@[A-Za-z0-9.-]{2,50}$' then raise exception 'A valid UPI ID is required'; end if;
  elsif v_payout.payout_method='bank' then
    if coalesce(trim(v_payout.account_holder_name),'')='' or coalesce(v_payout.bank_account_number,'') !~ '^[0-9]{8,24}$' or upper(coalesce(v_payout.ifsc_code,'')) !~ '^[A-Z]{4}0[A-Z0-9]{6}$' or coalesce(trim(v_payout.bank_name),'')='' then raise exception 'Complete valid bank account details are required'; end if;
  else raise exception 'Choose a valid payout account type'; end if;
  select coalesce(sum(case when entry_type in ('consultation_credit','adjustment_credit') then amount_paise else -amount_paise end),0) into v_available from public.doctor_wallet_ledger where doctor_id=v_doctor.id;
  select v_available - coalesce(sum(amount_paise),0) into v_available from public.doctor_settlement_requests where doctor_id=v_doctor.id and status in ('requested','processing');
  if coalesce(v_available,0)<=0 then raise exception 'No available balance to settle'; end if;
  insert into public.doctor_settlement_requests(doctor_id,amount_paise,payout_details_snapshot)
  values(v_doctor.id,v_available,jsonb_build_object('payout_method',v_payout.payout_method,'upi_vpa',v_payout.payout_upi_vpa,'account_holder_name',v_payout.account_holder_name,'bank_account_number',v_payout.bank_account_number,'ifsc_code',v_payout.ifsc_code,'bank_name',v_payout.bank_name,'pan_number',v_payout.pan_number))
  returning * into v_request;
  -- doctor_settlement_requested_admin_alert creates one urgent alert per Admin.
  return jsonb_build_object('request_id',v_request.id,'amount_paise',v_request.amount_paise,'status',v_request.status);
end;
$function$;

-- Trigger functions are invoked by their owning table triggers, never as client RPCs.
revoke execute on function public.notify_business_account_created() from public, anon, authenticated;
revoke execute on function public.notify_payout_account_submitted() from public, anon, authenticated;
revoke execute on function public.notify_business_document_submitted() from public, anon, authenticated;
revoke execute on function public.protect_payout_verification_fields() from public, anon, authenticated;
revoke execute on function public.protect_business_verification_fields() from public, anon, authenticated;
revoke execute on function public.protect_business_document_review_fields() from public, anon, authenticated;
revoke execute on function public.credit_doctor_wallet_on_payment() from public, anon, authenticated;
revoke execute on function public.notify_doctor_settlement_requested() from public, anon, authenticated;
revoke execute on function public.notify_settlement_requested() from public, anon, authenticated;

-- Vistraro is operating as a doctor-only platform; disable retired business public RPC endpoints.
revoke execute on function public.create_public_business_booking(text,text,text,timestamp with time zone) from public, anon, authenticated;
revoke execute on function public.get_public_business_location(text) from public, anon, authenticated;
revoke execute on function public.get_public_business_booking_status(text) from public, anon, authenticated;
revoke execute on function public.request_business_settlement(uuid) from public, anon, authenticated;
revoke execute on function public.is_business_member(uuid) from public, anon;

-- Remove retired public directory policies for business-only tables.
drop policy if exists "active categories are public" on public.business_categories;
drop policy if exists "public reads active locations" on public.business_locations;
drop policy if exists "public read active business locations" on public.business_locations;
