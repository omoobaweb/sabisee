# Phase 9 — Portable Library Backup

Status: implementation committed; CI validation pending.

## Delivered
- Export the complete local reading library as a versioned JSON backup file.
- Restore a compatible SabiSee backup from a user-selected file.
- Validate backup format, version and every reading record before writing any records.
- Restore through one IndexedDB read-write transaction.
- Merge records by stable document ID; existing matching IDs are updated, unrelated records remain intact.
- Keep backup creation and restoration local; no upload or cloud sync.

## Validation
- [x] Backup export and restore UI.
- [x] Versioned JSON format and strict record validation.
- [x] Atomic IndexedDB restore transaction.
- [x] Merge by document ID without clearing unrelated saved readings.
- [ ] GitHub Actions typecheck and production build pass.
- [ ] Test empty library, malformed JSON, unsupported version and invalid records.
- [ ] Test restore on a second browser/device and confirm text integrity.
- [ ] Test large backup files and storage quota failures.
- [ ] Keyboard and screen-reader checks.

## Privacy
Backups contain the complete text of saved readings. Users should store backup files securely and only restore files they trust. Exported files are not encrypted by SabiSee.
