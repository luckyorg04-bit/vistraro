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
    if left(coalesce(new.storage_path,''),length(v_prefix)) is distinct from v_prefix then raise exception 'Verification file path does not match your doctor account'; end if;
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
      if left(coalesce(new.storage_path,''),length(v_prefix)) is distinct from v_prefix then raise exception 'Verification file path does not match your doctor account'; end if;
      new.review_status := 'pending';
    else
      new.review_status := old.review_status;
    end if;
  end if;
  return new;
end;
$function$;
