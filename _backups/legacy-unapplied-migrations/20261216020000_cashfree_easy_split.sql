-- Cashfree Easy Split vendor settlement support for Vistraro.
-- Patient still pays once through Cashfree PG; Easy Split allocates the captured consultation share to the doctor.
alter table public.clinics
  add column if not exists payment_collection_mode text not null default 'platform'
  check (payment_collection_mode in ('platform','split'));

alter table public.doctors
  add column if not exists cashfree_vendor_id text unique,
  add column if not exists cashfree_vendor_status text not null default 'not_started'
    check (cashfree_vendor_status in ('not_started','pending','active','blocked','failed')),
  add column if not exists cashfree_vendor_upi_masked text,
  add column if not exists cashfree_vendor_schedule_id integer not null default 1,
  add column if not exists cashfree_vendor_updated_at timestamptz;

alter table public.payments
  add column if not exists split_status text not null default 'not_required'
    check (split_status in ('not_required','pending','processing','requested','settled','failed','reversed')),
  add column if not exists split_vendor_amount_paise integer not null default 0 check (split_vendor_amount_paise >= 0),
  add column if not exists split_platform_amount_paise integer not null default 0 check (split_platform_amount_paise >= 0),
  add column if not exists split_reference text,
  add column if not exists split_error text,
  add column if not exists split_attempted_at timestamptz;

create index if not exists doctors_cashfree_vendor_status_idx on public.doctors(cashfree_vendor_status);
create index if not exists payments_split_status_created_idx on public.payments(split_status,created_at);

comment on column public.clinics.payment_collection_mode is 'platform: keep full booking collection with Vistraro. split: split consultation share to Cashfree vendor after captured payment; platform fee remains with Vistraro.';
comment on column public.doctors.cashfree_vendor_upi_masked is 'Masked UPI hint only. Full payout details are held by Cashfree, not stored in Vistraro.';

create table if not exists public.cashfree_vendor_settlements (
  id uuid primary key default gen_random_uuid(),
  settlement_id text not null unique,
  vendor_id text not null,
  status text not null check (status in ('initiated','success','failed','reversed')),
  settlement_amount_paise integer not null default 0,
  vendor_transaction_amount_paise integer not null default 0,
  utr text,
  payment_from date,
  payment_till date,
  settled_on timestamptz,
  event_time timestamptz,
  raw_event jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.cashfree_vendor_settlements enable row level security;
revoke all on public.cashfree_vendor_settlements from public, anon, authenticated;
create index if not exists cashfree_vendor_settlements_vendor_event_idx on public.cashfree_vendor_settlements(vendor_id,event_time desc);

grant select on public.cashfree_vendor_settlements to authenticated;
create policy "super admin reads cashfree vendor settlements"
  on public.cashfree_vendor_settlements
  for select to authenticated
  using (public.is_vistraro_super_admin());
