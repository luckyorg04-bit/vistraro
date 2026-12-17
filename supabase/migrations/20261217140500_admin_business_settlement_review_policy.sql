drop policy if exists "admin reviews business settlements" on public.business_settlement_requests;
create policy "admin reviews business settlements" on public.business_settlement_requests for update to authenticated using((select public.is_vistraro_super_admin())) with check((select public.is_vistraro_super_admin()));
