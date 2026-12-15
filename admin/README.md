# Vistraro Super Admin Android app

This is the separate Super Admin APK module (`:admin`).

Build locally or in CI:
```bash
gradle --no-daemon :admin:assembleDebug
```

The app uses the Vistraro Supabase project URL and publishable key from `admin/build.gradle.kts`. It never embeds a service-role key. Admin access is checked with `is_vistraro_super_admin()`; database RLS remains the authorization boundary.

Required Supabase setup:
- Enable Phone Auth and configure an SMS provider for the Doctor app.
- Create the authorized Super Admin user and ensure its user ID is present in `public.admin_users`.
- Keep the `doctor-verification` Storage bucket private and retain the Super Admin read policy.

The APK is a debug build artifact for device validation. A Play Store release must be signed with the owner's release keystore.
