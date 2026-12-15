# Phase 10 — Gemini-only visual understanding

Status: implementation on `feature/gemini-only-auto-mode`; build and device validation pending.

## Product behaviour
- Auto Mode uses Gemini for all live scene descriptions and image-grounded questions.
- The on-device ONNX and TensorFlow object detectors have been removed, along with their dependencies, model files, and service-worker cache rules.
- A lightweight 16×16 frame sample detects meaningful visual change locally. It does not identify objects or interpret the scene; it only decides when another Gemini still-image request may be worthwhile.
- Automatic Gemini narration is gated to a minimum 12-second interval and only runs after a meaningful frame change. A manual scene-description request bypasses the change gate.
- User questions are sent with one still image from the current camera view, so answers are grounded in what Gemini receives.
- The camera is not streamed to Gemini. Still images are sent only when the user has enabled cloud consent and the device is online.
- Auto Mode explains why Gemini is unavailable: offline, consent disabled, missing API key, missing Upstash rate-limit configuration, missing API endpoint, recent rate limit/backoff, or service timeout.
- Text reading remains Gemini-first with the existing on-device Tesseract OCR fallback. OCR worker/core/language cache rules remain; visual model cache rules are removed.

## API readiness
- `GET /api/assist` returns non-secret readiness flags for Gemini API-key presence and Upstash rate-limit configuration.
- It never returns credentials or their values.
- Actual key validity and model availability are confirmed only by a real Gemini request; failures are returned as clear API errors.

## Environment variables
- `GEMINI_API_KEY` (required)
- `GEMINI_MODEL` (optional; defaults to `gemini-2.5-flash-lite`)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (required)

## Known limitations
- Frame-change sampling is a low-cost visual-difference gate, not an object detector or semantic understanding system.
- Automatic scene narration depends on internet access, Gemini availability, user consent, and provider quotas.
- Speech recognition and synthesis remain browser/device dependent.
- Gemini answers may be incorrect or incomplete. Do not rely on Auto Mode for hazard detection, navigation, distance measurement, or road-crossing decisions.

## Validation checklist
- [ ] `npm install && npm run typecheck && npm run build` pass
- [ ] No ONNX or TensorFlow object-detection dependency remains
- [ ] No ONNX/TensorFlow model runtime cache remains in the service worker
- [ ] Gemini health check explains missing credentials and missing rate-limit configuration
- [ ] Initial frame receives one Gemini description
- [ ] Unchanged frames do not repeatedly trigger Gemini calls
- [ ] Meaningful frame changes trigger a request no more often than the configured minimum interval
- [ ] Manual description and image-grounded voice/text questions work
- [ ] Offline Auto Mode explains that visual understanding is unavailable
- [ ] Offline text reading still works after OCR assets have been cached
- [ ] Android Chrome: camera, microphone, speech output, pause and stop controls
