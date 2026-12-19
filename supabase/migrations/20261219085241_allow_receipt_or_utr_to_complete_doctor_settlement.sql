create or replace function public.admin_process_doctor_settlement(
  p_request_id uuid,
  p_status text,
  p_payment_reference text default null,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_request public.doctor_settlement_requests%rowtype;
  v_receipt_note text;
begin
  if not public.is_vistraro_super_admin() then raise exception 'Super Admin access required'; end if;
  if p_status not in ('processing','paid','rejected') then raise exception 'Invalid settlement status'; end if;
  select * into v_request from public.doctor_settlement_requests where id=p_request_id for update;
  if not found then raise exception 'Settlement request not found'; end if;
  if v_request.status in ('paid','rejected') then
    if v_request.status=p_status then return jsonb_build_object('id',v_request.id,'status',v_request.status); end if;
    raise exception 'Settlement request is already closed';
  end if;
  if p_status='paid'
     and coalesce(trim(p_payment_reference),'')=''
     and coalesce(trim(v_request.receipt_path),'')='' then
    raise exception 'Enter a UTR or upload the payment receipt before marking paid';
  end if;
  update public.doctor_settlement_requests
  set status=p_status,
      payment_reference=coalesce(nullif(trim(p_payment_reference),''),payment_reference),
      admin_note=coalesce(nullif(trim(p_admin_note),''),admin_note),
      reviewed_by=auth.uid(),
      reviewed_at=now(),
      processed_at=case when p_status='paid' then now() else processed_at end,
      updated_at=now()
  where id=p_request_id returning * into v_request;
  if p_status='paid' then
    insert into public.doctor_wallet_ledger(doctor_id,settlement_request_id,entry_type,amount_paise,description)
    values(v_request.doctor_id,v_request.id,'settlement_debit',v_request.amount_paise,'Manual doctor settlement paid')
    on conflict do nothing;
    v_receipt_note := case
      when coalesce(trim(v_request.payment_reference),'')<>'' then ' UTR / reference: '||trim(v_request.payment_reference)
      else ' Payment receipt is available in your settlement history.'
    end;
    insert into public.doctor_notifications(doctor_id,title,body,category,data)
    values(
      v_request.doctor_id,
      'Settlement successful',
      'Your payout of ₹'||to_char(v_request.amount_paise/100.0,'FM999999990.00')||' has been successfully transferred.'||v_receipt_note,
      'settlement_success',
      jsonb_build_object('settlement_request_id',v_request.id,'amount_paise',v_request.amount_paise,
                         'payment_reference',coalesce(v_request.payment_reference,''),'receipt_path',v_request.receipt_path)
    );
  end if;
  update public.platform_notifications set read_at=now()
  where category='doctor_settlement' and data->>'settlement_request_id'=p_request_id::text;
  return jsonb_build_object('id',v_request.id,'status',v_request.status,'amount_paise',v_request.amount_paise);
end;
$function$;
