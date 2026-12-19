-- Initial administrator bootstrap is complete; prevent later users from invoking the one-time bootstrap RPC.
revoke execute on function public.bootstrap_vistraro_super_admin() from public, anon, authenticated;

-- Retired business queue operations are not part of the doctor-only Vistraro product.
revoke execute on function public.business_advance_queue(uuid) from public, anon, authenticated;
revoke execute on function public.business_set_booking_status(uuid,text) from public, anon, authenticated;
