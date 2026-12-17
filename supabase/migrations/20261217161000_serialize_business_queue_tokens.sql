create or replace function public.business_advance_queue(p_business_location_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account_id uuid;
  v_owner uuid;
  v_booking public.business_bookings%rowtype;
  v_next_token integer;
begin
  select l.business_account_id, a.owner_auth_user_id
    into v_account_id, v_owner
    from public.business_locations l
    join public.business_accounts a on a.id = l.business_account_id
   where l.id = p_business_location_id
     and l.is_active = true
     and l.booking_enabled = true;

  if v_account_id is null or (v_owner <> auth.uid() and not public.is_vistraro_super_admin()) then
    raise exception 'Not authorized to manage this location';
  end if;

  -- Serialize token allocation per location to prevent duplicate token numbers.
  perform pg_advisory_xact_lock(hashtextextended(p_business_location_id::text, 0));

  select *
    into v_booking
    from public.business_bookings
   where business_location_id = p_business_location_id
     and status = 'pending'
     and (payment_status = 'paid' or amount_paise = 0)
     and starts_at <= now() + interval '5 minutes'
   order by starts_at asc, created_at asc
   limit 1
   for update skip locked;

  if v_booking.id is null then
    raise exception 'No payable booking is ready to be called';
  end if;

  select coalesce(max(token_number), 0) + 1
    into v_next_token
    from public.business_bookings
   where business_location_id = p_business_location_id
     and starts_at::date = v_booking.starts_at::date;

  update public.business_bookings
     set status = 'confirmed',
         token_number = v_next_token,
         updated_at = now()
   where id = v_booking.id
   returning * into v_booking;

  return to_jsonb(v_booking);
end;
$$;
