create or replace function public.confirm_business_cashfree_payment(p_order_id text,p_payment_id text,p_amount_paise bigint,p_currency text)
returns table(booking_code text,was_already_paid boolean)
language plpgsql security definer set search_path=''
as $$
declare p public.business_payments%rowtype; b public.business_bookings%rowtype; owner uuid; was_paid boolean;
begin
 if p_currency<>'INR' then raise exception 'Unsupported payment currency';end if;
 select * into p from public.business_payments where provider_order_id=p_order_id for update;
 if not found then raise exception 'Business payment order not found';end if;
 if p.amount_paise<>p_amount_paise then raise exception 'Business payment amount mismatch';end if;
 select * into b from public.business_bookings where id=p.booking_id for update;
 if not found then raise exception 'Business booking not found';end if;
 was_paid:=p.status='paid';
 if not was_paid then
  update public.business_payments set status='paid',provider_payment_id=p_payment_id,updated_at=now() where id=p.id;
  update public.business_bookings set status='confirmed',payment_status='paid',updated_at=now() where id=b.id;
  insert into public.business_wallet_ledger(business_account_id,business_location_id,payment_id,entry_type,gross_amount_paise,platform_fee_paise,net_amount_paise,description,metadata)
  values(b.business_account_id,b.business_location_id,p.id,'booking_credit',p.amount_paise,b.platform_fee_paise,greatest(0,p.amount_paise-b.platform_fee_paise),'Paid booking '||b.booking_code,jsonb_build_object('provider','cashfree','provider_order_id',p_order_id,'provider_payment_id',p_payment_id))
  on conflict(payment_id) where payment_id is not null do nothing;
  select owner_auth_user_id into owner from public.business_accounts where id=b.business_account_id;
  if owner is not null then insert into public.platform_notifications(recipient_user_id,recipient_role,business_account_id,title,body,category,data)
  values(owner,'business_user',b.business_account_id,'New paid booking','Payment received for booking '||b.booking_code||'. Your wallet has been updated.','booking_payment',jsonb_build_object('booking_id',b.id,'booking_code',b.booking_code));end if;
 end if;
 return query select b.booking_code,was_paid;
end $$;
revoke all on function public.confirm_business_cashfree_payment(text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.confirm_business_cashfree_payment(text,text,bigint,text) to service_role;
