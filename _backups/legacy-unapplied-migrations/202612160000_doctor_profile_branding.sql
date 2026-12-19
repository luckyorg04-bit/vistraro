-- Vistraro doctor profile branding and public QR profile image.
grant update (profile_image_url) on public.doctors to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('doctor-profile-images','doctor-profile-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "public can view doctor profile images" on storage.objects;
create policy "public can view doctor profile images" on storage.objects
 for select to anon, authenticated using (bucket_id='doctor-profile-images');

drop policy if exists "doctor uploads own profile image" on storage.objects;
create policy "doctor uploads own profile image" on storage.objects
 for insert to authenticated with check (
  bucket_id='doctor-profile-images'
  and (storage.foldername(name))[1] in (
   select d.id::text from public.doctors d where d.auth_user_id=(select auth.uid())
  )
 );

drop policy if exists "doctor updates own profile image" on storage.objects;
create policy "doctor updates own profile image" on storage.objects
 for update to authenticated using (
  bucket_id='doctor-profile-images'
  and (storage.foldername(name))[1] in (
   select d.id::text from public.doctors d where d.auth_user_id=(select auth.uid())
  )
 ) with check (
  bucket_id='doctor-profile-images'
  and (storage.foldername(name))[1] in (
   select d.id::text from public.doctors d where d.auth_user_id=(select auth.uid())
  )
 );

drop function if exists public.get_public_clinic(text);
create function public.get_public_clinic(p_slug text)
returns table(
 clinic_id uuid, clinic_name text, doctor_id uuid, doctor_name text, specialty text,
 city text, address text, consultation_fee_paise integer, booking_fee_paise integer,
 opening_time time, closing_time time, slot_minutes integer, timezone text,
 consultation_mode text, profile_image_url text
)
language sql stable security definer set search_path = ''
as $$
 select c.id,c.name,d.id,d.full_name,d.specialty,c.city,c.address,c.consultation_fee_paise,
  public.get_public_booking_fee(),c.opening_time,c.closing_time,c.slot_minutes,c.timezone,
  c.consultation_mode,d.profile_image_url
 from public.clinics c join public.doctors d on d.id=c.doctor_id
 where c.qr_slug=p_slug and c.is_active=true and c.booking_enabled=true
  and d.status in ('active','verified') limit 1
$$;
grant execute on function public.get_public_clinic(text) to anon, authenticated;