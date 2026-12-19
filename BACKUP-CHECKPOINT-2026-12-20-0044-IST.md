# Vistraro pre-upgrade backup checkpoint

- Captured at: 2026-12-20 00:44 IST
- Source repository: luckyorg04-bit/vistraro
- Source branch: main
- Source commit: 17711deb521f3d75cbcbdd96129e8364799c60ea
- Backup branch: backup/pre-upgrade-2026-12-20-0044-ist
- Supabase project ref: eqyqzeddluswugacvuhj
- Supabase migration inventory: 84 applied migrations (captured at checkpoint)
- Supabase schema inventory: captured using Supabase list_tables for public and storage.
- Supabase data checkpoint: private schema `vistraro_backup_20261220_0044` contains JSONB snapshots of all base tables in `public` and `storage`, with a per-table row-count manifest. Snapshot verification completed; 47 tables were included, including 91 Storage object metadata rows.
- Supabase Edge Function inventory: captured at checkpoint.
- Important limitation: the private Supabase snapshot preserves `public` and `storage` table rows/metadata in the same database. It does not include Auth user rows, Storage object file bytes, or an off-project downloadable PITR backup. The snapshot is not a substitute for a provider-managed backup. No production business rows were modified during this checkpoint.

This checkpoint is the rollback reference for subsequent Vistraro changes.
