# SabiSee Reader

A voice-first, offline-first assistive reading Progressive Web App for blind and low-vision users.

## Product direction

SabiSee Reader turns printed information into spoken words. The first milestone focuses on accessible onboarding, camera capture, on-device OCR, and text-to-speech. The visual system follows the SabiSee landing page: deep navy, royal blue, golden yellow, white, and light-blue borders.

## Planned stack

- React + TypeScript + Vite
- Tesseract.js for on-device OCR
- Web Speech API for speech synthesis, with feature detection and fallbacks
- Camera access through `getUserMedia()` after explicit user permission
- PWA manifest and service worker for installability and offline app-shell support

## Development

```bash
npm install
npm run dev
```

## Current status

Repository initialized. Implementation is being developed incrementally. Browser speech recognition, offline model availability, and camera support vary by browser and device; the app must disclose unsupported capabilities and provide accessible alternatives.

## Privacy

Camera access is user-initiated. Captured images are processed locally for the initial OCR workflow; do not transmit camera frames to a cloud service without a clear, separate user action and consent.
