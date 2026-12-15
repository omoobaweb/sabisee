import { useState } from 'react'
import { Cloud, Volume2 } from 'lucide-react'
import { getCloudConsent, setCloudConsent, type CloudConsent as ConsentValue } from '../lib/cloud'
import { speakText } from '../lib/speech'

const PROMPT = 'Would you like SabiSee to use Google Gemini cloud AI when you are online? It reads pages and describes scenes much more accurately. The photo you scan is sent to Google. On the free tier, Google may use it to improve its products, so avoid scanning private documents. When you are offline, SabiSee reads on this device. You can change this at any time in Access settings.'

export default function CloudConsent({ onChange }: { onChange?: (value: ConsentValue) => void }) {
  const [value, setValue] = useState<ConsentValue>(() => getCloudConsent())
  if (value !== 'unset') return null

  function choose(next: ConsentValue) {
    setCloudConsent(next)
    setValue(next)
    onChange?.(next)
  }
  function hear() {
    try { speakText(PROMPT) } catch { /* The text stays visible for screen readers. */ }
  }

  return <section className="cloud-assist cloud-consent" aria-labelledby="cloud-consent-title">
    <div className="cloud-assist-heading"><Cloud size={20}/><div><strong id="cloud-consent-title">Use Gemini cloud AI?</strong><small>Best results when you are online</small></div></div>
    <p>{PROMPT}</p>
    <div className="welcome-prompt-actions">
      <button className="button primary-button" onClick={() => choose('granted')}>Yes, use Gemini when online</button>
      <button className="button secondary" onClick={() => choose('declined')}>No, read on this device</button>
      <button className="button text-button" onClick={hear}><Volume2 size={16}/> Hear this</button>
    </div>
  </section>
}
