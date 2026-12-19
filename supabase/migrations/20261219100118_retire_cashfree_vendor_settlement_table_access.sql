revoke all privileges on table public.cashfree_vendor_settlements from anon, authenticated;
drop policy if exists "super admin reads cashfree vendor settlements" on public.cashfree_vendor_settlements;
