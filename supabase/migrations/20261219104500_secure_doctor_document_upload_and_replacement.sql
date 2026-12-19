create or replace function public.protect_doctor_document_fields()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare v_owner uuid; v_prefix text;
begin
  if current_user in ('postgres','service_role') or public.is_vistraro_super_admin() then return new; end if;
  if tg_op='INSERT' then
    select d.id into v_owner from public.doctors d where d.auth_user_id=auth.uid();
    if v_owner is null or new.doctor_id is distinct from v_owner then raise exception 'Document must belong to your own doctor profile'; end if;
    if new.document_type not in ('medical_registration','degree_certificate','identity_proof','clinic_proof') then raise exception 'Invalid verification document type'; end if;
    v_prefix := auth.uid()::text || '/' || v_owner::text || '/' || new.document_type || '_';
    if coalesce(new.storage_path,'') not like v_prefix || '%' then raise exception 'Verification file path does not match your doctor account'; end if;
    new.id := gen_random_uuid();
    new.review_status := 'pending';
    new.created_at := now();
  else
    new.id := old.id;
    new.doctor_id := old.doctor_id;
    new.document_type := old.document_type;
    new.created_at := old.created_at;
    v_prefix := auth.uid()::text || '/' || old.doctor_id::text || '/' || old.document_type || '_';
    if new.storage_path is distinct from old.storage_path then
      if coalesce(new.storage_path,'') not like v_prefix || '%' then raise exception 'Verification file path does not match your doctor account'; end if;
      new.review_status := 'pending';
    else
      new.review_status := old.review_status;
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.protect_doctor_review_fields()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_table_name = 'doctors' then
    if new.status is distinct from old.status and not public.is_vistraro_super_admin() then raise exception 'Only Super Admin can change doctor approval status'; end if;
  elsif tg_table_name = 'doctor_documents' then
    if new.review_status is distinct from old.review_status and not public.is_vistraro_super_admin()
       and not (new.review_status='pending' and new.storage_path is distinct from old.storage_path) then raise exception 'Only Super Admin can review doctor documents'; end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists doctor_documents_protect_fields on public.doctor_documents;
create trigger doctor_documents_protect_fields before insert or update on public.doctor_documents for each row execute function public.protect_doctor_document_fields();

drop policy if exists "doctors manage own documents" on public.doctor_documents;
create policy "doctors read own documents" on public.doctor_documents for select to authenticated using (exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));
create policy "doctors insert own documents" on public.doctor_documents for insert to authenticated with check (exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));
create policy "doctors update own documents" on public.doctor_documents for update to authenticated using (exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid()))) with check (exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));
create policy "doctors delete own pending documents" on public.doctor_documents for delete to authenticated using (review_status='pending' and exists(select 1 from public.doctors d where d.id=doctor_documents.doctor_id and d.auth_user_id=(select auth.uid())));

drop policy if exists "doctors update own verification files" on storage.objects;
create policy "doctors update own verification files" on storage.objects for update to authenticated using (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text) with check (bucket_id='doctor-verification' and (storage.foldername(name))[1]=(select auth.uid())::text);
