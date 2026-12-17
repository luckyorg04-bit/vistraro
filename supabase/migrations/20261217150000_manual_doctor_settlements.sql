-- Manual doctor settlements: all patient collections remain in the Vistraro Cashfree merchant account.
alter table public.clinics alter column payment_collection_mode set default 'platform';
update public.clinics set payment_collection_mode='platform' where payment_collection_mode <> 'platform';

alter table public.doctor_settlement_preferences
  alter column payout_upi_vpa drop not null,
  alter column settlement_mode set default 'platform_managed',
  add column if not exists payout_method text not null default 'upi' check (payout_method in ('upi','bank')),
  add column if not exists account_holder_name text,
  add column if not exists bank_account_number text,
  add column if not exists ifsc_code text,
  add column if not exists bank_name text,
  add column if not exists pan_number text,
  add column if not exists terms_version text,
  add column if not exists terms_accepted boolean not null default false,
  add column if not exists terms_accepted_at timestamptz;

update public.doctor_settlement_preferences
set settlement_mode='platform_managed'
where settlement_mode <> 'platform_managed';

create table if not exists public.doctor_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete restrict,
  payment_id uuid references public.payments(id) on delete restrict,
  settlement_request_id uuid,
  entry_type text not null check (entry_type in ('consultation_credit','settlement_debit','adjustment_credit','adjustment_debit')),
  amount_paise bigint not null check (amount_paise > 0),
  description text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists doctor_wallet_credit_once_idx
  on public.doctor_wallet_ledger(payment_id) where entry_type='consultation_credit' and payment_id is not null;
create unique index if not exists doctor_wallet_settlement_debit_once_idx
  on public.doctor_wallet_ledger(settlement_request_id) where entry_type='settlement_debit' and settlement_request_id is not null;
create unique index if not exists doctor_wallet_refund_once_idx
  on public.doctor_wallet_ledger(payment_id) where entry_type='adjustment_debit' and payment_id is not null;
create index if not exists doctor_wallet_ledger_doctor_created_idx
  on public.doctor_wallet_ledger(doctor_id,created_at desc);

