-- Keep the doctor-level fee and clinic-level fee synchronized in both directions.
-- Clinic fee remains the source used by booking; existing non-zero values are preserved.
create or replace function public.sync_consultation_fee_from_clinic()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  update public.doctors
     set consultation_fee_paise = new.consultation_fee_paise
   where id = new.doctor_id
     and consultation_fee_paise is distinct from new.consultation_fee_paise;
  return new;
end;
$$;

create or replace function public.sync_consultation_fee_from_doctor()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  update public.clinics
     set consultation_fee_paise = new.consultation_fee_paise
   where doctor_id = new.id
     and consultation_fee_paise is distinct from new.consultation_fee_paise;
  return new;
end;
$$;

drop trigger if exists clinics_sync_consultation_fee on public.clinics;
create trigger clinics_sync_consultation_fee
after insert or update of consultation_fee_paise on public.clinics
for each row execute function public.sync_consultation_fee_from_clinic();

drop trigger if exists doctors_sync_consultation_fee on public.doctors;
create trigger doctors_sync_consultation_fee
after insert or update of consultation_fee_paise on public.doctors
for each row execute function public.sync_consultation_fee_from_doctor();

-- Backfill: if clinic fee is zero, preserve the doctor's non-zero fee; otherwise clinic wins.
update public.clinics c
   set consultation_fee_paise = d.consultation_fee_paise
  from public.doctors d
 where d.id = c.doctor_id
   and c.consultation_fee_paise = 0
   and d.consultation_fee_paise > 0;

update public.doctors d
   set consultation_fee_paise = c.consultation_fee_paise
  from public.clinics c
 where c.doctor_id = d.id
   and d.consultation_fee_paise is distinct from c.consultation_fee_paise;
