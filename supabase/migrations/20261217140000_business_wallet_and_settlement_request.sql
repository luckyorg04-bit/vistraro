alter table public.business_wallet_ledger enable row level security;
drop policy if exists "business owner reads wallet ledger" on public.business_wallet_ledger;
create policy "business owner reads wallet ledger" on public.business_wallet_ledger for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and (a.owner_auth_user_id=(select auth.uid()) or exists(select 1 from public.business_members m where m.business_account_id=a.id and m.user_id=(select auth.uid()) and m.is_active))) or (select public.is_vistraro_super_admin()));
grant select on public.business_wallet_ledger to authenticated;
alter table public.business_settlement_requests enable row level security;
drop policy if exists "business owner reads settlement requests" on public.business_settlement_requests;
create policy "business owner reads settlement requests" on public.business_settlement_requests for select to authenticated using(exists(select 1 from public.business_accounts a where a.id=business_account_id and (a.owner_auth_user_id=(select auth.uid()) or (select public.is_vistraro_super_admin()))));
grant select on public.business_settlement_requests to authenticated;
create or replace function public.request_business_settlement(p_payout_account_id uuid)
returns table(request_id uuid,amount_paise bigint)
language plpgsql security definer set search_path=''
as $$
declare uid uuid; acct uuid; available bigint; payout public.business_payout_accounts%rowtype; req uuid;
begin
 uid:=auth.uid();if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in with a permanent account';end if;
 select id into acct from public.business_accounts where owner_auth_user_id=uid and verification_status='verified' and account_status='active' order by created_at limit 1;
 if acct is null then raise exception 'Your business profile must be approved before settlement';end if;
 select * into payout from public.business_payout_accounts where id=p_payout_account_id and business_account_id=acct and verification_status='verified' and is_primary limit 1;
 if not found then raise exception 'Select an approved payout account';end if;
 perform pg_advisory_xact_lock(hashtext(acct::text));
 select coalesce((select sum(net_amount_paise) from public.business_wallet_ledger where business_account_id=acct),0)
 -coalesce((select sum(amount_paise) from public.business_settlement_requests where business_account_id=acct and status in('requested','approved','processing','paid')),0)
 into available;
 if available<=0 then raise exception 'No available wallet balance for settlement';end if;
 insert into public.business_settlement_requests(business_account_id,payout_account_id,amount_paise,status,provider,metadata)
 values(acct,payout.id,available,'requested','cashfree',jsonb_build_object('requested_by',uid,'payout_method',payout.payout_method)) returning id into req;
 return query select req,available;
end $$;
grant execute on function public.request_business_settlement(uuid) to authenticated;