create table if not exists public.doctor_settlement_requests (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  status text not null default 'requested' check (status in ('requested','processing','paid','rejected')),
  payout_details_snapshot jsonb not null default '{}'::jsonb,
  payment_reference text,
  admin_note text,
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists doctor_settlement_requests_status_idx
  on public.doctor_settlement_requests(status,requested_at desc);
create index if not exists doctor_settlement_requests_doctor_idx
  on public.doctor_settlement_requests(doctor_id,requested_at desc);

alter table public.doctor_wallet_ledger enable row level security;
alter table public.doctor_settlement_requests enable row level security;
revoke all on public.doctor_wallet_ledger,public.doctor_settlement_requests from anon,authenticated;
grant select on public.doctor_wallet_ledger,public.doctor_settlement_requests to authenticated;

drop policy if exists "doctor reads own wallet ledger" on public.doctor_wallet_ledger;
create policy "doctor reads own wallet ledger" on public.doctor_wallet_ledger
for select to authenticated using (exists(select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "super admin reads all doctor wallet ledger" on public.doctor_wallet_ledger;
create policy "super admin reads all doctor wallet ledger" on public.doctor_wallet_ledger
for select to authenticated using (public.is_vistraro_super_admin());

drop policy if exists "doctor reads own settlement requests" on public.doctor_settlement_requests;
create policy "doctor reads own settlement requests" on public.doctor_settlement_requests
for select to authenticated using (exists(select 1 from public.doctors d where d.id=doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "super admin reads all doctor settlement requests" on public.doctor_settlement_requests;
create policy "super admin reads all doctor settlement requests" on public.doctor_settlement_requests
for select to authenticated using (public.is_vistraro_super_admin());

create or replace function public.credit_doctor_wallet_on_payment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_doctor_id uuid; v_consultation_paise bigint;
begin
  if new.appointment_id is null then return new; end if;
  if tg_op='INSERT' then
    if new.status='paid' then
      select a.doctor_id,a.consultation_fee_paise into v_doctor_id,v_consultation_paise
      from public.appointments a where a.id=new.appointment_id;
      if v_doctor_id is not null and coalesce(v_consultation_paise,0)>0 then
        insert into public.doctor_wallet_ledger(doctor_id,payment_id,entry_type,amount_paise,description)
        values(v_doctor_id,new.id,'consultation_credit',v_consultation_paise,'Paid consultation booking')
        on conflict do nothing;
      end if;
    end if;
    return new;
  end if;
  if new.status='paid' and old.status is distinct from 'paid' then
    select a.doctor_id,a.consultation_fee_paise into v_doctor_id,v_consultation_paise
    from public.appointments a where a.id=new.appointment_id;
    if v_doctor_id is not null and coalesce(v_consultation_paise,0)>0 then
      insert into public.doctor_wallet_ledger(doctor_id,payment_id,entry_type,amount_paise,description)
      values(v_doctor_id,new.id,'consultation_credit',v_consultation_paise,'Paid consultation booking')
      on conflict do nothing;
    end if;
  elsif old.status='paid' and new.status='refunded' then
    select a.doctor_id,a.consultation_fee_paise into v_doctor_id,v_consultation_paise
    from public.appointments a where a.id=new.appointment_id;
    if v_doctor_id is not null and coalesce(v_consultation_paise,0)>0 then
      insert into public.doctor_wallet_ledger(doctor_id,payment_id,entry_type,amount_paise,description)
      values(v_doctor_id,new.id,'adjustment_debit',v_consultation_paise,'Consultation payment refunded')
      on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists payments_credit_doctor_wallet on public.payments;
create trigger payments_credit_doctor_wallet
after insert or update of status on public.payments
for each row execute function public.credit_doctor_wallet_on_payment();

-- Backfill previously captured consultation payments exactly once.
insert into public.doctor_wallet_ledger(doctor_id,payment_id,entry_type,amount_paise,description)
select a.doctor_id,p.id,'consultation_credit',a.consultation_fee_paise,'Historical paid consultation booking'
from public.payments p
join public.appointments a on a.id=p.appointment_id
where p.status='paid' and p.split_status in ('not_required','failed','reversed') and a.consultation_fee_paise>0
on conflict do nothing;

create or replace function public.request_doctor_settlement()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_doctor public.doctors%rowtype;
  v_payout public.doctor_settlement_preferences%rowtype;
  v_available bigint;
  v_request public.doctor_settlement_requests%rowtype;
  v_admin record;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v_doctor from public.doctors where auth_user_id=auth.uid() for update;
  if not found or v_doctor.status not in ('active','verified') then raise exception 'Doctor account is not approved'; end if;
  select * into v_payout from public.doctor_settlement_preferences where doctor_id=v_doctor.id;
  if not found or not v_payout.terms_accepted then raise exception 'Complete payout KYC and accept the settlement terms first'; end if;
  if v_payout.payout_method='upi' and coalesce(v_payout.payout_upi_vpa,'')='' then raise exception 'UPI ID is missing'; end if;
  if v_payout.payout_method='bank' and (coalesce(v_payout.bank_account_number,'')='' or coalesce(v_payout.ifsc_code,'')='') then raise exception 'Bank account details are incomplete'; end if;
  select coalesce(sum(case when entry_type in ('consultation_credit','adjustment_credit') then amount_paise else -amount_paise end),0)
  into v_available from public.doctor_wallet_ledger where doctor_id=v_doctor.id;
  select v_available - coalesce(sum(amount_paise),0) into v_available
  from public.doctor_settlement_requests where doctor_id=v_doctor.id and status in ('requested','processing');
  if coalesce(v_available,0)<=0 then raise exception 'No available balance to settle'; end if;
  insert into public.doctor_settlement_requests(doctor_id,amount_paise,payout_details_snapshot)
  values(v_doctor.id,v_available,jsonb_build_object(
    'payout_method',v_payout.payout_method,
    'upi_vpa',v_payout.payout_upi_vpa,
    'account_holder_name',v_payout.account_holder_name,
    'bank_account_number',v_payout.bank_account_number,
    'ifsc_code',v_payout.ifsc_code,
    'bank_name',v_payout.bank_name,
    'pan_number',v_payout.pan_number
  )) returning * into v_request;
  for v_admin in select user_id from public.admin_users loop
    insert into public.platform_notifications(recipient_user_id,recipient_role,title,body,category,data)
    values(v_admin.user_id,'admin','URGENT: Doctor settlement requested',
      v_doctor.full_name||' requested a manual settlement of ₹'||to_char(v_available/100.0,'FM999999990.00'),
      'settlement',jsonb_build_object('settlement_request_id',v_request.id,'doctor_id',v_doctor.id,'amount_paise',v_available));
  end loop;
  return jsonb_build_object('request_id',v_request.id,'amount_paise',v_request.amount_paise,'status',v_request.status);
end;
$$;
revoke all on function public.request_doctor_settlement() from public,anon;
grant execute on function public.request_doctor_settlement() to authenticated;

create or replace function public.admin_process_doctor_settlement(
  p_request_id uuid,
  p_status text,
  p_payment_reference text default null,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_request public.doctor_settlement_requests%rowtype;
begin
  if not public.is_vistraro_super_admin() then raise exception 'Super Admin access required'; end if;
  if p_status not in ('processing','paid','rejected') then raise exception 'Invalid settlement status'; end if;
  select * into v_request from public.doctor_settlement_requests where id=p_request_id for update;
  if not found then raise exception 'Settlement request not found'; end if;
  if v_request.status in ('paid','rejected') then
    if v_request.status=p_status then return jsonb_build_object('id',v_request.id,'status',v_request.status); end if;
    raise exception 'Settlement request is already closed';
  end if;
  if p_status='paid' and coalesce(trim(p_payment_reference),'')='' then raise exception 'Enter the bank / UPI transfer reference before marking paid'; end if;
  update public.doctor_settlement_requests
  set status=p_status,payment_reference=nullif(trim(p_payment_reference),''),admin_note=nullif(trim(p_admin_note),''),
      reviewed_by=auth.uid(),reviewed_at=now(),processed_at=case when p_status='paid' then now() else processed_at end,updated_at=now()
  where id=p_request_id returning * into v_request;
  if p_status='paid' then
    insert into public.doctor_wallet_ledger(doctor_id,settlement_request_id,entry_type,amount_paise,description)
    values(v_request.doctor_id,v_request.id,'settlement_debit',v_request.amount_paise,'Manual doctor settlement paid')
    on conflict do nothing;
  end if;
  update public.platform_notifications set read_at=now()
  where category='settlement' and data->>'settlement_request_id'=p_request_id::text;
  return jsonb_build_object('id',v_request.id,'status',v_request.status,'amount_paise',v_request.amount_paise);
end;
$$;
revoke all on function public.admin_process_doctor_settlement(uuid,text,text,text) from public,anon;
grant execute on function public.admin_process_doctor_settlement(uuid,text,text,text) to authenticated;

create or replace function public.get_doctor_wallet_summary()
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare v_doctor_id uuid; v_earned bigint; v_paid bigint; v_reserved bigint;
begin
  select id into v_doctor_id from public.doctors where auth_user_id=auth.uid();
  if v_doctor_id is null then raise exception 'Doctor profile not found'; end if;
  select coalesce(sum(amount_paise),0) into v_earned from public.doctor_wallet_ledger where doctor_id=v_doctor_id and entry_type in ('consultation_credit','adjustment_credit');
  select coalesce(sum(amount_paise),0) into v_paid from public.doctor_wallet_ledger where doctor_id=v_doctor_id and entry_type in ('settlement_debit','adjustment_debit');
  select coalesce(sum(amount_paise),0) into v_reserved from public.doctor_settlement_requests where doctor_id=v_doctor_id and status in ('requested','processing');
  return jsonb_build_object('earned_paise',v_earned,'paid_paise',v_paid,'reserved_paise',v_reserved,'available_paise',greatest(0,v_earned-v_paid-v_reserved));
end;
$$;
revoke all on function public.get_doctor_wallet_summary() from public,anon;
grant execute on function public.get_doctor_wallet_summary() to authenticated;

grant usage on schema public to authenticated;
