create or replace function public.force_vistraro_platform_payment_collection_mode()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  new.payment_collection_mode := 'platform';
  return new;
end;
$function$;

drop trigger if exists clinics_force_platform_payment_collection_mode on public.clinics;
create trigger clinics_force_platform_payment_collection_mode
before insert or update of payment_collection_mode on public.clinics
for each row execute function public.force_vistraro_platform_payment_collection_mode();

update public.clinics
set payment_collection_mode='platform'
where payment_collection_mode is distinct from 'platform';
