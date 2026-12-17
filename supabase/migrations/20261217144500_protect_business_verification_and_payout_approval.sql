create or replace function public.protect_business_verification_fields()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if (select public.is_vistraro_super_admin()) then return new; end if;
 if tg_op='INSERT' then
  new.verification_status:='pending';
  new.approved_by:=null;
  new.approved_at:=null;
  new.rejection_reason:=null;
 else
  if new.verification_status is distinct from old.verification_status or new.account_status is distinct from old.account_status or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at or new.rejection_reason is distinct from old.rejection_reason then
   raise exception 'Only Vistraro Admin can change business verification status';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists protect_business_verification_fields on public.business_accounts;
create trigger protect_business_verification_fields before insert or update on public.business_accounts for each row execute function public.protect_business_verification_fields();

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
 end if;
 return new;
end $$;
drop trigger if exists protect_payout_verification_fields on public.business_payout_accounts;
create trigger protect_payout_verification_fields before insert or update on public.business_payout_accounts for each row execute function public.protect_payout_verification_fields();

create or replace function public.protect_business_document_review_fields()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if (select public.is_vistraro_super_admin()) then return new; end if;
 if tg_op='INSERT' then
  new.review_status:='pending';new.reviewed_by:=null;new.reviewed_at:=null;new.review_note:=null;
 else
  if new.review_status is distinct from old.review_status or new.reviewed_by is distinct from old.reviewed_by or new.reviewed_at is distinct from old.reviewed_at or new.review_note is distinct from old.review_note then
   raise exception 'Only Vistraro Admin can review business documents';
  end if;
 end if;
 return new;
end $$;
drop trigger if exists protect_business_document_review_fields on public.business_documents;
create trigger protect_business_document_review_fields before insert or update on public.business_documents for each row execute function public.protect_business_document_review_fields();
