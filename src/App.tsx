import { useEffect, useRef, useState } from 'react'
import { Camera, FileImage, BookOpen, Eye, Play, Pause, Square, Volume2, Type, Contrast, SlidersHorizontal, ChevronLeft, Save, Headphones, Mic, Cloud } from 'lucide-react'
import { readImage } from './lib/reader'
import { warmUpOcr } from './lib/ocr'
import { getCloudConsent, setCloudConsent, isCloudAvailable, type CloudConsent as CloudConsentValue } from './lib/cloud'
import CloudConsent from './components/CloudConsent'
import AutoMode from './components/AutoMode'
import { canSpeak, speakText, stopSpeaking, pauseSpeaking, resumeSpeaking, SPOKEN_BRAND_NAME } from './lib/speech'
import { listDocuments, saveDocument, deleteDocument, importDocuments, type SavedDocument } from './lib/storage'
import { getDeviceReadiness } from './lib/deviceSupport'
import { createReadingInsight, type ReadingInsight } from './lib/readingTools'

type Screen = 'home' | 'reader' | 'library' | 'settings' | 'auto'
export default function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine)
  const [cloudConsent, setCloudConsentState] = useState<CloudConsentValue>(() => getCloudConsent())
  const [launchStage, setLaunchStage] = useState<'tap' | 'question' | 'done'>('tap')
  const launchRecognitionRef = useRef<any>(null)
  const [autoStart, setAutoStart] = useState(false)
  const [text, setText] = useState('')
  const [title, setTitle] = useState('Untitled reading')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState('Ready when you are.')
  const [rate, setRate] = useState(1)
  const [large, setLarge] = useState(false)
  const [contrast, setContrast] = useState(false)
  const [insight, setInsight] = useState<ReadingInsight | null>(null)
  const [docs, setDocs] = useState<SavedDocument[]>([])
  const [currentDocId, setCurrentDocId] = useState<string | null>(null)
  const [libraryQuery, setLibraryQuery] = useState('')
  const [backupBusy, setBackupBusy] = useState(false)
  const backupInputRef = useRef<HTMLInputElement>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    void refreshDocs()
    const updateConnection = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    // While online, quietly prepare the on-device reader so the offline backup is cached and ready.
    const warmUp = window.setTimeout(() => { if (navigator.onLine) warmUpOcr() }, 4000)
    return () => {
      window.clearTimeout(warmUp)
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
      streamRef.current?.getTracks().forEach(t => t.stop())
      launchRecognitionRef.current?.stop?.()
      stopSpeaking()
    }
  }, [])
  async function refreshDocs() { try { setDocs(await listDocuments()) } catch { /* Storage may be unavailable in private browsing. */ } }
  // Show a message and also say it aloud, so blind users are never left with silent failures.
  function announce(value: string) { setMessage(value); try { speakText(value, 1) } catch { /* The visible message remains. */ } }
  // Attach the camera stream after React has mounted the <video> element (a requestAnimationFrame can run too early).
  useEffect(() => {
    if (cameraOn && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current
  }, [cameraOn])
  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) { setMessage('Camera is unavailable here. Please upload an image instead.'); fileRef.current?.click(); return }
    try {
      // Ask for a high-resolution frame: small text is unreadable at the browser's default 640x480.
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      try { await stream.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet] }) } catch { /* Continuous focus is not supported on every device. */ }
      streamRef.current = stream
      setCameraOn(true)
      setMessage('Camera ready. Position the page and capture.')
    } catch { setMessage('Camera permission was not granted. You can still upload a photo.'); fileRef.current?.click() }
  }
  function closeCamera() { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; setCameraOn(false) }
  async function processImage(blob: Blob) {
    setBusy(true); setProgress(0)
    setMessage(isCloudAvailable() ? 'Reading the page with Gemini…' : 'Reading the image on this device…')
    try {
      const result = await readImage(blob, setMessage, setProgress)
      if (!result.text) { announce('No text found. Try better lighting and a sharper image.'); return }
      setText(result.text); setTitle('New reading'); setCurrentDocId(null); setInsight(null); setScreen('reader')
      setMessage(result.source === 'gemini' ? 'Text read with Gemini. Reading it aloud now.' : 'Text extracted on this device. Reading it aloud now.')
      // Start reading straight away: a blind user should not have to find the Play button first.
      try { speakText(result.text, rate, () => setMessage('Finished reading.'), setMessage) } catch (e) { setMessage(e instanceof Error ? e.message : 'Speech is unavailable.') }
    } catch (error) { announce(error instanceof Error ? error.message : 'Reading failed. Try another image.') }
    finally { setBusy(false) }
  }
  async function capture() {
    const video = videoRef.current, canvas = canvasRef.current
    if (!video || !canvas || !video.videoWidth) { announce('The camera is not ready yet. Wait a moment and try capturing again.'); return }
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    closeCamera()
    canvas.toBlob(blob => { if (blob) void processImage(blob) }, 'image/jpeg', .92)
  }
  function upload(file?: File) { if (file) void processImage(file) }
  async function saveCurrent() {
    if (!text.trim()) return
    const doc = { id: currentDocId ?? crypto.randomUUID(), title: title.trim() || 'Untitled reading', text, updatedAt: Date.now() }
    try { await saveDocument(doc); setCurrentDocId(doc.id); await refreshDocs(); setMessage('Reading saved on this device.') }
    catch { setMessage('Could not save locally in this browser.') }
  }
  function openDoc(doc: SavedDocument) { setCurrentDocId(doc.id); setTitle(doc.title); setText(doc.text); setInsight(null); setScreen('reader') }
  async function removeDoc(doc: SavedDocument) { try { await deleteDocument(doc.id); if (currentDocId === doc.id) setCurrentDocId(null); await refreshDocs(); setMessage('Reading deleted from this device.') } catch { setMessage('Could not delete this reading in the current browser.') } }
  async function exportLibrary() { setBackupBusy(true); try { const backup = { format: 'sabisee-library', version: 1, exportedAt: new Date().toISOString(), documents: await listDocuments() }; const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'sabisee-library-backup.json'; link.click(); URL.revokeObjectURL(url); setMessage('Library backup exported.') } catch { setMessage('Could not export the library.') } finally { setBackupBusy(false) } }
  async function importLibrary(file?: File) { if (!file) return; setBackupBusy(true); try { const parsed: unknown = JSON.parse(await file.text()); if (!parsed || typeof parsed !== 'object' || !('format' in parsed) || parsed.format !== 'sabisee-library' || !('version' in parsed) || parsed.version !== 1 || !('documents' in parsed) || !Array.isArray(parsed.documents)) throw new Error('This is not a supported SabiSee backup.'); const imported = parsed.documents.filter((item): item is SavedDocument => !!item && typeof item === 'object' && 'id' in item && typeof item.id === 'string' && 'title' in item && typeof item.title === 'string' && 'text' in item && typeof item.text === 'string' && 'updatedAt' in item && typeof item.updatedAt === 'number'); if (imported.length !== parsed.documents.length) throw new Error('The backup contains invalid reading records.'); await importDocuments(imported); await refreshDocs(); setMessage(imported.length + ' readings restored. Existing matching IDs were updated.') } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not restore this backup.') } finally { setBackupBusy(false); if (backupInputRef.current) backupInputRef.current.value = '' } }
  function play() { try { speakText(text, rate, () => setMessage('Finished reading.'), setMessage); setMessage('Reading aloud.') } catch (e) { setMessage(e instanceof Error ? e.message : 'Speech is unavailable.') } }
  function changeCloudConsent(next: CloudConsentValue) { setCloudConsent(next); setCloudConsentState(next) }
  function generateInsight() { const result = createReadingInsight(text); setInsight(result); setMessage(result.summary ? 'Local reading insights are ready.' : result.note) }
  function beginVoiceChoice() {
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognitionAPI) {
      setMessage('Voice replies are not supported in this browser. Please tap Yes or No.')
      return
    }
    try {
      const recognition = new SpeechRecognitionAPI()
      launchRecognitionRef.current = recognition
      recognition.lang = 'en-NG'
      recognition.continuous = false
      recognition.interimResults = false
      recognition.onresult = (event: any) => {
        const answer = String(event.results?.[0]?.[0]?.transcript || '').toLowerCase().trim()
        if (/\b(yes|yeah|yep|sure|okay|ok|start|please)\b/.test(answer)) chooseAutoMode()
        else if (/\b(no|nope|not now|later)\b/.test(answer)) declineAutoMode()
        else {
          setMessage('I did not catch that. Please say yes or no, or tap a choice.')
          speakText('Sorry, I did not catch that. Please say yes or no.')
        }
      }
      recognition.onerror = () => setMessage('I could not hear your reply. Please tap Yes or No.')
      recognition.onend = () => { launchRecognitionRef.current = null }
      recognition.start()
      setMessage('Listening. Please say yes or no.')
    } catch {
      setMessage('Voice input could not start. Please tap Yes or No.')
    }
  }
  function startLaunchConversation() {
    if (launchStage !== 'tap') return
    setLaunchStage('question')
    setMessage('Welcome message playing. Listening for your choice next.')
    try {
      speakText(`Welcome to ${SPOKEN_BRAND_NAME}. Tap anywhere to begin. I can read printed pages and text aloud, or describe your surroundings using Auto Mode. Would you like me to activate Auto Mode? Please say yes or no.`, 1, beginVoiceChoice)
    } catch {
      setMessage('Would you like to activate Auto Mode? Say yes or no, or tap one of the choices.')
    }
  }
  function playWelcome() {
    try { speakText(`Welcome to ${SPOKEN_BRAND_NAME}. I can read printed pages and text aloud, and I can describe your surroundings in Auto Mode. Would you like to try Auto Mode now? Choose Yes to start, or No to continue to the reading home screen.`); setMessage('Welcome message playing. Would you like to try Auto Mode?') }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Speech is unavailable.') }
  }
  function chooseAutoMode() { launchRecognitionRef.current?.stop?.(); stopSpeaking(); setLaunchStage('done'); setAutoStart(true); setScreen('auto') }
  function declineAutoMode() {
    launchRecognitionRef.current?.stop?.(); stopSpeaking(); setLaunchStage('done'); setAutoStart(false)
    setMessage('Auto Mode is off. Choose Scan a page, Upload an image, or Paste text to begin.')
    try { speakText('No problem. Auto Mode is off. You can scan a page, upload an image, or paste text to start reading.') } catch { /* Visible controls remain available. */ }
  }
  function back() { stopSpeaking(); closeCamera(); setScreen('home') }

  return <main className={`app ${large ? 'large-text' : ''} ${contrast ? 'high-contrast' : ''}`}>
    <header className="topbar"><button className="brand" onClick={() => setScreen('home')} aria-label="SabiSee home"><span className="brand-eye">◉</span><span>SabiSee</span></button><span className="connection-pill" role="status" aria-live="polite"><span className={isOnline ? 'connection-dot online' : 'connection-dot offline'}/>{isOnline ? (cloudConsent === 'granted' ? 'Online · Gemini AI' : 'Online mode') : 'Offline mode'}</span><span className="top-caption">AI READER</span></header>
    {screen !== 'home' && <button className="back-link" onClick={back}><ChevronLeft size={18}/> Back to home</button>}
    {screen === 'home' && <section className="hero">

      <div className="eyebrow"><span className="live-dot"/> YOUR READING COMPANION</div>
      <h1>See less.<br/><em>Understand more.</em></h1>
      <p className="lead">Turn printed words into a listening experience. Capture a page, let SabiSee read it, and follow along at your own pace.</p>
      <button className="button secondary welcome-audio" onClick={playWelcome}><Volume2 size={18}/> Hear how SabiSee works</button>
      <div className="action-grid">
        <button className="action-card primary" onClick={() => void startCamera()}><span className="action-icon"><Camera/></span><strong>Scan a page</strong><small>Use your camera</small></button>
        <button className="action-card" onClick={() => fileRef.current?.click()}><span className="action-icon"><FileImage/></span><strong>Upload an image</strong><small>Choose a photo</small></button>
        <button className="action-card" onClick={() => { setCurrentDocId(null); setInsight(null); setText(''); setTitle('Untitled reading'); setScreen('reader') }}><span className="action-icon"><BookOpen/></span><strong>Paste text</strong><small>Read or listen</small></button>
        <button className="action-card vision-card" onClick={() => setScreen('auto')}><span className="action-icon"><Eye/></span><strong>Auto Mode</strong><small>Understand your surroundings</small></button>
        <button className="action-card" onClick={() => { void refreshDocs(); setScreen('library') }}><span className="action-icon"><Headphones/></span><strong>My library</strong><small>{docs.length} saved readings</small></button>
      </div>
      <div className="status-line" role="status">{message}</div>
      <CloudConsent onChange={setCloudConsentState}/>
      {cameraOn &&<div className="camera-panel"><video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview"/><div className="camera-actions"><button className="button secondary" onClick={closeCamera}>Cancel</button><button className="button primary-button" onClick={() => void capture()}><Camera size={18}/> Capture page</button></div></div>}
      <div className="privacy-note"><span>●</span><p><strong>Your privacy matters.</strong> With Gemini cloud AI on and an internet connection, the page you scan is sent to Google to be read. Otherwise text recognition runs on your device. You can change this in Access settings. Camera access starts only when you choose to scan.</p></div>
    </section>}
    {launchStage !== 'done' && screen === 'home' && <div className="launch-gate" role="dialog" aria-modal="true" aria-labelledby="launch-title" onClick={launchStage === 'tap' ? startLaunchConversation : undefined}>
      {launchStage === 'tap' ? <div className="launch-gate-content" role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') startLaunchConversation() }}><span className="launch-pulse"><Volume2 size={34}/></span><h1 id="launch-title">Welcome to SabiSee</h1><p>Tap anywhere on the screen to activate.</p><small>Tap to hear instructions and speak with SabiSee</small></div> : <div className="launch-gate-content">
        <span className="launch-pulse"><Volume2 size={34}/></span><h2 id="launch-title">Would you like to activate Auto Mode?</h2><p>Say “Yes” to open Auto Mode, or “No” to continue with normal reading.</p>
        <div className="welcome-prompt-actions"><button className="button primary-button" autoFocus onClick={chooseAutoMode}><Eye size={18}/> Yes, activate Auto Mode</button><button className="button secondary" onClick={declineAutoMode}>No, continue reading</button><button className="button text-button" onClick={beginVoiceChoice}><Mic size={18}/> Try voice reply again</button></div>
      </div>}
    </div>}
    {screen === 'auto' && <AutoMode autoStart={autoStart} onExit={() => { setAutoStart(false); setScreen('home') }}/>}
    {screen === 'reader' && <section className="workspace"><div className="section-heading"><div><div className="eyebrow">YOUR READING SPACE</div><h1>Listen and follow.</h1></div><button className="icon-button" onClick={() => void saveCurrent()} aria-label="Save reading"><Save/></button></div>
      <label className="field-label" htmlFor="doc-title">Reading title</label><input id="doc-title" className="title-input" value={title} onChange={e => setTitle(e.target.value)}/>
      <label className="field-label" htmlFor="reading-text">Text to read</label><textarea id="reading-text" value={text} onChange={e => setText(e.target.value)} placeholder="Paste text here, or scan or upload a page from the home screen." rows={12}/>
      <section className="reading-intelligence" aria-labelledby="reading-intelligence-title"><div className="insight-heading"><div><div className="eyebrow">OFFLINE READING TOOLS</div><h2 id="reading-intelligence-title">Understand the key ideas.</h2></div><button className="button secondary" type="button" onClick={generateInsight} disabled={!text.trim()}>Generate insights</button></div>{insight && <div className="insight-results"><h3>Quick summary</h3><p>{insight.summary || insight.note}</p><h3>Key points</h3>{insight.keyPoints.length ? <ol>{insight.keyPoints.map((point, index) => <li key={index}>{point}</li>)}</ol> : <p>{insight.note}</p>}<small>{insight.note}</small><button className="button secondary" type="button" onClick={() => { if (insight.summary) { speakText(insight.summary, rate); setMessage('Playing the quick summary.') } }}><Volume2 size={16}/> Listen to summary</button></div>}</section>
      <div className="player"><div className="player-top"><Volume2/><strong>Reading controls</strong><span>{rate.toFixed(1)}× speed</span></div><input aria-label="Speech speed" type="range" min=".7" max="1.5" step=".1" value={rate} onChange={e => setRate(Number(e.target.value))}/><div className="player-actions"><button className="button primary-button" onClick={play} disabled={!text.trim() || !canSpeak()}><Play size={17}/> Play</button><button className="button secondary" onClick={pauseSpeaking}><Pause size={17}/> Pause</button><button className="button secondary" onClick={resumeSpeaking}>Resume</button><button className="button secondary" onClick={() => { stopSpeaking(); setMessage('Playback stopped.') }}><Square size={16}/> Stop</button></div></div>
      <p className="status-line" role="status">{message}</p>
    </section>}
    {screen === 'library' && <section className="workspace"><div className="eyebrow">SAVED ON THIS DEVICE</div><h1>Your library.</h1><p className="library-count">{docs.length} saved {docs.length === 1 ? 'reading' : 'readings'}</p><div className="library-backup-actions"><button className="button secondary" type="button" disabled={backupBusy || docs.length === 0} onClick={() => void exportLibrary()}>Export backup</button><button className="button secondary" type="button" disabled={backupBusy} onClick={() => backupInputRef.current?.click()}>Restore backup</button><input ref={backupInputRef} type="file" accept="application/json,.json" hidden onChange={e => void importLibrary(e.target.files?.[0])}/></div>{docs.length > 0 && <label className="library-search-label" htmlFor="library-search">Search saved readings</label>}{docs.length > 0 && <input id="library-search" className="title-input library-search" type="search" value={libraryQuery} onChange={e => setLibraryQuery(e.target.value)} placeholder="Search by title or text…"/>}{docs.length === 0 ? <p className="lead">Your saved readings will appear here. Open a reading and choose Save to keep it on this device.</p> : <div className="doc-list">{docs.filter(doc => (doc.title + ' ' + doc.text).toLowerCase().includes(libraryQuery.trim().toLowerCase())).map(doc => <article className="doc-row" key={doc.id}><BookOpen/><button className="doc-open" onClick={() => openDoc(doc)}><strong>{doc.title}</strong><small>{new Date(doc.updatedAt).toLocaleString()} · {doc.text.length} characters</small></button><button className="doc-delete" aria-label={'Delete ' + doc.title} onClick={() => void removeDoc(doc)}>Delete</button></article>)}{docs.every(doc => !(doc.title + ' ' + doc.text).toLowerCase().includes(libraryQuery.trim().toLowerCase())) && <p className="lead">No saved readings match that search.</p>}</div>}</section>}
    {screen === 'settings' && <section className="workspace"><div className="eyebrow">ACCESSIBILITY</div><h1>Make it comfortable.</h1><label className="setting"><span><Type/><span><strong>Larger text</strong><small>Increase reading interface text</small></span></span><input type="checkbox" checked={large} onChange={e => setLarge(e.target.checked)}/></label><label className="setting"><span><Contrast/><span><strong>High contrast</strong><small>Increase contrast for controls and text</small></span></span><input type="checkbox" checked={contrast} onChange={e => setContrast(e.target.checked)}/></label><label className="setting"><span><Cloud/><span><strong>Gemini cloud AI</strong><small>When online, send scanned photos to Google Gemini for more accurate reading. Off means everything stays on this device.</small></span></span><input type="checkbox" checked={cloudConsent === 'granted'} onChange={e => changeCloudConsent(e.target.checked ? 'granted' : 'declined')}/></label><p className="status-line">Speech and camera features depend on browser and device support.</p><div className="readiness-panel"><div className="readiness-heading"><strong>Device readiness</strong><small>Checks browser capabilities without requesting camera or microphone access.</small></div>{getDeviceReadiness().map(item => <div className="readiness-row" key={item.name}><span className={item.available ? "readiness-dot available" : "readiness-dot unavailable"} aria-hidden="true"/><span><strong>{item.name}</strong><small>{item.detail}</small></span><span className="readiness-state">{item.available ? "Available" : "Limited"}</span></div>)}</div></section>}
    <nav className="bottom-nav" aria-label="Main navigation"><button className={screen === 'home' ? 'selected' : ''} onClick={() => setScreen('home')}><BookOpen/><span>Home</span></button><button className={screen === 'reader' ? 'selected' : ''} onClick={() => setScreen('reader')}><Volume2/><span>Reader</span></button><button className={screen === 'library' ? 'selected' : ''} onClick={() => { void refreshDocs(); setScreen('library') }}><Headphones/><span>Library</span></button><button className={screen === 'settings' ? 'selected' : ''} onClick={() => setScreen('settings')}><SlidersHorizontal/><span>Access</span></button></nav>
    <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { upload(e.target.files?.[0]); e.currentTarget.value = '' }}/>
    <canvas ref={canvasRef} hidden/>
    {busy && <div className="processing" role="status"><div className="spinner"/><strong>Recognising text…</strong><span>{Math.round(progress * 100)}%</span><div className="progress"><i style={{width:`${progress * 100}%`}}/></div></div>}
  </main>
}