-- Universal business booking operations: owner-authorized status changes and queue token assignment.
create or replace function public.business_set_booking_status(
  p_booking_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_result jsonb;
begin
  if p_status not in ('confirmed', 'completed', 'cancelled', 'no_show') then
    raise exception 'Unsupported booking status';
  end if;

  select a.owner_auth_user_id
    into v_owner
    from public.business_bookings b
    join public.business_accounts a on a.id = b.business_account_id
   where b.id = p_booking_id;

  if v_owner is null or (v_owner <> auth.uid() and not public.is_vistraro_super_admin()) then
    raise exception 'Not authorized to manage this booking';
  end if;

  update public.business_bookings
     set status = p_status,
         updated_at = now()
   where id = p_booking_id
   returning to_jsonb(business_bookings.*) into v_result;

  return v_result;
end;
$$;

create or replace function public.business_advance_queue(
  p_business_location_id uuid
)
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

  select *
    into v_booking
    from public.business_bookings
   where business_location_id = p_business_location_id
     and status = 'pending'
     and (payment_status = 'paid' or amount_paise = 0)
     and starts_at::date = current_date
   order by starts_at asc, created_at asc
   for update skip locked
   limit 1;

  if v_booking.id is null then
    raise exception 'No payable booking is waiting in today''s queue';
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

revoke all on function public.business_set_booking_status(uuid, text) from public, anon;
revoke all on function public.business_advance_queue(uuid) from public, anon;
grant execute on function public.business_set_booking_status(uuid, text) to authenticated;
grant execute on function public.business_advance_queue(uuid) to authenticated;
