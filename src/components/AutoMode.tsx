import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Eye, Mic, MicOff, Pause, Play, RefreshCw, Volume2, X, ScanText } from 'lucide-react'
import { detectObjects, type DetectedObject } from '../lib/vision'
import { readImage } from '../lib/reader'
import { cloudDescribeFrame, isCloudAvailable } from '../lib/cloud'
import { estimateCentralColour } from '../lib/scene'
import { speakText, stopSpeaking, isSpeaking, SPOKEN_BRAND_NAME } from '../lib/speech'
import CloudAssist from './CloudAssist'
import CloudConsent from './CloudConsent'

type Props = { onExit: () => void; autoStart?: boolean }
type RecognitionResult = { 0: { transcript: string }; isFinal: boolean }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }
type RecognitionLike = {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null; start: () => void; stop: () => void
}
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => RecognitionLike
  webkitSpeechRecognition?: new () => RecognitionLike
}

function positionOf(item: DetectedObject, width: number, height: number) {
  const x = item.bbox[0] + item.bbox[2] / 2
  const y = item.bbox[1] + item.bbox[3] / 2
  const horizontal = x < width / 3 ? 'left' : x > width * 2 / 3 ? 'right' : 'centre'
  const vertical = y < height / 3 ? 'upper' : y > height * 2 / 3 ? 'lower' : 'middle'
  return vertical === 'middle' ? horizontal : `${vertical} ${horizontal}`
}
function describe(items: DetectedObject[], width: number, height: number) {
  if (!items.length) return 'I cannot confidently identify familiar objects in the current view.'
  return `I can identify ${items.slice(0, 6).map(item => `${item.class} around the ${positionOf(item, width, height)}`).join(', ')}.`
}
// Gemini is called at most this often for automatic scene narration, to respect free-tier limits and battery.
const CLOUD_NARRATION_GAP_MS = 10_000

