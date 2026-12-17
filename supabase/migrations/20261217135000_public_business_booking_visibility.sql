create unique index if not exists business_wallet_ledger_payment_unique on public.business_wallet_ledger(payment_id) where payment_id is not null;
drop policy if exists "public read active business locations" on public.business_locations;
create policy "public read active business locations" on public.business_locations for select to anon,authenticated using(is_active=true and booking_enabled=true and exists(select 1 from public.business_accounts a where a.id=business_account_id and a.verification_status='verified' and a.account_status='active'));
