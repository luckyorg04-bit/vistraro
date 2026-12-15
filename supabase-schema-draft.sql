-- Vistraro initial database foundation. Review and add policies before production.
create extension if not exists pgcrypto;
create type public.account_status as enum ('pending','verified','suspended','active','blocked');
create type public.appointment_status as enum ('pending','confirmed','completed','cancelled','no_show');
create type public.payment_status as enum ('created','paid','failed','refunded');

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin','support_admin','operations_admin')),
  created_at timestamptz not null default now()
);
create table public.doctors (
  id uuid primary key default gen_random_uuid(), full_name text not null, email text, phone text,
  specialty text, registration_number text, status public.account_status not null default 'pending',
  registration_fee_paise integer not null default 10000, created_at timestamptz not null default now()
);
create table public.patients (
  id uuid primary key default gen_random_uuid(), auth_user_id uuid references auth.users(id) on delete set null,
  full_name text not null, phone text, city text, status public.account_status not null default 'active',
  created_at timestamptz not null default now()
);
create table public.clinics (
  id uuid primary key default gen_random_uuid(), doctor_id uuid not null references public.doctors(id) on delete cascade,
  name text not null, address text, city text, timezone text not null default 'Asia/Kolkata',
  is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.appointments (
  id uuid primary key default gen_random_uuid(), booking_code text unique not null,
  patient_id uuid not null references public.patients(id), doctor_id uuid not null references public.doctors(id),
  clinic_id uuid not null references public.clinics(id), starts_at timestamptz not null, token_number text,
  status public.appointment_status not null default 'pending', booking_fee_paise integer not null default 500,
  created_at timestamptz not null default now()
);
create table public.payments (
  id uuid primary key default gen_random_uuid(), appointment_id uuid references public.appointments(id),
  doctor_id uuid references public.doctors(id), payer_user_id uuid references auth.users(id),
  purpose text not null check (purpose in ('booking_fee','doctor_registration')),
  amount_paise integer not null check (amount_paise >= 0), currency text not null default 'INR',
  status public.payment_status not null default 'created', provider text, provider_order_id text,
  provider_payment_id text, created_at timestamptz not null default now()
);
create table public.admin_audit_logs (
  id bigint generated always as identity primary key, actor_user_id uuid references auth.users(id),
  action text not null, target_table text, target_id text, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
alter table public.doctors enable row level security;
alter table public.patients enable row level security;
alter table public.clinics enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;
alter table public.admin_audit_logs enable row level security;
-- Deliberately no permissive policies: add server-verified super-admin policies before production.
-- Never expose a Supabase service-role key in browser code.