export default function AutoMode({ onExit, autoStart = false }: Props) {
  const [active, setActive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [speechEnabled, setSpeechEnabled] = useState(true)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('Start the camera to begin live visual assistance.')
  const [objects, setObjects] = useState<DetectedObject[]>([])
  const [lastSummary, setLastSummary] = useState('')
  const [lastChange, setLastChange] = useState('No scene changes have been recorded yet.')
  const [visibleText, setVisibleText] = useState('')
  const [question, setQuestion] = useState('')
  const [lastObservedAt, setLastObservedAt] = useState('')
  const [lastColour, setLastColour] = useState('Not measured yet.')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const recognitionRestartRef = useRef<number | null>(null)
  const listeningWantedRef = useRef(false)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const lastSpokenRef = useRef('')
  const lastDetectionRef = useRef('')
  const hasObservedRef = useRef(false)
  const lastCloudAtRef = useRef(0)
  const activeRef = useRef(false)
  const pausedRef = useRef(false)
  const busyRef = useRef(false)
  const autoStartAttemptedRef = useRef(false)
  const speechEnabledRef = useRef(true)

  useEffect(() => {
    if (autoStart && !autoStartAttemptedRef.current) {
      autoStartAttemptedRef.current = true
      // Auto Mode is entered only after the user has accepted the launch prompt.
      // Enable narration immediately; the first camera observation will be spoken.
      speechEnabledRef.current = true
      setSpeechEnabled(true)
      window.speechSynthesis?.resume()
      speakText(`Auto Mode activated. ${SPOKEN_BRAND_NAME} is opening the camera and will describe what it captures.`, 1, () => { void startCamera() })
    }
  }, [autoStart])

  useEffect(() => {
    const handleVisibility = () => { if (document.hidden && activeRef.current) stopCamera() }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])
  useEffect(() => () => {
    activeRef.current = false
    if (timerRef.current !== null) window.clearInterval(timerRef.current)
    listeningWantedRef.current = false
    if (recognitionRestartRef.current !== null) window.clearTimeout(recognitionRestartRef.current)
    recognitionRef.current?.stop()
    streamRef.current?.getTracks().forEach(track => track.stop())
    stopSpeaking()
  }, [])

  // Attach after React mounts the video element. The preview is conditional on active.
  useEffect(() => {
    if (!active || !videoRef.current || !streamRef.current) return
    const video = videoRef.current
    video.srcObject = streamRef.current
    void video.play().then(() => {
      setStatus('Camera ready. SabiSee is analysing the scene and listening for your voice.')
      void observe()
    }).catch(() => setStatus('The camera opened, but the preview could not start. Try restarting the camera.'))
  }, [active])

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('Camera is not supported in this browser. Use Scan a page or upload an image from the Reader.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      })
      streamRef.current = stream
      activeRef.current = true
      pausedRef.current = false
      setPaused(false)
      setActive(true)
      setStatus('Camera permission granted. Preparing visual understanding and voice conversation…')
      startVoiceCommands()
    } catch {
      setStatus('Camera permission was denied or unavailable. Allow camera access in browser settings and try again.')
    }
  }

  // Asks Gemini for a richer description of the current frame. Returns null (so the local summary is used)
  // when cloud AI is off, offline, rate-limited by our own gap, or the request fails.
  async function cloudNarration(video: HTMLVideoElement, localSummary: string, force = false) {
    if (!isCloudAvailable() || (!force && Date.now() - lastCloudAtRef.current < CLOUD_NARRATION_GAP_MS)) return null
    lastCloudAtRef.current = Date.now()
    setStatus('Asking Gemini for a fuller description…')
    try { return await cloudDescribeFrame(video, `Local object detector: ${localSummary}`) } catch { return null }
  }

  async function observe(force = false) {
    const video = videoRef.current
    if (force && busyRef.current) { setStatus('Still analysing the scene. Please wait a moment.'); return }
    if (!activeRef.current || pausedRef.current || busyRef.current || (!force && isSpeaking()) || !video || video.readyState < 2) return
    busyRef.current = true
    setBusy(true)
    try {
      const found = await detectObjects(video, setStatus)
      if (!activeRef.current) return
      setObjects(found)
      const colour = estimateCentralColour(video)
      const colourSummary = colour ? `The central part of the view appears mostly ${colour}.` : 'I could not estimate the central-view colour.'
      setLastColour(colour ?? 'Not available in this frame.')
      const summary = `${describe(found, video.videoWidth || 1, video.videoHeight || 1)} ${colourSummary}`
      setLastSummary(summary)
      setLastObservedAt(new Date().toLocaleTimeString())
      // Compare object types and counts, not bounding-box positions: tiny camera/model jitters must not trigger repeated narration.
      const signature = found.map(item => item.class).sort().join('|')
      if (force) {
        // The user explicitly asked for a description, so always speak one.
        const rich = await cloudNarration(video, summary, true)
        if (!activeRef.current) return
        const spoken = rich ?? summary
        setLastSummary(spoken)
        setStatus(spoken)
        hasObservedRef.current = true
        lastDetectionRef.current = signature
        lastSpokenRef.current = signature
        speakSceneReport(spoken)
        return
      }
      if (!hasObservedRef.current || signature !== lastDetectionRef.current) {
        const isFirstObservation = !hasObservedRef.current
        hasObservedRef.current = true
        if (!isFirstObservation) {
          const previous = lastDetectionRef.current.split('|').filter(Boolean)
          const current = signature.split('|').filter(Boolean)
          const added = current.filter(label => !previous.includes(label))
          const removed = previous.filter(label => !current.includes(label))
          const parts: string[] = []
          if (added.length) parts.push(`newly detected ${added.join(', ')}`)
          if (removed.length) parts.push(`no longer detected ${removed.join(', ')}`)
          const change = parts.length ? `Scene update: ${parts.join('; ')}.` : 'The recognised object mix has changed.'
          setLastChange(change)
          setStatus(change)
          if (signature !== lastSpokenRef.current) {
            lastSpokenRef.current = signature
            const rich = await cloudNarration(video, summary)
            if (!activeRef.current) return
            if (rich) { setLastSummary(rich); setStatus(rich) }
            speakSceneReport(rich ?? `Object captured. ${change} ${summary}`)
          }
        } else {
          // Speak the first observation even when no supported object is recognised.
          // This confirms that live analysis is running for screen-reader users.
          setStatus(summary)
          lastSpokenRef.current = signature
          const rich = await cloudNarration(video, summary)
          if (!activeRef.current) return
          if (rich) { setLastSummary(rich); setStatus(rich) }
          speakSceneReport(rich ?? `Object captured. Here is what I can see. ${summary}`)
        }
        lastDetectionRef.current = signature
      } else {
        setStatus(summary)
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
      if (timerRef.current !== null) window.clearInterval(timerRef.current)
      timerRef.current = null
      return
    }
    timerRef.current = window.setInterval(() => void observe(), 4000)
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [active, paused])

  function speakSceneReport(message: string) {
    if (!speechEnabledRef.current) return
    try {
      speakText(message, 1, undefined, setStatus)
    } catch {
      setStatus('I detected a scene, but spoken playback is unavailable. Check your browser audio settings.')
    }
  }

  function enableSpokenDescriptions() {
    try {
      window.speechSynthesis?.resume()
      speechEnabledRef.current = true
      setSpeechEnabled(true)
      const message = lastSummary || 'Spoken descriptions are on. I will describe the camera view as it changes.'
      speakText(message)
      setStatus('Spoken descriptions are on.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Speech playback is unavailable in this browser.')
    }
  }

  function stopCamera() {
    activeRef.current = false
    pausedRef.current = false
    if (timerRef.current !== null) window.clearInterval(timerRef.current)
    timerRef.current = null
    listeningWantedRef.current = false
    if (recognitionRestartRef.current !== null) window.clearTimeout(recognitionRestartRef.current)
    recognitionRestartRef.current = null
    recognitionRef.current?.stop()
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setMicOn(false)
    setActive(false)
    setPaused(false)
    stopSpeaking()
    setStatus('Camera stopped. Your camera session has ended.')
  }
  function setPause(next: boolean) {
    pausedRef.current = next
    setPaused(next)
    if (next) {
      stopSpeaking()
      setStatus('Visual analysis paused. Camera preview remains visible until you stop the session.')
    } else {
      setStatus('Visual analysis resumed.')
      void observe()
    }
  }
  function togglePause() { setPause(!pausedRef.current) }

  async function captureCurrentFrame() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!activeRef.current || pausedRef.current || !video || !canvas || video.readyState < 2 || !video.videoWidth) {
      throw new Error('Start or resume the camera before including a still image.')
    }
    canvas.width = Math.min(video.videoWidth, 1280)
    canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Still-image capture is unavailable in this browser.')
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.72)
  }

  async function readTextInView() {
    const video = videoRef.current
    if (!activeRef.current || !video || video.readyState < 2 || busyRef.current) {
      setStatus('Wait for the camera preview to be ready, then try reading the text again.')
      return
    }
    busyRef.current = true
    setBusy(true)
    setStatus(isCloudAvailable() ? 'Reading visible text with Gemini. Keep the camera steady…' : 'Reading visible text on this device. Keep the camera steady…')
    try {
      const { text, source } = await readImage(video, setStatus)
      if (!activeRef.current) return
      if (!text) {
        const message = 'I could not read clear text. Move closer, improve the lighting, and hold the camera steady.'
        setStatus(message)
        speakText(message)
        return
      }
      setVisibleText(text)
      setStatus(source === 'gemini' ? 'Text read with Gemini. Review it below or listen to it.' : 'Text recognised on this device. Review it below or listen to it.')
      speakText(text, 1, undefined, setStatus)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Text recognition failed. Try another view.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function answerQuestion(value = question) {
    const q = value.trim().toLowerCase()
    if (!q) return
    if (q.includes('currency') || q.includes('money') || q.includes('naira') || q.includes('banknote') || q.includes('bank note')) {
      const answer = visibleText
        ? `The local text reader found: ${visibleText}. I cannot verify that this is genuine currency, reliably identify a denomination, or check whether a note is counterfeit.`
        : 'I cannot reliably identify currency notes. You can choose Read text in view to hear visible printed words or numbers, but verify any denomination independently.'
      setStatus(answer)
      speakText(answer)
      setQuestion('')
      return
    }
    if (q.includes('read') || q.includes('text') || q.includes('say') || q.includes('written')) {
      void readTextInView()
      setQuestion('')
      return
    }
    let answer = lastSummary || 'I have not identified anything in the current view yet.'
    if (/\b(hello|hi|hey|good morning|good afternoon|good evening)\b/.test(q)) {
      answer = 'Hello. I am here and listening. You can ask me to describe the view, count recognised objects, estimate the central colour, or read visible text.'
    } else if (/\b(thank you|thanks)\b/.test(q)) {
      answer = 'You are welcome. I am still here and listening.'
    } else if (q.includes('change') || q.includes('different') || q.includes('new')) {
      answer = lastChange
    } else if (q.includes('colour') || q.includes('color')) {
      answer = `The central part of the view appears mostly ${lastColour.toLowerCase()}. This is a rough scene-colour estimate, not the colour of a specific object.`
    } else if (q.includes('how many') || q.includes('count')) {
      const counts = objects.reduce<Record<string, number>>((acc, item) => {
        acc[item.class] = (acc[item.class] ?? 0) + 1
        return acc
      }, {})
      answer = Object.keys(counts).length
        ? Object.entries(counts).map(([name, count]) => `${count} ${name}${count > 1 ? 's' : ''}`).join(', ')
        : 'I cannot count any recognised objects right now.'
    } else if (q.includes('where') || q.includes('position') || q.includes('left') || q.includes('right')) {
      const width = videoRef.current?.videoWidth ?? 1
      answer = objects.length ? objects.slice(0, 6).map(item => `${item.class} around the ${positionOf(item, width, videoRef.current?.videoHeight ?? 1)}`).join('; ') : 'I cannot locate recognised objects right now.'
    } else if (q.includes('safe') || q.includes('walk') || q.includes('cross') || q.includes('obstacle') || q.includes('danger')) {
      answer = 'I cannot reliably identify hazards or decide whether a route is safe. Please use your usual mobility aid and trusted navigation support.'
    } else if (q.includes('describe') || q.includes('see') || q.includes('view')) {
      answer = lastSummary || answer
    }
    setStatus(answer)
    speakText(answer)
    setQuestion('')
  }

  function startVoiceCommands() {
    const Recognition = (window as RecognitionWindow).SpeechRecognition ?? (window as RecognitionWindow).webkitSpeechRecognition
    if (!Recognition) {
      setStatus('Voice commands are not supported by this browser. Use the on-screen question field and controls instead.')
      return
    }
    if (listeningWantedRef.current) return
    listeningWantedRef.current = true
    try {
      const recognition = new Recognition()
      recognition.lang = 'en-NG'
      recognition.continuous = true
      recognition.interimResults = false
      recognition.onresult = event => {
        for (let index = event.resultIndex; index < event.results.length; index++) {
          const result = event.results[index]
          if (!result.isFinal) continue
          const transcript = result[0]?.transcript?.trim() ?? ''
          if (!transcript) continue
          // Ignore anything heard while SabiSee itself is speaking, so the mic does not react to the app's own voice.
          if (isSpeaking()) continue
          const command = transcript.toLowerCase()
          if (command.includes('pause')) setPause(true)
          else if (command.includes('resume') || command.includes('continue')) setPause(false)
          else if (command.includes('stop camera') || command.includes('exit auto mode')) stopCamera()
          else answerQuestion(transcript)
        }
      }
      recognition.onerror = event => {
        setStatus(`Voice input issue: ${event.error}. I will keep visual assistance running; use the voice button to retry if needed.`)
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') listeningWantedRef.current = false
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        if (listeningWantedRef.current && activeRef.current) {
          recognitionRestartRef.current = window.setTimeout(() => {
            try { recognition.start() } catch { setMicOn(false) }
          }, 600)
        } else {
          setMicOn(false)
        }
      }
      recognitionRef.current = recognition
      recognition.start()
      setMicOn(true)
      setStatus('I am listening. Speak naturally; you can ask about the camera view or say pause, resume, or stop camera.')
    } catch {
      listeningWantedRef.current = false
      setMicOn(false)
      setStatus('Could not start voice input. Use the voice button or on-screen question field instead.')
    }
  }

  function toggleVoiceCommands() {
    if (listeningWantedRef.current) {
      listeningWantedRef.current = false
      if (recognitionRestartRef.current !== null) window.clearTimeout(recognitionRestartRef.current)
      recognitionRestartRef.current = null
      recognitionRef.current?.stop()
      setMicOn(false)
      setStatus('Voice listening paused. Tap the voice button to talk again.')
    } else {
      startVoiceCommands()
    }
  }

  return <section className="workspace vision-workspace">
    <div className="section-heading">
      <div><div className="eyebrow"><Eye size={14}/> SABISEE LIVE UNDERSTANDING</div><h1>Auto Mode.</h1></div>
      <button className="icon-button" onClick={onExit} aria-label="Exit Auto Mode"><X/></button>
    </div>
    <p className="lead">Explore a live view with local object recognition, approximate object positions and colour cues, read visible text, and hear updates when recognised objects change. Keep your device in the foreground.</p>
    <CloudConsent/>
    <div className="vision-layout">
      <div className="vision-preview">
        {active ? <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview for visual assistance"/> : <div className="vision-placeholder"><Camera size={38}/><strong>Camera is off</strong><span>Start only when you are ready.</span></div>}
        <div className="vision-live-label"><span className={active ? 'live-dot' : 'idle-dot'}/>{active ? paused ? 'PAUSED' : 'CAMERA ACTIVE' : 'CAMERA OFF'}</div>
      </div>
      <div className="vision-controls">
        <button className="button secondary" onClick={enableSpokenDescriptions} aria-pressed={speechEnabled}><Volume2 size={18}/> {speechEnabled ? 'Repeat / enable voice descriptions' : 'Enable spoken descriptions'}</button>
        {!active ? <button className="button primary-button" onClick={() => void startCamera()}><Camera size={18}/> Start camera</button> : <>
          <button className="button secondary" onClick={togglePause}>{paused ? <Play size={18}/> : <Pause size={18}/>} {paused ? 'Resume' : 'Pause'}</button>
          <button className="button secondary" onClick={stopCamera}><CameraOff size={18}/> Stop camera</button>
        </>}
        <button className="button secondary" onClick={toggleVoiceCommands} disabled={!active || paused}>{micOn ? <MicOff size={18}/> : <Mic size={18}/>} {micOn ? 'Stop listening' : 'Start voice conversation'}</button>
        <button className="button secondary" onClick={() => void observe(true)} disabled={!active || paused || busy}><RefreshCw size={18}/> Describe scene now</button>
        <button className="button secondary" onClick={() => void readTextInView()} disabled={!active || paused || busy}><ScanText size={18}/> Read text in view</button>
        <button className="button secondary" onClick={() => { if (lastSummary) speakText(lastSummary); else setStatus('No scene description yet.') }} disabled={!lastSummary}><Volume2 size={18}/> Repeat description</button>
      </div>
    </div>
    <div className="vision-status" role="status" aria-live="polite">
      <strong>What SabiSee sees</strong><p>{status}</p>
      {busy && <small>Analysing locally…</small>}
      {lastObservedAt && <small>Last object observation: {lastObservedAt}</small>}
    </div>
    <div className="detected-list">
      <strong>Recognised objects</strong>
      {objects.length ? objects.map((item, index) => <span key={`${item.class}-${index}`}>{item.class} · {Math.round(item.score * 100)}%</span>) : <small>No objects recognised yet.</small>}
    </div>
    <div className="vision-status"><strong>Scene changes</strong><p>{lastChange}</p></div>
    <div className="vision-status"><strong>Colour cue</strong><p>Central view estimate: {lastColour}</p><small>This is a rough average of the central image area; it does not identify the colour of a particular object.</small></div>
    <div className="vision-text-panel">
      <div><strong>Text in view</strong><button className="button secondary" onClick={() => visibleText && speakText(visibleText)} disabled={!visibleText}><Volume2 size={16}/> Listen</button></div>
      {visibleText ? <p>{visibleText}</p> : <small>Choose “Read text in view” to recognise nearby printed or displayed English text.</small>}
    </div>
    <form className="vision-question" onSubmit={event => { event.preventDefault(); answerQuestion() }}>
      <label htmlFor="vision-question">Ask about the current view</label>
      <div><input id="vision-question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="What can you see? What changed? Read the text."/><button className="button primary-button" type="submit" disabled={!active || paused || !question.trim()}>Ask</button></div>
      <small>Questions use local object labels, rough positions, a central-view colour estimate and text recognised from a frame. Currency, people and specific object attributes are not independently verified.</small>
    </form>
    <CloudAssist
      getCurrentFrame={captureCurrentFrame}
      localContext={[`Local scene summary: ${lastSummary}`, `Recognised text: ${visibleText}`, `Scene update: ${lastChange}`, `Recognised objects: ${objects.map(item => item.class).join(', ')}`, `Estimated central-view colour: ${lastColour}`].join('\n')}
    />
    <div className="privacy-note"><span>●</span><p><strong>Privacy and safety.</strong> Object detection runs on this device using ONNX Runtime Web, with a TensorFlow model as fallback. If you have turned on Gemini cloud AI and you are online, a still frame is sent to Google when you ask for a description or text, and at most about every ten seconds when the scene changes. Video is never streamed. Offline, or with cloud AI off, everything stays on this device. Do not rely on SabiSee to detect hazards, cross roads or navigate independently.</p></div>
    <canvas ref={canvasRef} hidden/>
  </section>
}
