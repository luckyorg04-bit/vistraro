-- Repair document metadata schema safely on existing deployments.
create table if not exists public.doctor_documents (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors(id) on delete cascade,
  document_type text not null,
  storage_path text not null,
  original_file_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.doctor_documents
  add column if not exists doctor_id uuid,
  add column if not exists document_type text,
  add column if not exists storage_path text,
  add column if not exists original_file_name text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Keep the newest record for each doctor/document type before adding uniqueness.
with ranked as (
  select ctid, row_number() over (
    partition by doctor_id, document_type
    order by updated_at desc nulls last, created_at desc nulls last, ctid desc
  ) as rn
  from public.doctor_documents
  where doctor_id is not null and document_type is not null
)
delete from public.doctor_documents d
using ranked r
where d.ctid=r.ctid and r.rn>1;

create unique index if not exists doctor_documents_doctor_type_uidx
  on public.doctor_documents(doctor_id,document_type);

alter table public.doctor_documents enable row level security;
drop policy if exists "doctor reads own documents" on public.doctor_documents;
create policy "doctor reads own documents" on public.doctor_documents
 for select to authenticated using (
  exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid()))
 );
drop policy if exists "doctor writes own documents" on public.doctor_documents;
create policy "doctor writes own documents" on public.doctor_documents
 for all to authenticated using (
  exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid()))
 ) with check (
  exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid()))
 );
grant select,insert,update on public.doctor_documents to authenticated;
