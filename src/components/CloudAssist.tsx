import { useState, type FormEvent } from 'react'
import { Cloud, LockKeyhole, Send, Volume2 } from 'lucide-react'
import { speakText } from '../lib/speech'
import { cloudHeaders, getCloudConsent } from '../lib/cloud'

type Props = {
  getCurrentFrame: () => Promise<string>
  localContext: string
}

type AssistResponse = { answer?: string; error?: string }

export default function CloudAssist({ getCurrentFrame, localContext }: Props) {
  const [question, setQuestion] = useState('')
  // One-time consent given in the app (see CloudConsent) covers questions too; otherwise ask per request.
  const globalConsent = getCloudConsent() === 'granted'
  const [consent, setConsent] = useState(globalConsent)
  const [includeFrame, setIncludeFrame] = useState(false)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState('')
  const [status, setStatus] = useState('Cloud assistance is optional and off until you choose to send a request.')

  async function ask(event: FormEvent) {
    event.preventDefault()
    const prompt = question.trim()
    if (!prompt || !(consent || globalConsent) || busy) return
    if (!navigator.onLine) {
      setStatus('You are offline. On-device text reading remains available through the OCR backup; visual scene understanding requires Gemini.')
      return
    }
    setBusy(true)
    setAnswer('')
    setStatus('Preparing your approved request…')
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 35000)
    try {
      const imageDataUrl = includeFrame ? await getCurrentFrame() : undefined
      setStatus('Sending the request securely. Only the question, selected local context and optional still image are included.')
      const response = await fetch('/api/assist', {
        method: 'POST',
        headers: cloudHeaders(),
        body: JSON.stringify({ mode: 'ask', question: prompt, context: localContext.slice(0, 5000), ...(imageDataUrl ? { imageDataUrl } : {}) }),
        signal: controller.signal
      })
      const payload = await response.json() as AssistResponse
      if (!response.ok) throw new Error(payload.error || 'Cloud assistance is temporarily unavailable.')
      if (!payload.answer) throw new Error('The AI service returned an empty answer.')
      setAnswer(payload.answer)
      setStatus('Cloud answer received. You can review it or listen.')
      setQuestion('')
    } catch (error) {
      setStatus(error instanceof Error && error.name === 'AbortError'
        ? 'The request took too long. Try again when your connection is stable.'
        : error instanceof Error ? error.message : 'Could not contact cloud assistance.')
    } finally {
      window.clearTimeout(timeout)
      setBusy(false)
      if (!globalConsent) setConsent(false)
    }
  }

  return <section className="cloud-assist" aria-labelledby="cloud-assist-title">
    <div className="cloud-assist-heading"><Cloud size={20}/><div><strong id="cloud-assist-title">Optional cloud AI</strong><small>More detailed answers when you choose to connect</small></div></div>
    <p>This optional panel sends your question and, if selected, one still camera image to Gemini after you approve the request. Your camera is never streamed.</p>
    <label className="cloud-check"><input type="checkbox" checked={includeFrame} onChange={event => setIncludeFrame(event.target.checked)}/><span>Include one still image from the current camera view</span></label>
    {!globalConsent && <label className="cloud-check consent-check"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/><span>I consent to send this question and local context{includeFrame ? ', plus one camera image' : ''} to the configured AI service for this request.</span></label>}
    <form onSubmit={ask}>
      <label htmlFor="cloud-question">Ask a more detailed question</label>
      <textarea id="cloud-question" rows={3} value={question} onChange={event => setQuestion(event.target.value)} placeholder="Describe this scene in more detail, or explain the text I captured."/>
      <button className="button primary-button" type="submit" disabled={!(consent || globalConsent) || !question.trim() || busy}><Send size={17}/>{busy ? 'Please wait…' : 'Send approved request'}</button>
    </form>
    <div className="cloud-status" role="status" aria-live="polite"><LockKeyhole size={15}/><span>{status}</span></div>
    {answer && <div className="cloud-answer"><div><strong>Cloud AI response</strong><button className="button secondary" type="button" onClick={() => speakText(answer)}><Volume2 size={16}/> Listen</button></div><p>{answer}</p></div>}
    <small className="cloud-disclaimer">Cloud answers can be incorrect or incomplete. Do not use them to judge hazards, road crossings, distances, medical decisions or route safety. You can still use on-device text reading without enabling cloud AI.</small>
  </section>
}
