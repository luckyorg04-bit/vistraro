# Supabase migration status

Live project: `eqyqzeddluswugacvuhj`

Checked on 2026-12-19.

## Current state

- The live Supabase project reports 85 applied migrations.
- The repository contains 22 migration files whose version IDs match the live migration history.
- The remaining 63 applied migration versions are not present as SQL files in the current Git branches. They predate the doctor-settlement work in this branch and appear to have been applied through earlier project work that was not fully committed to Git.
- All 21 migrations created for the 2026-12-19 doctor-only settlement, queue, security and payment changes are present in both `main` and `doctor-app`, with filenames matching the exact versions recorded by Supabase.
- Twelve legacy migration files were present outside the live migration history or used nonstandard 12-digit filenames. They have been moved to `_backups/legacy-unapplied-migrations/` so Supabase CLI does not try to apply them. This includes old queue-mode, Cashfree Easy Split, settlement-preference and initial bootstrap SQL.

## Deployment safety

- The live database was not reset or rolled back.
- Do not run `supabase db reset` against production.
- Do not assume this repository alone can recreate the live database from an empty project.
- Before using `supabase db push` for a fresh environment or production release, recover the missing historical migration SQL or create and review a complete schema baseline/backup, then reconcile the remote migration history.
- The five archived migrations are retained for historical reference only. They are not current deployment migrations.

## Why this is recorded

The live schema is operating with the applied migrations, but the Git migration history is not yet a complete, reproducible source of truth. This is a repository-history issue, not evidence that the currently running database has lost those schema changes.
