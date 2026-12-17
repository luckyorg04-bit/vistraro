alter table public.doctor_settlement_requests
  add column if not exists receipt_path text;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('doctor-settlement-receipts','doctor-settlement-receipts',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "super admin uploads settlement receipts" on storage.objects;
create policy "super admin uploads settlement receipts"
on storage.objects for insert to authenticated
with check (bucket_id='doctor-settlement-receipts' and public.is_vistraro_super_admin());

drop policy if exists "super admin updates settlement receipts" on storage.objects;
create policy "super admin updates settlement receipts"
on storage.objects for update to authenticated
using (bucket_id='doctor-settlement-receipts' and public.is_vistraro_super_admin())
with check (bucket_id='doctor-settlement-receipts' and public.is_vistraro_super_admin());

drop policy if exists "doctor and admin read settlement receipts" on storage.objects;
create policy "doctor and admin read settlement receipts"
on storage.objects for select to authenticated
using (
  bucket_id='doctor-settlement-receipts'
  and (
    public.is_vistraro_super_admin()
    or exists (
      select 1
      from public.doctor_settlement_requests r
      join public.doctors d on d.id=r.doctor_id
      where r.id::text=(storage.foldername(name))[1]
        and d.auth_user_id=(select auth.uid())
    )
  )
);

create or replace function public.admin_set_settlement_receipt_path(p_request_id uuid,p_receipt_path text)
returns jsonb
language plpgsql
security definer
set search_path='public','pg_temp'
as $$
declare v public.doctor_settlement_requests%rowtype;
begin
  if not public.is_vistraro_super_admin() then raise exception 'Super Admin access required'; end if;
  if p_receipt_path is null or length(trim(p_receipt_path))>500 or split_part(p_receipt_path,'/',1)<>p_request_id::text then
    raise exception 'Invalid settlement receipt path';
  end if;
  update public.doctor_settlement_requests
  set receipt_path=trim(p_receipt_path),updated_at=now()
  where id=p_request_id returning * into v;
  if not found then raise exception 'Settlement request not found'; end if;
  return jsonb_build_object('id',v.id,'receipt_path',v.receipt_path);
end
$$;
revoke all on function public.admin_set_settlement_receipt_path(uuid,text) from public,anon;
grant execute on function public.admin_set_settlement_receipt_path(uuid,text) to authenticated;
