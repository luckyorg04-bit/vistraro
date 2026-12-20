# Vistraro pre-UI-refresh backup manifest
Captured: 2026-12-20 (UTC)
Repository: https://github.com/luckyorg04-bit/vistraro
Backup branch: backup/2026-12-20-before-ui-refresh
Base branch preserved: main

## Source-code backup
- Full Git repository tree is preserved by the backup branch.
- Original pre-UI-refresh state is the branch base commit; UI work is committed only on this backup branch.
- Doctor Android, Super Admin Android, and web UI changes are isolated from main.

## Supabase live inventory
Project: eqyqzeddluswugacvuhj
- Public tables inspected: 36; all reported with RLS enabled.
- Applied migration history inspected: 84 migrations (through 20261219191930).
- Storage buckets inspected: business-verification (private), doctor-profile-images (public), doctor-settlement-receipts (private), doctor-verification (private).
- Storage object metadata rows observed: 94.
- Public table row counts were inspected and recorded during this backup operation; key active data included doctors 32, clinics 32, appointments 24, payments 24, admin_audit_logs 327, doctor_documents 89, patients 18, doctor_notifications 11, clinic_daily_token_state 25, doctor_settlement_preferences 14, platform_fee_rules 12, platform_features 10, doctor_wallet_ledger 10, doctor_settlement_requests 2, queue_call_events 2, patient_push_subscriptions 2, admin_users 1.

## Backup limitations — important
This is a source-code rollback branch plus a live Supabase schema/migration/table/storage inventory. It is **not** a complete point-in-time Supabase data export: this connection did not expose a database dump/restore or Storage binary export operation. Auth user records, complete row contents, Storage object bytes, secrets, and environment values are not copied into this branch. No backend, database, policy, function, or storage changes were made for this UI task.

## Restore / rollback
- Source code: compare or reset to the base commit of `backup/2026-12-20-before-ui-refresh` (the parent of the first UI-refresh commit).
- Supabase: use the Supabase-managed backup/PITR facility or a separately generated pg_dump + Storage object export before any database or Storage restoration.
