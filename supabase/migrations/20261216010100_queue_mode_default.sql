alter table public.clinics alter column booking_mode set default 'queue';
update public.clinics c set booking_mode=case when exists(select 1 from public.doctor_schedules s where s.clinic_id=c.id and s.is_available=true) or c.slot_minutes<>15 then 'fixed' else 'queue' end;
comment on column public.clinics.booking_mode is 'queue means token queue with no fixed appointment times; fixed means only generated available time slots can be booked.';
