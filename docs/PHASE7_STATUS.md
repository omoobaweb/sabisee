# Phase 7 — Offline Reading Intelligence

Status: implementation committed; CI validation pending.

## Goal
Provide useful reading insights without requiring a network connection or sending private reading material to a cloud service.

## Delivered
- Added a browser-local extractive insight engine.
- Generates a short summary by selecting high-scoring original sentences.
- Extracts up to five key sentences and preserves their source order.
- Adds a Reader panel for generating and reviewing insights.
- Allows the summary to be played through the existing speech engine.
- Does not alter or overwrite the original reading text.
- Requires no network connection, API key, camera or microphone permission.

## How it works
The utility tokenizes sentences, counts meaningful word frequencies, scores sentences, and selects representative sentences. Output is copied from the source text rather than generated, translated or paraphrased.

## Validation checklist
- [x] Local-only algorithm and Reader UI implemented.
- [x] Original reading text remains unchanged.
- [x] Summary playback uses the existing speech engine.
- [ ] GitHub Actions typecheck and production build pass.
- [ ] Test short passages, long passages, punctuation edge cases and non-English text.
- [ ] Test keyboard and screen-reader access to insight results.
- [ ] Verify performance on low-end Android devices.

## Limitations
- This is extractive sentence selection, not generative summarisation.
- Results may miss nuance, context, negation or important details.
- Quality depends on punctuation and English-like tokenisation.
- It does not translate, validate facts, or replace the original document.
- Users should verify all insights against the source text.
