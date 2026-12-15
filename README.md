# Vistraro Super Admin

Responsive owner-only administration console for the Vistraro appointment-booking platform.

## Current implementation
- Next.js 15 / React 19 / TypeScript.
- Supabase SSR authentication and server-side Super Admin allowlist checks.
- Live dashboard endpoint for doctor, patient, appointment, pending doctor and paid-revenue totals.
- Record browsing for doctors, patients, appointments, clinics, payments and audit logs.
- Doctor approve/reject/suspend, patient activate/suspend/block and appointment status controls.
- Database audit triggers for operational record changes.
- RLS policies restrict platform-wide access to the allowlisted `super_admin`.

## Supabase setup
A dedicated Vistraro Supabase project is required. Do not connect this app to unrelated projects.

1. Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the hosting environment.
2. Run `supabase-schema-draft.sql` in the Supabase SQL editor.
3. Run `supabase-admin-security.sql`.
4. Run `supabase/migrations/202612150001_admin_core.sql`.
5. Create the owner login in Supabase Authentication (email/password).
6. Insert that Auth user's UUID into the allowlist:
   ```sql
   insert into public.admin_users(user_id, role)
   values ('YOUR_AUTH_USER_UUID', 'super_admin');
   ```
7. Sign in at `/login`.

The browser receives only the publishable/anon key. Never add a service-role key to `NEXT_PUBLIC_*` variables or commit secrets.

## Important
- Dashboard metrics and tables now read from the live database APIs; empty tables correctly show no records.
- Third-party services (payment gateway, WhatsApp/SMS, email provider) are intentionally deferred until the core admin and app are complete.
- Apply the SQL files to a dedicated Vistraro project before expecting live records. No existing Supabase project has been repurposed.
- Production deployment/build verification remains pending.
