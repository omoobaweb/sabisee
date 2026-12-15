# Phase 10 — Gemini first, on-device backup

Status: implemented; needs build verification and device testing.

## Delivered
- `api/assist.ts`: `read`, `describe` and `ask` modes, model chosen by `GEMINI_MODEL`, API key sent in a header, per-device rate limiting (20/min), `NO_TEXT_FOUND` handling.
- `src/lib/cloud.ts`: one-time consent storage, anonymous device id, Gemini client with timeouts and short back-off so failures drop straight to on-device reading.
- `src/lib/imageprep.ts`: downscaling, JPEG size capping, grayscale + contrast stretch for on-device OCR.
- `src/lib/reader.ts`: Gemini first, Tesseract fallback.
- `src/lib/ocr.ts`: progress callback bound per call, OCR warm-up while online, text clean-up (hyphen and line-wrap repair).
- `src/lib/speech.ts`: explicit English voice selection, audible errors, `isSpeaking()` state, cancel/speak race delay.
- `src/components/CloudConsent.tsx`: consent card (home and Auto Mode) and an Access settings toggle.
- Scan camera requests 1920x1080 with continuous focus, attaches the preview in an effect, and speaks failures; the scanned text is read aloud automatically.
- Auto Mode: Gemini scene narration (at most every ~10 s), explicit "Describe scene now" always speaks, "Read text in view" uses Gemini first, fixed stuck narration flag, microphone results ignored while the app is speaking.

## Environment variables
- `GEMINI_API_KEY` (required)
- `GEMINI_MODEL` (optional; defaults to `gemini-2.5-flash-lite`)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (required)

## Known limitations
- Responses are not streamed; speech starts after Gemini returns the full text.
- Free-tier quotas and data-use terms are set by Google and can change.
- Automatic OCR warm-up downloads the on-device OCR files while online so the offline backup is ready; this uses mobile data once.
- Automatic Gemini narration is rate-limited on the client; heavy use can still reach free-tier quotas.

## Validation checklist
- [ ] `npm install && npm run typecheck && npm run build` pass
- [ ] Gemini read of a printed page, online
- [ ] Airplane-mode scan falls back to on-device OCR
- [ ] Invalid key / quota / blocked responses fall back and are announced
- [ ] Consent card spoken and operable with TalkBack/VoiceOver; Access toggle works
- [ ] Auto Mode narration does not freeze after Pause, Stop, Read text, or Repeat
- [ ] Android Chrome: camera resolution, continuous focus, voice selection
