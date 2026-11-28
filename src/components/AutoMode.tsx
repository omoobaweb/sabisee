import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Eye, Mic, MicOff, Pause, Play, RefreshCw, Volume2, X } from 'lucide-react'
import { detectObjects, type DetectedObject } from '../lib/vision'
import { speakText, stopSpeaking } from '../lib/speech'

type Props = { onExit: () => void }
type RecognitionResult = { 0: { transcript: string }; isFinal: boolean }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }
type RecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => RecognitionLike
  webkitSpeechRecognition?: new () => RecognitionLike
}

export default function AutoMode({ onExit }: Props) {
  const [active, setActive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('Start the camera to begin live visual assistance.')
  const [objects, setObjects] = useState<DetectedObject[]>([])
  const [lastSummary, setLastSummary] = useState('')
  const [question, setQuestion] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const lastSpokenRef = useRef('')
  const lastDetectionRef = useRef('')
  const activeRef = useRef(false)
  const busyRef = useRef(false)

  useEffect(() => {
    const handleVisibility = () => { if (document.hidden && activeRef.current) stopCamera() }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => () => {
    activeRef.current = false
    if (timerRef.current) window.clearInterval(timerRef.current)
    recognitionRef.current?.stop()
    streamRef.current?.getTracks().forEach(track => track.stop())
    stopSpeaking()
  }, [])

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('Camera is not supported in this browser. Try a recent browser or use the Reader upload feature.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      activeRef.current = true
      setActive(true)
      setStatus('Camera is active. Loading local object recognition…')
      void observe()
    } catch {
      setStatus('Camera permission was denied or unavailable. Allow camera access in browser settings and try again.')
    }
  }

  async function observe() {
    if (!activeRef.current || paused || busyRef.current || !videoRef.current || videoRef.current.readyState < 2) return
    busyRef.current = true
    setBusy(true)
    try {
      const found = await detectObjects(videoRef.current, setStatus)
      if (!activeRef.current) return
      setObjects(found)
      const labels = [...new Set(found.map(item => item.class))]
      const summary = labels.length ? `I can see ${labels.join(', ')}.` : 'I cannot confidently identify any familiar objects in view.'
      setLastSummary(summary)
      const signature = labels.sort().join('|')
      if (signature && signature !== lastDetectionRef.current) {
        lastDetectionRef.current = signature
        setStatus(summary)
        if (signature !== lastSpokenRef.current) {
          lastSpokenRef.current = signature
          speakText(summary)
        }
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Visual recognition is unavailable on this device.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!active || paused) {
      if (timerRef.current) window.clearInterval(timerRef.current)
      timerRef.current = null
      return
    }
    timerRef.current = window.setInterval(() => void observe(), 3000)
    return () => { if (timerRef.current) window.clearInterval(timerRef.current); timerRef.current = null }
  }, [active, paused])

  function stopCamera() {
    activeRef.current = false
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    recognitionRef.current?.stop()
    setMicOn(false)
    setActive(false)
    setPaused(false)
    stopSpeaking()
    setStatus('Camera stopped. Your camera session has ended.')
  }

  function togglePause() {
    setPaused(value => {
      const next = !value
      if (next) { stopSpeaking(); setStatus('Auto Mode paused. Camera preview remains visible until you stop the session.') }
      else setStatus('Auto Mode resumed.')
      return next
    })
  }

  function askQuestion(value = question) {
    const q = value.trim().toLowerCase()
    if (!q) return
    let answer = lastSummary || 'I have not identified anything yet.'
    if (q.includes('how many')) {
      const counts = objects.reduce<Record<string, number>>((acc, item) => { acc[item.class] = (acc[item.class] ?? 0) + 1; return acc }, {})
      answer = Object.keys(counts).length ? Object.entries(counts).map(([name, count]) => `${count} ${name}${count > 1 ? 's' : ''}`).join(', ') : 'I cannot count any recognised objects right now.'
    } else if (q.includes('where') || q.includes('position') || q.includes('left') || q.includes('right')) {
      const width = videoRef.current?.videoWidth ?? 1
      answer = objects.length ? objects.map(item => `${item.class} near the ${item.bbox[0] + item.bbox[2] / 2 < width / 3 ? 'left' : item.bbox[0] + item.bbox[2] / 2 > width * 2 / 3 ? 'right' : 'centre'}`).join('; ') : 'I cannot locate recognised objects right now.'
    } else if (q.includes('read')) answer = 'To read printed text, exit Auto Mode and use Scan a page in the Reader.'
    else if (q.includes('safe') || q.includes('walk') || q.includes('cross')) answer = 'I cannot assess whether it is safe to move or cross. Please use your usual mobility aid and trusted navigation support.'
    setStatus(answer)
    speakText(answer)
    setQuestion('')
  }

  function toggleVoiceCommands() {
    const Recognition = (window as RecognitionWindow).SpeechRecognition ?? (window as RecognitionWindow).webkitSpeechRecognition
    if (!Recognition) {
      setStatus('Voice commands are not supported by this browser. Use the on-screen question field and controls instead.')
      return
    }
    if (micOn) {
      recognitionRef.current?.stop()
      setMicOn(false)
      return
    }
    try {
      const recognition = new Recognition()
      recognition.lang = 'en-NG'
      recognition.continuous = false
      recognition.interimResults = false
      recognition.onresult = event => {
        const transcript = event.results[event.resultIndex]?.[0]?.transcript ?? ''
        const command = transcript.toLowerCase()
        if (command.includes('pause')) setPaused(true)
        else if (command.includes('resume') || command.includes('continue')) setPaused(false)
        else if (command.includes('stop camera') || command.includes('exit')) stopCamera()
        else askQuestion(transcript)
      }
      recognition.onerror = event => setStatus(`Voice input issue: ${event.error}. Use the question field as a fallback.`)
      recognition.onend = () => setMicOn(false)
      recognitionRef.current = recognition
      recognition.start()
      setMicOn(true)
      setStatus('Listening for one voice command. Microphone access is controlled by your browser.')
    } catch {
      setStatus('Could not start voice input. Use the on-screen controls instead.')
    }
  }

  return <section className="workspace vision-workspace">
    <div className="section-heading"><div><div className="eyebrow"><Eye size={14}/> SABISee LIVE VISION</div><h1>Auto Mode.</h1></div><button className="icon-button" onClick={onExit} aria-label="Exit Auto Mode"><X/></button></div>
    <p className="lead">Point your camera at a scene. SabiSee recognises common objects locally and describes changes aloud. Keep your device in the foreground.</p>
    <div className="vision-layout">
      <div className="vision-preview">
        {active ? <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview for visual assistance"/> : <div className="vision-placeholder"><Camera size={38}/><strong>Camera is off</strong><span>Start only when you are ready.</span></div>}
        <div className="vision-live-label"><span className={active ? 'live-dot' : 'idle-dot'}/>{active ? paused ? 'PAUSED' : 'CAMERA ACTIVE' : 'CAMERA OFF'}</div>
      </div>
      <div className="vision-controls">
        {!active ? <button className="button primary-button" onClick={() => void startCamera()}><Camera size={18}/> Start camera</button> : <>
          <button className="button secondary" onClick={togglePause}>{paused ? <Play size={18}/> : <Pause size={18}/>} {paused ? 'Resume' : 'Pause'}</button>
          <button className="button secondary" onClick={stopCamera}><CameraOff size={18}/> Stop camera</button>
        </>}
        <button className="button secondary" onClick={toggleVoiceCommands} disabled={!active}>{micOn ? <MicOff size={18}/> : <Mic size={18}/>} {micOn ? 'Stop listening' : 'Tap to speak'}</button>
        <button className="button secondary" onClick={() => void observe()} disabled={!active || paused || busy}><RefreshCw size={18}/> Describe scene now</button>
        <button className="button secondary" onClick={() => { if (lastSummary) speakText(lastSummary); else setStatus('No scene description yet.') }} disabled={!lastSummary}><Volume2 size={18}/> Repeat description</button>
      </div>
    </div>
    <div className="vision-status" role="status" aria-live="polite"><strong>What SabiSee sees</strong><p>{status}</p>{busy && <small>Analysing a camera frame…</small>}</div>
    <div className="detected-list"><strong>Recognised objects</strong>{objects.length ? objects.map((item, index) => <span key={`${item.class}-${index}`}>{item.class} · {Math.round(item.score * 100)}%</span>) : <small>No objects recognised yet.</small>}</div>
    <form className="vision-question" onSubmit={event => { event.preventDefault(); askQuestion() }}>
      <label htmlFor="vision-question">Ask about the current view</label>
      <div><input id="vision-question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="What can you see? How many chairs?"/><button className="button primary-button" type="submit" disabled={!active || !question.trim()}>Ask</button></div>
      <small>Answers are limited to objects recognised in the current camera view. This is not a navigation or safety system.</small>
    </form>
    <div className="privacy-note"><span>●</span><p><strong>Privacy and safety.</strong> Camera frames are analysed on this device. This phase does not send video or images to a cloud service. Do not rely on object detection to cross roads, avoid hazards or navigate independently.</p></div>
  </section>
}