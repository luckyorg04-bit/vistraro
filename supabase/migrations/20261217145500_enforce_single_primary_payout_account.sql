create unique index if not exists business_one_primary_payout_per_account on public.business_payout_accounts(business_account_id) where is_primary=true;
drop policy if exists "payout account owner update pending" on public.business_payout_accounts;
drop policy if exists "business owner may switch payout primary" on public.business_payout_accounts;
create policy "business owner may switch payout primary" on public.business_payout_accounts for update to authenticated using(coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false and exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid()))) with check(coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false and exists(select 1 from public.business_accounts a where a.id=business_account_id and a.owner_auth_user_id=(select auth.uid())));
create or replace function public.protect_payout_verification_fields()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if (select public.is_vistraro_super_admin()) then return new; end if;
 if tg_op='INSERT' then
  new.verification_status:='pending';new.reviewed_by:=null;new.reviewed_at:=null;new.review_note:=null;
 else
  if new.verification_status is distinct from old.verification_status or new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at or new.review_note is distinct from old.review_note then
   raise exception 'Only Vistraro Admin can verify payout accounts';
  end if;
  if old.verification_status='approved' and (new.payout_method is distinct from old.payout_method or new.upi_vpa is distinct from old.upi_vpa or new.account_holder_name is distinct from old.account_holder_name or new.bank_account_number is distinct from old.bank_account_number or new.ifsc_code is distinct from old.ifsc_code or new.bank_name is distinct from old.bank_name or new.business_account_id is distinct from old.business_account_id) then
   raise exception 'Approved payout details cannot be edited. Submit a new payout account.';
  end if;
 end if;
 return new;
end $$;
