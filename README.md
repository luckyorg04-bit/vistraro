# Vistraro — Super Admin Console

Owner-only admin console for the Vistraro appointment-booking platform.

## Stack
- Next.js 15, React 19, TypeScript
- Supabase Auth, Postgres and Row Level Security
- Server-side role verification for every admin API
- Live overview metrics, record tables and audit history

## Supabase migrations
Apply in order:
1. `supabase/migrations/202612150000_core_schema.sql`
2. `supabase/migrations/202612150001_admin_core.sql`
3. `supabase/migrations/202612150002_first_admin_bootstrap.sql`
4. `supabase/migrations/202612150003_lock_admin_allowlist.sql`
5. `supabase/migrations/202612150004_doctor_registration_reliability.sql`
6. `supabase/migrations/202612150005_repair_doctor_document_constraints.sql`

They create the doctors, patients, clinics, appointments, payments, admin allowlist and audit tables; indexes; updated-at and audit triggers; RLS policies; and a one-time first-owner bootstrap.

## First owner setup
1. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the hosting environment. The legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY` is also accepted.
2. Open `/setup` and create the first owner account with a strong password.
3. If email confirmation is enabled, confirm the email, return to `/setup`, and finish the one-time bootstrap.
4. The first authenticated account is added to `admin_users`; the bootstrap function then closes permanently.
5. Sign in at `/login`.

Never expose or commit a Supabase service-role key. The app uses only a publishable/anon key in the browser and checks the allowlisted role server-side.

## Current admin scope
- Overview: doctor, patient and appointment counts; pending doctor count; paid booking and doctor-registration revenue; recent admin activity.
- Record browsing: doctors, patients, appointments, clinics, payments and activity logs.
- Status operations: verify/reject/suspend doctors; activate/suspend/block patients; update appointment status.
- Database audit triggers capture inserts, updates and deletes on operational tables.

Public QR patient booking and Cashfree payment functions are included. The active Supabase Edge Function source is stored under `supabase/functions/`; server-side Cashfree and Supabase secrets must remain in Supabase secrets. SMS/WhatsApp and external email integrations are not included. This repository is public; do not commit credentials or private customer data.

## Temporary production domain
- Web app and clinic booking base URL: `https://pleasant-forestgreen-toad-77.hostingersite.com`
- Clinic booking route: `/book/{clinic-qr-slug}`
- Doctor Android QR/share links are compiled into the APK; rebuild and install the latest APK after changing the domain.
- Payment status route: `/booking/status`.

## Deployment
Node.js 20; build command `npm run build`; output `.next`. Set the two Supabase environment variables in the hosting dashboard. Production build and deployment verification must be completed before launch.


## Cashfree Easy Split (doctor settlements)
- Apply `supabase/migrations/20261216020000_cashfree_easy_split.sql` after the existing booking-mode migrations.
- Deploy Edge Functions: `cashfree-create-order`, `cashfree-webhook`, `booking-status`, `cashfree-vendor-onboard`, and `cashfree-vendor-status`.
- Keep Cashfree API credentials and webhook secret in Supabase Edge Function secrets; never add them to the web app or Android app.
- Enable Easy Split on the Cashfree merchant account before doctor onboarding. Production and sandbox credentials must match `CASHFREE_ENV`.
- Configure the existing Cashfree webhook URL to receive payment events and Easy Split vendor settlement events: `VENDOR_SETTLEMENT_INITIATED`, `VENDOR_SETTLEMENT_SUCCESS`, `VENDOR_SETTLEMENT_FAILED`, and `VENDOR_SETTLEMENT_REVERSED`.
- Doctors complete one-time UPI + PAN onboarding in the Doctor app or web portal. The full UPI destination is sent to Cashfree; Vistraro stores only a masked UPI hint and Cashfree vendor ID/status.
- A patient pays once through the existing Cashfree checkout. In Easy Split mode, the consultation amount is requested for the doctor vendor after Cashfree's required post-payment delay; the platform booking fee remains with Vistraro.
- The admin Payments page shows split request state; Vendor settlements shows Cashfree settlement batches and UTRs. A split request is not considered settled until a Cashfree settlement webhook confirms it.
- Keep each clinic in Platform collection mode until its doctor vendor status is ACTIVE. Only then enable Easy Split for that clinic.


## Restored release baseline
The active main branch is restored from the 2026-12-17 pre-implementation backup. Archived Supabase snapshot files are excluded from the Next.js TypeScript build.
