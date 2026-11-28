# Phase 8 — Reading Library Management

Status: implementation committed; CI validation pending.

## Delivered
- Search saved readings by title or document text.
- Show the local saved-reading count.
- Open saved readings for editing.
- Re-save an opened reading using its existing ID, updating the same IndexedDB record instead of creating a duplicate.
- Delete an individual saved reading from local IndexedDB.
- Reset document identity and insight state when starting a new reading or extracting a new page.
- Keep all library data on the user's device; no cloud sync or upload is introduced.

## Validation
- [x] Search, open, update and delete UI implemented.
- [x] Stable document identity for update-in-place.
- [x] Local IndexedDB delete operation.
- [ ] GitHub Actions typecheck and production build pass.
- [ ] Verify search with empty queries, mixed case and long OCR text.
- [ ] Verify updating a saved item does not create duplicates.
- [ ] Verify deleting an item and reopening the app.
- [ ] Keyboard and screen-reader checks.
- [ ] Browser storage quota and private-mode behavior checks.

## Notes
Deletion is immediate and has no undo in this phase. Users should retain another copy of important content before deleting it. Browser storage may be cleared by users or evicted by the browser.
