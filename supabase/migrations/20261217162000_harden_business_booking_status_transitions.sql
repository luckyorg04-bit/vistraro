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
  v_current_status text;
  v_payment_status text;
  v_amount integer;
  v_result jsonb;
begin
  if p_status not in ('confirmed', 'completed', 'cancelled', 'no_show') then
    raise exception 'Unsupported booking status';
  end if;

  select a.owner_auth_user_id, b.status, b.payment_status, b.amount_paise
    into v_owner, v_current_status, v_payment_status, v_amount
    from public.business_bookings b
    join public.business_accounts a on a.id = b.business_account_id
   where b.id = p_booking_id
   for update of b;

  if v_owner is null or (v_owner <> auth.uid() and not public.is_vistraro_super_admin()) then
    raise exception 'Not authorized to manage this booking';
  end if;

  if p_status in ('confirmed', 'completed', 'no_show')
     and coalesce(v_payment_status, 'pending') <> 'paid'
     and coalesce(v_amount, 0) > 0 then
    raise exception 'Payment must be verified before confirming this booking';
  end if;

  if p_status = 'confirmed' and v_current_status <> 'pending' then
    raise exception 'Only pending bookings can be confirmed';
  end if;
  if p_status in ('completed', 'no_show') and v_current_status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be completed or marked no-show';
  end if;
  if p_status = 'cancelled' and v_current_status in ('completed', 'cancelled') then
    raise exception 'This booking can no longer be cancelled';
  end if;

  update public.business_bookings
     set status = p_status,
         updated_at = now()
   where id = p_booking_id
   returning to_jsonb(business_bookings.*) into v_result;

  return v_result;
end;
$$;
