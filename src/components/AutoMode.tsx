import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Eye, Mic, MicOff, Pause, Play, Volume2, X, ScanText } from 'lucide-react'
import { readImage } from '../lib/reader'
import { checkCloudReadiness, cloudDescribeFrame, isCloudAvailable, type CloudReadiness } from '../lib/cloud'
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

export default function AutoMode({ onExit, autoStart = false }: Props) {
  const [active, setActive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [speechEnabled, setSpeechEnabled] = useState(true)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('Start the camera to begin Gemini visual assistance.')
  const [readiness, setReadiness] = useState<CloudReadiness>({ available: false, reason: 'Gemini readiness has not been checked yet.' })
  const [lastSummary, setLastSummary] = useState('')
  const [lastChange, setLastChange] = useState('Waiting for the first tap-to-capture image.')
  const [visibleText, setVisibleText] = useState('')
  const [question, setQuestion] = useState('')
  const [lastObservedAt, setLastObservedAt] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recognitionRestartRef = useRef<number | null>(null)
  const listeningWantedRef = useRef(false)
  const recognitionRef = useRef<RecognitionLike | null>(null)
  const lastReadinessAtRef = useRef(0)
  const activeRef = useRef(false)
  const pausedRef = useRef(false)
  const busyRef = useRef(false)
  const autoStartAttemptedRef = useRef(false)
  const speechEnabledRef = useRef(true)
  const readinessRef = useRef<CloudReadiness>({ available: false, reason: 'Gemini readiness has not been checked yet.' })
  const audioContextRef = useRef<AudioContext | null>(null)

  // A short, distinct cue lets the user know the camera is ready or the previous report is finished.
  function playReadyBeep() {
    try {
      const AudioContextConstructor = window.AudioContext
      if (!AudioContextConstructor) return
      const context = audioContextRef.current ?? new AudioContextConstructor()
      audioContextRef.current = context
      const playTone = () => {
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        const startAt = context.currentTime
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(880, startAt)
        gain.gain.setValueAtTime(0.0001, startAt)
        gain.gain.exponentialRampToValueAtTime(0.16, startAt + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.14)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.start(startAt)
        oscillator.stop(startAt + 0.15)
      }
      if (context.state === 'suspended') void context.resume().then(playTone).catch(() => undefined)
      else playTone()
    } catch {
      // Audio feedback is best-effort; visual and spoken status remain available.
    }
  }

  async function refreshReadiness() {
    const result = await checkCloudReadiness()
    readinessRef.current = result
    lastReadinessAtRef.current = Date.now()
    setReadiness(result)
    return result
  }

  useEffect(() => {
    if (autoStart && !autoStartAttemptedRef.current) {
      autoStartAttemptedRef.current = true
      speechEnabledRef.current = true
      setSpeechEnabled(true)
      window.speechSynthesis?.resume()
      speakText(`Auto Mode is on. ${SPOKEN_BRAND_NAME} is opening the camera. When the camera appears, tap the middle of the screen to capture what you want me to see. I will send that picture to Gemini, then read its response aloud.`, 1, () => { void startCamera() })
    }
  }, [autoStart])

  useEffect(() => {
    const handleVisibility = () => { if (document.hidden && activeRef.current) stopCamera() }
    const handleConnection = () => { void refreshReadiness() }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', handleConnection)
    window.addEventListener('offline', handleConnection)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', handleConnection)
      window.removeEventListener('offline', handleConnection)
    }
  }, [])

  useEffect(() => () => {
    activeRef.current = false
    listeningWantedRef.current = false
    if (recognitionRestartRef.current !== null) window.clearTimeout(recognitionRestartRef.current)
    recognitionRef.current?.stop()
    streamRef.current?.getTracks().forEach(track => track.stop())
    stopSpeaking()
    if (audioContextRef.current) void audioContextRef.current.close().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!active || !videoRef.current || !streamRef.current) return
    const video = videoRef.current
    video.srcObject = streamRef.current
    void video.play().then(() => {
      setStatus('Camera ready. Listen for the beep, then tap the middle of the screen to capture an image for Gemini.')
      playReadyBeep()
      if (speechEnabledRef.current) speakText('Camera is ready. Listen for the beep, then tap the middle of the screen to capture.')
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
      setStatus('Camera permission granted. Checking Gemini availability…')
      const result = await refreshReadiness()
      if (!result.available) {
        setStatus(result.reason)
        if (speechEnabledRef.current) speakText(result.reason)
      }
    } catch {
      setStatus('Camera permission was denied or unavailable. Allow camera access in browser settings and try again.')
    }
  }

  async function captureAndDescribe() {
    const video = videoRef.current
    if (!activeRef.current || pausedRef.current || !video || video.readyState < 2 || !video.videoWidth) {
      setStatus('The camera is not ready. Wait for the preview, then tap the middle of the screen again.')
      return
    }
    if (busyRef.current) {
      setStatus('Gemini is still analysing the previous image. Please wait for SabiSee to finish speaking.')
      return
    }
    busyRef.current = true
    setBusy(true)
    stopSpeaking()
    const snapshot = document.createElement('canvas')
    snapshot.width = Math.min(video.videoWidth, 1280)
    snapshot.height = Math.round(snapshot.width * video.videoHeight / video.videoWidth)
    const snapshotContext = snapshot.getContext('2d')
    if (!snapshotContext) {
      busyRef.current = false
      setBusy(false)
      setStatus('Could not capture an image on this device. Please try again.')
      return
    }
    snapshotContext.drawImage(video, 0, 0, snapshot.width, snapshot.height)
    setStatus('Image captured. Sending it to Gemini for analysis…')
    let narrationOwnsLock = false
    try {
      const ready = await refreshReadiness()
      if (!ready.available) throw new Error(ready.reason)
      const description = await cloudDescribeFrame(
        snapshot,
        'Describe this single captured image for a blind or low-vision user. Ground every statement in visible evidence. Start with the main subject or overall scene, then explain important objects, their positions and relationships, and any clearly readable text. Be concise, natural and useful when spoken aloud. Clearly state uncertainty. Do not infer identity or sensitive traits, exact distances, danger, or whether a route is safe.'
      )
      if (!activeRef.current) return
      setLastSummary(description)
      setLastObservedAt(new Date().toLocaleTimeString())
      setLastChange('A still image was captured by the user and analysed by Gemini.')
      setStatus(description)
      narrationOwnsLock = speakSceneReport(description, () => {
        busyRef.current = false
        setBusy(false)
        setStatus('Description finished. Listen for the beep, then tap the middle of the screen to capture another image.')
        playReadyBeep()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gemini could not analyse this image.'
      setStatus(message)
      if (speechEnabledRef.current) speakText(message)
    } finally {
      if (!narrationOwnsLock) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }

  function speakSceneReport(message: string, onEnd?: () => void): boolean {
    if (!speechEnabledRef.current) { onEnd?.(); return false }
    try {
      speakText(message, 1, onEnd, errorMessage => {
        setStatus(errorMessage)
        onEnd?.()
      })
      return true
    } catch {
      setStatus('Gemini described the scene, but spoken playback is unavailable. Check your browser audio settings.')
      onEnd?.()
      return false
    }
  }

  function enableSpokenDescriptions() {
    try {
      window.speechSynthesis?.resume()
      speechEnabledRef.current = true
      setSpeechEnabled(true)
      speakText(lastSummary || 'Spoken descriptions are on. I will describe meaningful camera changes with Gemini.')
      setStatus('Spoken descriptions are on.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Speech playback is unavailable in this browser.')
    }
  }

  function stopCamera() {
    activeRef.current = false
    pausedRef.current = false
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
      setStatus('Visual understanding paused. The camera preview remains visible until you stop the session.')
    } else {
      setStatus('Visual understanding resumed. Tap the middle of the screen when you are ready to capture.')
      if (speechEnabledRef.current) speakText('Visual understanding resumed. Tap the middle of the screen to capture.')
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
    setStatus(isCloudAvailable() ? 'Reading visible text with Gemini. Keep the camera steady…' : 'Gemini is unavailable. Reading visible text with the on-device OCR backup…')
    try {
      const result = await readImage(video, setStatus)
      if (!activeRef.current) return
      if (!result.text) {
        const message = 'I could not read clear text. Move closer, improve the lighting, and hold the camera steady.'
        setStatus(message)
        speakText(message)
        return
      }
      setVisibleText(result.text)
      setStatus(result.source === 'gemini' ? 'Text read with Gemini. Review it below or listen to it.' : 'Text recognised with the on-device OCR backup. Review it below or listen to it.')
      speakText(result.text, 1, undefined, setStatus)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Text recognition failed. Try another view.'
      setStatus(message)
      speakText(message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  async function answerQuestion(value = question) {
    const prompt = value.trim()
    if (!prompt) return
    if (/\b(pause|stop describing|be quiet)\b/i.test(prompt)) { setPause(true); setQuestion(''); return }
    if (/\b(resume|continue describing)\b/i.test(prompt)) { setPause(false); setQuestion(''); return }
    if (/\b(stop camera|exit auto mode)\b/i.test(prompt)) { stopCamera(); setQuestion(''); return }
    if (/\b(read|read text|what is written|read this)\b/i.test(prompt)) { await readTextInView(); setQuestion(''); return }
    const video = videoRef.current
    if (!activeRef.current || pausedRef.current || !video || video.readyState < 2) {
      setStatus('Start or resume the camera before asking Gemini about the view.')
      return
    }
    if (busyRef.current) { setStatus('I am still processing the previous request. Please wait a moment.'); return }
    busyRef.current = true
    setBusy(true)
    setStatus('Sending your question with one current camera image to Gemini…')
    try {
      const ready = await refreshReadiness()
      if (!ready.available) throw new Error(ready.reason)
      const answer = await cloudDescribeFrame(
        video,
        'Answer the user using only evidence visible in this camera image. State uncertainty plainly. Do not infer identity or sensitive traits, exact distances, danger, or route safety. If the requested detail is not visible, say so.',
        prompt
      )
      if (!activeRef.current) return
      setLastSummary(answer)
      setStatus(answer)
      setQuestion('')
      if (speechEnabledRef.current) speakText(answer, 1, undefined, setStatus)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gemini could not answer this question.'
      setStatus(message)
      if (speechEnabledRef.current) speakText(message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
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
          if (!transcript || isSpeaking()) continue
          void answerQuestion(transcript)
        }
      }
      recognition.onerror = event => {
        setStatus(`Voice input issue: ${event.error}. Gemini visual assistance will keep running; use the voice button to retry if needed.`)
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') listeningWantedRef.current = false
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        if (listeningWantedRef.current && activeRef.current) {
          recognitionRestartRef.current = window.setTimeout(() => {
            try { recognition.start() } catch { setMicOn(false) }
          }, 600)
        } else setMicOn(false)
      }
      recognitionRef.current = recognition
      recognition.start()
      setMicOn(true)
      setStatus('I am listening. Ask about what Gemini can see, or say pause, resume, read text, or stop camera.')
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
    } else startVoiceCommands()
  }

  return <section className="workspace vision-workspace">
    <div className="section-heading">
      <div><div className="eyebrow"><Eye size={14}/> SABISEE LIVE UNDERSTANDING</div><h1>Auto Mode.</h1></div>
      <button className="icon-button" onClick={onExit} aria-label="Exit Auto Mode"><X/></button>
    </div>
    <p className="lead">Gemini describes the live camera view and answers questions grounded in a still image. Text reading keeps an on-device OCR backup when Gemini is unavailable.</p>
    <CloudConsent/>
    <div className="vision-layout">
      <div className="vision-preview">
        {active ? <>
          <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview for Gemini visual assistance"/>
          {!paused && <button className="capture-center-button" type="button" onClick={() => void captureAndDescribe()} disabled={busy} aria-label="Capture image and ask Gemini to describe it">
            <Camera size={30}/><strong>{busy ? 'Analysing…' : 'Tap here to capture'}</strong><span>{busy ? 'Please wait for the spoken response' : 'Gemini will describe what is in view'}</span>
          </button>}
        </> : <div className="vision-placeholder"><Camera size={38}/><strong>Camera is off</strong><span>Start only when you are ready.</span></div>}
        <div className="vision-live-label"><span className={active ? 'live-dot' : 'idle-dot'}/>{active ? paused ? 'PAUSED' : busy ? 'GEMINI ANALYSING' : 'READY · TAP TO CAPTURE' : 'CAMERA OFF'}</div>
      </div>
      <div className="vision-controls">
        <button className="button secondary" onClick={enableSpokenDescriptions} aria-pressed={speechEnabled}><Volume2 size={18}/> {speechEnabled ? 'Repeat / enable voice descriptions' : 'Enable spoken descriptions'}</button>
        {!active ? <button className="button primary-button" onClick={() => void startCamera()}><Camera size={18}/> Start camera</button> : <>
          <button className="button secondary" onClick={togglePause}>{paused ? <Play size={18}/> : <Pause size={18}/>} {paused ? 'Resume' : 'Pause'}</button>
          <button className="button secondary" onClick={stopCamera}><CameraOff size={18}/> Stop camera</button>
        </>}
        <button className="button secondary" onClick={toggleVoiceCommands} disabled={!active || paused}>{micOn ? <MicOff size={18}/> : <Mic size={18}/>} {micOn ? 'Stop listening' : 'Start voice conversation'}</button>
        <button className="button primary-button" onClick={() => void captureAndDescribe()} disabled={!active || paused || busy}><Camera size={18}/> Capture and describe</button>
        <button className="button secondary" onClick={() => void readTextInView()} disabled={!active || paused || busy}><ScanText size={18}/> Read text in view</button>
        <button className="button secondary" onClick={() => { if (lastSummary) speakText(lastSummary); else setStatus('No Gemini description yet.') }} disabled={!lastSummary}><Volume2 size={18}/> Repeat description</button>
      </div>
    </div>
    <div className="vision-status" role="status" aria-live="polite">
      <strong>Gemini availability</strong><p>{readiness.reason}</p><small>{status}</small>
      {busy && <small>Processing one captured image. Wait until SabiSee finishes speaking before capturing again.</small>}
      {lastObservedAt && <small>Last Gemini description: {lastObservedAt}</small>}
    </div>
    <div className="vision-status"><strong>What Gemini sees</strong><p>{lastSummary || 'No scene description yet. Start the camera when you are ready.'}</p></div>
    <div className="vision-status"><strong>Capture workflow</strong><p>{lastChange}</p><small>Nothing is sent to Gemini until you tap the capture area. Each tap sends one still image; the camera is not continuously analysed or streamed.</small></div>
    <div className="vision-text-panel">
      <div><strong>Text in view</strong><button className="button secondary" onClick={() => visibleText && speakText(visibleText)} disabled={!visibleText}><Volume2 size={16}/> Listen</button></div>
      {visibleText ? <p>{visibleText}</p> : <small>Choose “Read text in view” to recognise printed or displayed text.</small>}
    </div>
    <form className="vision-question" onSubmit={event => { event.preventDefault(); void answerQuestion() }}>
      <label htmlFor="vision-question">Ask Gemini about the current view</label>
      <div><input id="vision-question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="What is in front of me? Read the sign. Describe the room."/><button className="button primary-button" type="submit" disabled={!active || paused || !question.trim() || busy}>Ask Gemini</button></div>
      <small>Your question is sent with one still camera image. Gemini can be wrong; it does not provide hazard detection, navigation, distance measurement or road-crossing advice.</small>
    </form>
    <CloudAssist
      getCurrentFrame={captureCurrentFrame}
      localContext={`Latest Gemini scene description: ${lastSummary}\nRecognised text: ${visibleText}\nLast scene update: ${lastChange}`}
    />
    <div className="privacy-note"><span>●</span><p><strong>Privacy and safety.</strong> Auto Mode does not run an on-device object detector. With Gemini enabled and online, SabiSee sends selected still camera images for scene descriptions and image-grounded questions; it does not stream video. Text reading can fall back to on-device Tesseract OCR. Do not rely on SabiSee to detect hazards, cross roads or navigate independently.</p></div>
    <canvas ref={canvasRef} hidden/>
  </section>
}
