-- Doctor app schema alignment, owner-scoped access, and retry-safe registration.
alter table public.doctors
  add column if not exists date_of_birth date,
  add column if not exists gender text,
  add column if not exists clinic_address text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists consultation_fee_paise integer not null default 0,
  add column if not exists booking_fee_paise integer not null default 500,
  add column if not exists profile_completed boolean not null default false;

alter table public.clinics
  add column if not exists postal_code text,
  add column if not exists consultation_fee_paise integer not null default 0,
  add column if not exists booking_fee_paise integer not null default 500,
  add column if not exists opening_time time,
  add column if not exists closing_time time,
  add column if not exists slot_minutes integer not null default 15,
  add column if not exists qr_slug text;

create unique index if not exists clinics_qr_slug_unique on public.clinics(qr_slug) where qr_slug is not null;

create table if not exists public.doctor_documents (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  document_type text not null,
  storage_path text not null,
  original_file_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint doctor_documents_type_unique unique(doctor_id, document_type)
);
alter table public.doctor_documents enable row level security;

-- Doctors can read and maintain only their own profile. Account status remains admin-controlled.
drop policy if exists "doctor reads own profile" on public.doctors;
create policy "doctor reads own profile" on public.doctors
 for select to authenticated using ((select auth.uid()) = auth_user_id);
drop policy if exists "doctor creates own pending profile" on public.doctors;
create policy "doctor creates own pending profile" on public.doctors
 for insert to authenticated with check ((select auth.uid()) = auth_user_id and status = 'pending');
drop policy if exists "doctor updates own profile" on public.doctors;
create policy "doctor updates own profile" on public.doctors
 for update to authenticated using ((select auth.uid()) = auth_user_id)
 with check ((select auth.uid()) = auth_user_id);

-- Keep approval state outside the doctor's writable column grants.
revoke insert, update on public.doctors from authenticated;
grant select on public.doctors to authenticated;
grant insert (auth_user_id,full_name,email,phone,specialty,registration_number,qualification,experience_years,bio,date_of_birth,gender,clinic_address,city,state,consultation_fee_paise,booking_fee_paise,profile_completed) on public.doctors to authenticated;
grant update (full_name,email,phone,specialty,registration_number,qualification,experience_years,bio,date_of_birth,gender,clinic_address,city,state,consultation_fee_paise,booking_fee_paise,profile_completed) on public.doctors to authenticated;

drop policy if exists "doctor reads own clinics" on public.clinics;
create policy "doctor reads own clinics" on public.clinics
 for select to authenticated using (exists (select 1 from public.doctors d where d.id=clinics.doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor creates own clinics" on public.clinics;
create policy "doctor creates own clinics" on public.clinics
 for insert to authenticated with check (exists (select 1 from public.doctors d where d.id=clinics.doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor updates own clinics" on public.clinics;
create policy "doctor updates own clinics" on public.clinics
 for update to authenticated using (exists (select 1 from public.doctors d where d.id=clinics.doctor_id and d.auth_user_id=(select auth.uid())))
 with check (exists (select 1 from public.doctors d where d.id=clinics.doctor_id and d.auth_user_id=(select auth.uid())));
grant select,insert,update on public.clinics to authenticated;

drop policy if exists "doctor reads own documents" on public.doctor_documents;
create policy "doctor reads own documents" on public.doctor_documents
 for select to authenticated using (exists (select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));
drop policy if exists "doctor writes own documents" on public.doctor_documents;
create policy "doctor writes own documents" on public.doctor_documents
 for all to authenticated using (exists (select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())))
 with check (exists (select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));
grant select,insert,update on public.doctor_documents to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('doctor-verification','doctor-verification',false,10485760,array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "doctor uploads own verification files" on storage.objects;
create policy "doctor uploads own verification files" on storage.objects
 for insert to authenticated with check (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "doctor reads own verification files" on storage.objects;
create policy "doctor reads own verification files" on storage.objects
 for select to authenticated using (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "doctor updates own verification files" on storage.objects;
create policy "doctor updates own verification files" on storage.objects
 for update to authenticated using (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text)
 with check (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text);
