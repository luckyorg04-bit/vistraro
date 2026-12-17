create or replace function public.get_public_business_booking_status(p_booking_code text)
returns table(booking_code text,business_name text,location_name text,token_number integer,booking_status text,payment_status text,amount_paise integer,starts_at timestamptz)
language sql stable security definer set search_path=''
as $$
 select b.booking_code,a.display_name,l.name,b.token_number,b.status,b.payment_status,b.amount_paise,b.starts_at
 from public.business_bookings b join public.business_accounts a on a.id=b.business_account_id join public.business_locations l on l.id=b.business_location_id
 where b.booking_code=p_booking_code limit 1
$$;
grant execute on function public.get_public_business_booking_status(text) to anon,authenticated;
