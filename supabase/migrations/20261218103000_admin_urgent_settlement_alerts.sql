-- Priority-aware Super Admin alerts for settlement work.
alter table public.platform_notifications
  add column if not exists priority text not null default 'normal';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.platform_notifications'::regclass
      and conname = 'platform_notifications_priority_check'
  ) then
    alter table public.platform_notifications
      add constraint platform_notifications_priority_check
      check (priority in ('normal', 'high', 'urgent'));
  end if;
end
$$;

create index if not exists platform_notifications_admin_urgent_unread_idx
  on public.platform_notifications (recipient_user_id, created_at desc)
  where recipient_role = 'admin' and priority = 'urgent' and read_at is null;

create or replace function public.admin_send_urgent_alert(
  p_title text,
  p_body text,
  p_category text default 'manual_urgent',
  p_data jsonb default '{}'::jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer := 0;
begin
  if v_user_id is null or not exists (
    select 1 from public.admin_users au where au.user_id = v_user_id
  ) then
    raise exception 'Super Admin access required';
  end if;

  if length(trim(coalesce(p_title, ''))) = 0 then
    raise exception 'Alert title is required';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Alert message is required';
  end if;
  if length(p_title) > 120 or length(p_body) > 2000 then
    raise exception 'Alert title or message is too long';
  end if;

  insert into public.platform_notifications
    (recipient_user_id, recipient_role, title, body, category, data, priority)
  select
    au.user_id,
    'admin',
    trim(p_title),
    trim(p_body),
    coalesce(nullif(trim(p_category), ''), 'manual_urgent'),
    coalesce(p_data, '{}'::jsonb),
    'urgent'
  from public.admin_users au;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.admin_send_urgent_alert(text, text, text, jsonb) from public, anon;
grant execute on function public.admin_send_urgent_alert(text, text, text, jsonb) to authenticated;

create or replace function public.notify_doctor_settlement_requested()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doctor_name text;
  v_admin record;
begin
  if tg_op = 'UPDATE' and old.status = 'requested' then
    return new;
  end if;
  if new.status <> 'requested' then
    return new;
  end if;

  select d.full_name into v_doctor_name
  from public.doctors d
  where d.id = new.doctor_id;

  for v_admin in select au.user_id from public.admin_users au loop
    insert into public.platform_notifications
      (recipient_user_id, recipient_role, title, body, category, data, priority)
    values (
      v_admin.user_id,
      'admin',
      'URGENT: Doctor settlement pending',
      coalesce(v_doctor_name, 'A doctor') || ' requested settlement of ₹' ||
        to_char(new.amount_paise / 100.0, 'FM999999990.00') ||
        '. Please review and process it immediately.',
      'doctor_settlement',
      jsonb_build_object(
        'settlement_request_id', new.id,
        'doctor_id', new.doctor_id,
        'amount_paise', new.amount_paise,
        'screen', 'settlements'
      ),
      'urgent'
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists doctor_settlement_requested_admin_alert
  on public.doctor_settlement_requests;
create trigger doctor_settlement_requested_admin_alert
  after insert or update of status on public.doctor_settlement_requests
  for each row execute function public.notify_doctor_settlement_requested();

create or replace function public.notify_settlement_requested()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
  v_business_name text;
  v_admin record;
begin
  select ba.owner_auth_user_id, ba.display_name
    into v_owner_id, v_business_name
  from public.business_accounts ba
  where ba.id = new.business_account_id;

  for v_admin in select au.user_id from public.admin_users au loop
    insert into public.platform_notifications
      (recipient_user_id, recipient_role, business_account_id, title, body, category, data, priority)
    values (
      v_admin.user_id,
      'admin',
      new.business_account_id,
      'URGENT: Business settlement pending',
      coalesce(v_business_name, 'A Vistraro business') ||
        ' requested settlement of ₹' ||
        to_char(new.amount_paise / 100.0, 'FM999999990.00') ||
        '. Please review and process it immediately.',
      'settlement',
      jsonb_build_object('settlement_request_id', new.id, 'screen', 'settlements'),
      'urgent'
    );
  end loop;

  if v_owner_id is not null then
    insert into public.platform_notifications
      (recipient_user_id, recipient_role, business_account_id, title, body, category, data, priority)
    values (
      v_owner_id,
      'business_user',
      new.business_account_id,
      'Settlement request received',
      'Your settlement request has been received and is being processed.',
      'settlement',
      jsonb_build_object('settlement_request_id', new.id),
      'normal'
    );
  end if;

  return new;
end;
$$;
