export type ReadinessItem = {
  name: string
  available: boolean
  detail: string
}

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: unknown
  webkitSpeechRecognition?: unknown
}

/** Read-only checks: never requests camera or microphone permission. */
export function getDeviceReadiness(): ReadinessItem[] {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return [{ name: 'Browser environment', available: false, detail: 'Open SabiSee in a supported web browser.' }]
  }

  const recognitionWindow = window as SpeechRecognitionWindow
  const secure = window.isSecureContext
  const camera = Boolean(navigator.mediaDevices?.getUserMedia)
  const speech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
  const voiceInput = Boolean(recognitionWindow.SpeechRecognition || recognitionWindow.webkitSpeechRecognition)
  const localStorage = 'indexedDB' in window
  const offlineCache = 'serviceWorker' in navigator
  const wasm = typeof WebAssembly !== 'undefined'
  const canvas = typeof document !== 'undefined' && Boolean(document.createElement('canvas').getContext)

  return [
    { name: 'Secure connection', available: secure, detail: secure ? 'HTTPS or localhost is active.' : 'Camera and some PWA features require HTTPS or localhost.' },
    { name: 'Camera API', available: camera && secure, detail: camera && secure ? 'Camera API is available. Permission is requested only when you start a camera feature.' : camera ? 'Camera API is present, but this page is not in a secure context.' : 'Camera capture is unavailable; use image upload where offered.' },
    { name: 'Speech playback', available: speech, detail: speech ? 'Browser text-to-speech is available. Voice quality and language depend on the device.' : 'Text-to-speech is unavailable in this browser.' },
    { name: 'Voice commands', available: voiceInput, detail: voiceInput ? 'Speech recognition API is present. Browser support and language accuracy vary.' : 'Voice commands are unavailable; use the on-screen controls and question field.' },
    { name: 'Local reading library', available: localStorage, detail: localStorage ? 'IndexedDB is available for saved readings on this device.' : 'Local document storage is unavailable in this browser.' },
    { name: 'Offline app cache', available: offlineCache, detail: offlineCache ? 'Service workers are supported. Required assets must be cached before offline use.' : 'Service workers are unavailable; offline app-shell support is limited.' },
    { name: 'Local vision runtime', available: wasm && canvas, detail: wasm && canvas ? 'WebAssembly and canvas are available for local visual processing.' : 'WebAssembly or canvas support is missing; live visual recognition may not work.' }
  ]
}
