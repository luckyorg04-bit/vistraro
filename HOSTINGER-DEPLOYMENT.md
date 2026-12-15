# Vistraro Web + QR Booking — Hostinger Deployment

## What is included
- Admin web application (Next.js 15 / React 19), served at `/admin` with secure login at `/admin/login`.
- Public patient booking page: `/book/{clinic-qr-slug}`.
- Cashfree payment return/status page: `/booking/status`.
- Supabase migrations and environment template.
- Middleware explicitly permits patient booking and payment-status routes without admin login.

## Hostinger must run Next.js as a Node.js application
Do not deploy this package as a static website and do not point the domain document root at the `src` directory.

- Runtime: Node.js 20
- Application root: package root (the folder containing `package.json`)
- Install: `npm install`
- Build: `npm run build`
- Start: `npm run start`
- App port: use the port supplied by Hostinger's Node.js application manager.
- Build output: `.next` (do not upload only the `.next` folder).

## Required environment variables
Set these in Hostinger's Node.js application environment before building:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_PUBLIC_KEY
```

Use the project's publishable key (or legacy anon key). Never place a Supabase service-role/secret key in a `NEXT_PUBLIC_*` variable or in this ZIP.

## Platform booking fee
The default Vistraro platform booking fee is ₹5 per new patient booking. It is stored globally in Supabase (`platform_settings`) and can be changed by the Super Admin from the **Platform fees** section. The patient sees the doctor consultation fee and platform fee as separate line items; both are included in the Cashfree order total. The Doctor app reads the same global fee setting.

## QR booking flow
1. The doctor Android app generates a URL in this format:
   `https://YOUR_DOMAIN/book/{clinic-qr-slug}`
2. The web route loads the clinic through the public Supabase RPCs `get_public_clinic(p_slug)` and `get_public_queue(p_slug)`.
3. The patient enters their name, mobile number, appointment date/time and optional note.
4. The app requests a Cashfree order from the `cashfree-create-order` Edge Function.
5. Cashfree returns the patient to `/booking/status`; the page polls `booking-status` until server-side payment verification confirms the booking.
6. The booking token must be assigned only after verified payment.

## Supabase Edge Functions included in this package
The ZIP contains the deployed function source under `supabase/functions/`:
- `cashfree-create-order`
- `cashfree-webhook`
- `booking-status`

These are already deployed and active in the connected Supabase project. Do not redeploy them just to fix a Hostinger 404. If setting up a new Supabase project, deploy each with `supabase functions deploy <function-name> --no-verify-jwt` after setting server-side secrets. Required Supabase Edge Function secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV` (`SANDBOX` or `PRODUCTION`), and `PUBLIC_APP_URL=https://YOUR_DOMAIN`. `CASHFREE_API_VERSION` defaults to `2025-01-01`. `CASHFREE_WEBHOOK_SECRET` is optional; if set, it must equal the Cashfree client secret used to sign webhooks. Keep all secret keys in Supabase only. Never put service-role or Cashfree secret keys in Hostinger, the web ZIP, Android APKs, or any `NEXT_PUBLIC_*` variable. Configure Cashfree to send payment webhooks to the `cashfree-webhook` function URL.

The QR slug is a clinic identifier, not a patient or appointment identifier. Do not put patient data in the QR URL.

## 404 troubleshooting
Admin dashboard: `/admin` (unauthenticated users are sent to `/admin/login`). Patient booking: `/book/<slug>`.

If the home page works but `/book/<slug>` returns the Hostinger 404 page:
- Confirm the deployed branch contains `src/app/book/[slug]/page.tsx`.
- Confirm Hostinger is running the latest successful deployment from the intended branch.
- Confirm the application is configured as a Next.js/Node.js app, not a static HTML site.
- Rebuild and restart the Node.js application after setting environment variables.
- Test `/book/invalid-test-slug`: the Next.js booking UI should load and show an invalid/closed clinic message. A generic Hostinger 404 means the route is not being served by the current Next.js deployment.

## Existing Supabase project
The connected Vistraro Supabase project already has the application schema, fee setting and security policies applied. Deploying the web ZIP to Hostinger does not require running SQL migrations. Do not run `supabase db push` against the existing project until its full remote migration history has been reconciled with the repository.

## Doctor registration authentication
The Doctor APK uses Supabase Phone OTP (`auth/v1/otp` and `auth/v1/verify`), not a demo OTP. Enable Phone Auth in Supabase Authentication and configure a production SMS provider before testing doctor registration. Disable Anonymous Sign-ins once the SMS flow is ready.

## Separate Android apps
The repository contains two Android modules: `:app` (Doctor APK, package `com.vistraro.doctor`) and `:admin` (Super Admin APK, package `com.vistraro.admin`). CI builds them separately. Debug APKs are for device testing; a Play Store release requires a release keystore and signed release build.

## QR refresh
After installing an APK that uses a new base domain, generate a fresh QR from the doctor app and scan it. A previously printed QR physically encodes its old URL and cannot be changed by a web redeploy.

## Release verification checklist
- [ ] Hostinger homepage responds over HTTPS.
- [ ] `/book/invalid-test-slug` renders the booking UI (not a host-level 404).
- [ ] A real clinic slug resolves clinic and queue details.
- [ ] Patient validation rejects invalid mobile numbers and missing details.
- [ ] Cashfree sandbox payment completes.
- [ ] Webhook/status function confirms payment and token assignment exactly once.
- [ ] Payment failure does not create a confirmed appointment.
- [ ] Scan a newly generated Android QR and confirm it opens the same domain and clinic.

A successful Next.js build alone does not prove that Hostinger deployment, Cashfree credentials, webhook delivery, or a live payment transaction works.


## Build isolation
The Next.js TypeScript configuration excludes `supabase/functions` because those files run on Deno Edge Runtime, not in the Next.js Node.js build. Their source is packaged separately for Supabase deployment.
