export const SPOKEN_BRAND_NAME = 'Sa bee see'

let playbackId = 0

export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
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

export function speakText(text: string, rate = 1, onEnd?: () => void) {
  if (!canSpeak()) throw new Error('Speech playback is not supported in this browser.')
  const chunks = splitIntoChunks(text.trim())
  if (!chunks.length) return
  window.speechSynthesis.cancel()
  const activeId = ++playbackId
  let index = 0
  const speakNext = () => {
    if (activeId !== playbackId || index >= chunks.length) {
      if (activeId === playbackId) onEnd?.()
      return
    }
    const utterance = new SpeechSynthesisUtterance(chunks[index++])
    utterance.lang = 'en-NG'
    utterance.rate = rate
    utterance.onend = speakNext
    utterance.onerror = event => {
      if (activeId === playbackId && event.error !== 'canceled' && event.error !== 'interrupted') {
        playbackId++
      }
    }
    window.speechSynthesis.speak(utterance)
  }
  speakNext()
}

export function stopSpeaking() {
  playbackId++
  if (canSpeak()) window.speechSynthesis.cancel()
}

export function pauseSpeaking() {
  if (canSpeak()) window.speechSynthesis.pause()
}

export function resumeSpeaking() {
  if (canSpeak()) window.speechSynthesis.resume()
}