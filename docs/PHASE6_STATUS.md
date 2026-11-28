# Phase 6 — Device Readiness and Accessibility Diagnostics

Status: implementation committed; CI validation pending. Real-device validation remains pending.

## Goal

Help users understand which SabiSee capabilities their current browser can support before they rely on them. This phase adds transparent, read-only browser capability checks and makes the result available from Accessibility settings.

## Delivered

- Added a Device Readiness panel to Accessibility settings.
- Checks secure-context availability (HTTPS or localhost).
- Checks whether the browser exposes the camera API without requesting camera permission.
- Checks browser text-to-speech and speech-recognition API availability.
- Checks IndexedDB availability for the local reading library.
- Checks service-worker support for offline app caching.
- Checks WebAssembly and canvas support needed by local visual processing.
- Explains practical fallbacks when a capability is unavailable.
- Added responsive styling for narrow screens.
- Kept the diagnostics local and read-only; no camera, microphone, location, or network permission is requested by the checks.

## Capability-check interpretation

- “Available” means the browser exposes the relevant API. It does not prove that hardware permissions are granted, that a speech voice is installed, that a model can be downloaded, or that inference will perform well.
- “Limited” means the capability is absent or a prerequisite such as a secure context is missing.
- Browser support can differ by version, device, operating-system policy and privacy settings.

## Validation checklist

- [x] Capability checks are implemented without requesting permissions.
- [x] Accessibility settings displays each capability and a user-facing explanation.
- [x] Narrow-screen layout is included.
- [ ] GitHub Actions typecheck and production build pass for this phase.
- [ ] Verify camera API status on HTTPS and localhost.
- [ ] Verify camera permission remains untouched when opening Device Readiness.
- [ ] Verify unsupported speech recognition still leaves typed controls available.
- [ ] Verify IndexedDB and saved readings on supported browsers.
- [ ] Verify service-worker and offline behavior after assets have been cached.
- [ ] Test with keyboard-only navigation and screen readers.
- [ ] Test on Android Chrome, iOS Safari and desktop browsers.

## Boundaries

These checks are informational and cannot certify a device as safe or fully compatible. SabiSee remains an assistive reading and visual-description tool, not a navigation, hazard-detection, medical or emergency system. A green/available result must not be interpreted as a guarantee of feature reliability.
