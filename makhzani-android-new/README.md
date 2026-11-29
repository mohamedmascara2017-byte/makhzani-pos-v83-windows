# Makhzani Android — Rebuild

This is a clean Android-first rebuild, separate from the existing V8.6/V8.7 source.

## Reliability principles
- SQLite database as the authoritative local store (not a React state snapshot).
- Transactional writes for sales, stock changes, returns, and product updates.
- Startup reads directly from database; no blank-state overwrite during hydration.
- Offline-first; cloud sync is a secondary transport and must never erase local records.
- Backup/export and recovery tools planned from the beginning.

## Scope
Products and multi-barcode support, scanning, sales and carts, stock adjustments, returns, expenses, purchase tracking, profit reports, roles/PIN, backup, and cloud sync.

The first milestone is a reliable local database and basic screens; features will be added and tested in staged builds.