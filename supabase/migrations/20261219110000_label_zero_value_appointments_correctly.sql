create or replace function public.confirm_cashfree_payment(p_order_id text,p_payment_id text,p_amount numeric,p_currency text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  pay public.payments%rowtype;
  ap public.appointments%rowtype;
  clinic public.clinics%rowtype;
  next_token integer;
  day_date date;
  v_is_free boolean := false;
begin
  select * into pay from public.payments where provider_order_id=p_order_id for update;
  if not found then raise exception 'Payment order not found'; end if;
  if upper(coalesce(p_currency,''))<>pay.currency or round(coalesce(p_amount,0)*100)::bigint<>pay.amount_paise then raise exception 'Payment amount or currency mismatch'; end if;
  if pay.status='paid' then select * into ap from public.appointments where id=pay.appointment_id; return jsonb_build_object('already_paid',true,'appointment_id',ap.id,'token_number',ap.token_number); end if;
  v_is_free := coalesce((pay.metadata->>'free_booking')::boolean,false);
  select * into ap from public.appointments where id=pay.appointment_id for update;
  if not found then raise exception 'Appointment not found'; end if;
  select * into clinic from public.clinics where id=ap.clinic_id;
  day_date := (ap.starts_at at time zone coalesce(clinic.timezone,'Asia/Kolkata'))::date;
  insert into public.clinic_daily_token_state(clinic_id,doctor_id,service_date) values(ap.clinic_id,ap.doctor_id,day_date) on conflict do nothing;
  perform 1 from public.clinic_daily_token_state where clinic_id=ap.clinic_id and service_date=day_date for update;
  select last_token+1 into next_token from public.clinic_daily_token_state where clinic_id=ap.clinic_id and service_date=day_date;
  update public.clinic_daily_token_state set last_token=next_token,updated_at=now() where clinic_id=ap.clinic_id and service_date=day_date;
  update public.payments set status='paid',provider_payment_id=p_payment_id,provider_order_status=case when v_is_free then 'NO_PAYMENT_REQUIRED' else 'PAID' end,paid_at=now(),updated_at=now() where id=pay.id;
  update public.appointments set status='confirmed',token_number=next_token,service_date=day_date,updated_at=now() where id=ap.id;
  if day_date=(now() at time zone coalesce(clinic.timezone,'Asia/Kolkata'))::date then
    insert into public.clinic_token_state(clinic_id,doctor_id,current_token,last_token,is_accepting) values(ap.clinic_id,ap.doctor_id,0,next_token,true)
    on conflict(clinic_id) do update set last_token=greatest(public.clinic_token_state.last_token,excluded.last_token),updated_at=now();
  end if;
  insert into public.doctor_notifications(doctor_id,title,body,category,data)
  values(ap.doctor_id,case when v_is_free then 'New free appointment' else 'New paid appointment' end,
    coalesce(ap.patient_name_snapshot,'Patient')||' booked token #'||next_token,'booking',
    jsonb_build_object('appointment_id',ap.id,'token_number',next_token,'service_date',day_date,'free_booking',v_is_free));
  return jsonb_build_object('already_paid',false,'appointment_id',ap.id,'token_number',next_token,'service_date',day_date,'free_booking',v_is_free);
end;
$function$;
