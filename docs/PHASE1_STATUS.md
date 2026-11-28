# Phase 1 — Core reading experience

Last updated: 2026-11-28

## Implementation checklist

- [x] React + TypeScript + Vite project structure committed to GitHub
- [x] Responsive SabiSee navy / royal-blue / golden-yellow interface
- [x] Home, reader, local library and accessibility settings screens
- [x] User-triggered spoken welcome guide
- [x] Camera capture with explicit permission and image-upload fallback
- [x] On-device English OCR using Tesseract.js with progress feedback
- [x] Editable OCR output and paste-in text
- [x] Speech playback: play, pause, resume, stop and speed control
- [x] Long text divided into smaller speech utterances
- [x] IndexedDB save and retrieve for readings
- [x] PWA manifest and app-shell service-worker caching
- [x] Runtime cache rules for OCR worker, core and English traineddata assets
- [x] Keyboard focus styling and reduced-motion support
- [x] GitHub Actions workflow for dependency install, typecheck and production build

## Automated verification

- [x] Dependencies install successfully in GitHub Actions
- [x] TypeScript check passed on commit `749035a054df35e8763c645cfb0add36fde25bee`
- [x] Production build passed on commit `5d1c6f749c94ac23fc4455ce05ea06a171f40872`
- [ ] Final workflow run for the latest welcome/font changes completes successfully

Workflow: https://github.com/omoobaweb/sabisee/actions

## Release validation still required

These checks require actual supported devices and browsers; they must not be marked complete based on a CI build alone.

- [ ] Install PWA and launch it from home screen on Android
- [ ] Confirm first OCR run downloads assets, then disconnect network and repeat OCR
- [ ] Confirm camera permission prompt, capture, cancel and upload fallback
- [ ] Confirm TTS voices, pause/resume/stop and long-text playback
- [ ] Confirm IndexedDB readings survive app restart
- [ ] Test keyboard-only navigation and visible focus
- [ ] Test with TalkBack, VoiceOver and NVDA
- [ ] Test on low-end Android device and constrained network

## Scope boundary

Phase 1 is the core reader only. Auto Mode, live visual understanding, microphone-based conversation and optional cloud AI remain deferred. Camera access is user initiated. Phase 1 does not request microphone permission or transmit images to a cloud service.

## Known constraints

- OCR currently supports English only.
- OCR assets need to be downloaded once before they can be reused offline.
- Browser speech voices, camera APIs, PWA behavior and storage retention vary by device.
- OCR quality depends on the source image and is not guaranteed.
