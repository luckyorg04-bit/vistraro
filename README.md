# Vistraro Super Admin

Responsive administrative console starter for the Vistraro appointment-booking platform.

## Stack
- Next.js 15 / React 19 / TypeScript
- Supabase client foundation
- Responsive admin dashboard UI

## Current implementation
- Dashboard overview
- Doctors, patients and appointments pages
- Clinics, QR management, payments, reports, notifications, support and settings module scaffolds
- Initial database schema draft in `supabase-schema-draft.sql`

## Run locally
1. Install Node.js 20+
2. Run `npm install`
3. Copy `.env.example` to `.env.local` and configure Supabase URL and anon key
4. Run `npm run dev`

## Important security status
This is an initial UI and schema foundation, not a production-ready admin system. Displayed metrics and records are sample data. Authentication, trusted Super Admin allowlisting, RLS policies, server-side authorization, audit logging, and payment integration must be implemented and tested before production use. Never expose a Supabase service-role key in client-side code.

## Hosting
Node 20+, build command `npm run build`, start command `npm run start`.
