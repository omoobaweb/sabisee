export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

export function speakText(text: string, rate = 1, onEnd?: () => void) {
  if (!canSpeak()) throw new Error('Speech playback is not supported in this browser.')
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-NG'
  utterance.rate = rate
  utterance.onend = () => onEnd?.()
  window.speechSynthesis.speak(utterance)
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel()
}

export function pauseSpeaking() {
  if (canSpeak()) window.speechSynthesis.pause()
}

export function resumeSpeaking() {
  if (canSpeak()) window.speechSynthesis.resume()
}