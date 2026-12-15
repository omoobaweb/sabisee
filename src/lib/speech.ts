export const SPOKEN_BRAND_NAME = 'Sa bee see'

let playbackId = 0
let playbackActive = false

export function playReadyBeep() { if (typeof window === 'undefined') return; try { const C = window.AudioContext; if (!C) return; const c = new C(); const o = c.createOscillator(); const g = c.createGain(); const t = c.currentTime; o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.12,t+0.015); g.gain.exponentialRampToValueAtTime(0.0001,t+0.16); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t+0.17); o.onended=()=>{void c.close()}; if(c.state==='suspended') void c.resume(); } catch {} }

export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

/** True from the moment speakText starts until it finishes, fails or is stopped/replaced. */
export function isSpeaking() {
  return playbackActive
}

function splitIntoChunks(value: string, maxLength = 220) {
  const sentences = value.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [value]
  const chunks: string[] = []
  let current = ''
  for (const sentence of sentences) {
    const clean = sentence.trim()
    if (!clean) continue
    if (clean.length > maxLength) {
      if (current) chunks.push(current), current = ''
      const words = clean.split(/\s+/)
      let part = ''
      for (const word of words) {
        if (part && (part + ' ' + word).length > maxLength) {
          chunks.push(part)
          part = word
        } else part = part ? part + ' ' + word : word
      }
      if (part) chunks.push(part)
    } else if (current && (current + ' ' + clean).length > maxLength) {
      chunks.push(current)
      current = clean
    } else current = current ? current + ' ' + clean : clean
  }
  if (current) chunks.push(current)
  return chunks
}

// Prefer a Nigerian English voice, then British English (closest accent), then any English voice.
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const language = (voice: SpeechSynthesisVoice) => voice.lang.replace('_', '-').toLowerCase()
  return voices.find(voice => language(voice) === 'en-ng')
    ?? voices.find(voice => language(voice) === 'en-gb')
    ?? voices.find(voice => language(voice).startsWith('en'))
    ?? null
}

function describeSpeechError(code: string) {
  if (code === 'not-allowed') return 'The browser blocked spoken audio. Tap the screen once, then try again.'
  if (code === 'language-unavailable' || code === 'voice-unavailable') return 'No suitable English voice is installed on this device.'
  if (code === 'synthesis-failed') return 'Speech failed on this device. Check the volume and your device speech settings.'
  return 'Spoken playback stopped unexpectedly.'
}

export function speakText(text: string, rate = 1, onEnd?: () => void, onError?: (message: string) => void) {
  if (!canSpeak()) throw new Error('Speech playback is not supported in this browser.')
  const chunks = splitIntoChunks(text.trim())
  if (!chunks.length) return
  const synth = window.speechSynthesis
  const wasBusy = synth.speaking || synth.pending
  synth.cancel()
  const activeId = ++playbackId
  playbackActive = true
  let index = 0
  const speakNext = () => {
    if (activeId !== playbackId) return
    if (index >= chunks.length) {
      playbackActive = false
      onEnd?.()
      return
    }
    const utterance = new SpeechSynthesisUtterance(chunks[index++])
    const voice = pickVoice()
    if (voice) {
      utterance.voice = voice
      utterance.lang = voice.lang
    } else {
      utterance.lang = 'en'
    }
    utterance.rate = rate
    utterance.onend = speakNext
    utterance.onerror = event => {
      if (activeId !== playbackId || event.error === 'canceled' || event.error === 'interrupted') return
      playbackId++
      playbackActive = false
      onError?.(describeSpeechError(event.error))
    }
    synth.speak(utterance)
  }
  // Chrome can silently drop speech queued in the same tick as cancel(), so give it a moment.
  if (wasBusy) window.setTimeout(speakNext, 80)
  else speakNext()
}

export function stopSpeaking() {
  playbackId++
  playbackActive = false
  if (canSpeak()) window.speechSynthesis.cancel()
}

export function pauseSpeaking() {
  if (canSpeak()) window.speechSynthesis.pause()
}

export function resumeSpeaking() {
  if (canSpeak()) window.speechSynthesis.resume()
}
