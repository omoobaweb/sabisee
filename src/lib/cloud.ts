import { drawScaled, toJpegDataUrl, type ImageSource } from './imageprep'

const CONSENT_KEY = 'sabisee.cloud.consent.v1'
const DEVICE_KEY = 'sabisee.device.v1'

export type CloudConsent = 'granted' | 'declined' | 'unset'
type AssistPayload = { answer?: string; error?: string; noText?: boolean; truncated?: boolean }

export class CloudError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'CloudError'
    this.status = status
  }
}

let memoryConsent: CloudConsent = 'unset'
let memoryDeviceId = ''
let backoffUntil = 0

function readStore(key: string): string | null {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function writeStore(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch { /* Storage can be unavailable in private browsing; fall back to memory. */ }
}

export function getCloudConsent(): CloudConsent {
  const stored = readStore(CONSENT_KEY)
  return stored === 'granted' || stored === 'declined' ? stored : memoryConsent
}

export function setCloudConsent(value: CloudConsent) {
  memoryConsent = value
  backoffUntil = 0
  writeStore(CONSENT_KEY, value === 'unset' ? null : value)
}

function getDeviceId() {
  const stored = readStore(DEVICE_KEY)
  if (stored && /^[a-zA-Z0-9-]{16,64}$/.test(stored)) return stored
  if (!memoryDeviceId) {
    memoryDeviceId = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  }
  writeStore(DEVICE_KEY, memoryDeviceId)
  return memoryDeviceId
}

export function cloudHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json', 'x-sabisee-device': getDeviceId() }
}

/** True when the user has opted in, the device is online and the gateway has not recently failed. */
export function isCloudAvailable() {
  return typeof navigator !== 'undefined' && navigator.onLine && getCloudConsent() === 'granted' && Date.now() >= backoffUntil
}

async function postAssist(body: Record<string, unknown>, timeoutMs: number): Promise<AssistPayload> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch('/api/assist', { method: 'POST', headers: cloudHeaders(), body: JSON.stringify(body), signal: controller.signal })
    const payload = await response.json().catch(() => ({})) as AssistPayload
    if (!response.ok) {
      // Back off briefly so the app drops straight to on-device reading instead of waiting on a failing service.
      backoffUntil = Date.now() + (response.status === 429 ? 60_000 : response.status === 503 || response.status === 404 ? 300_000 : 15_000)
      throw new CloudError(payload.error || 'Cloud assistance is temporarily unavailable.', response.status)
    }
    return payload
  } catch (error) {
    if (error instanceof CloudError) throw error
    backoffUntil = Date.now() + 15_000
    throw new CloudError(error instanceof Error && error.name === 'AbortError' ? 'Cloud assistance took too long.' : 'Could not reach cloud assistance.', 0)
  } finally {
    window.clearTimeout(timer)
  }
}

/** Ask Gemini to transcribe the text in an image. Returns an empty string when Gemini finds no text. */
export async function cloudReadImage(image: ImageSource): Promise<{ text: string; truncated: boolean }> {
  const canvas = await drawScaled(image, 1600)
  const payload = await postAssist({ mode: 'read', imageDataUrl: toJpegDataUrl(canvas, 0.8) }, 20_000)
  if (!payload.answer && !payload.noText) throw new CloudError('The AI service returned an empty answer.', 502)
  return { text: (payload.answer ?? '').trim(), truncated: !!payload.truncated }
}

/** Ask Gemini to describe a camera frame for a blind user. */
export async function cloudDescribeFrame(source: ImageSource, context?: string, question?: string): Promise<string> {
  const canvas = await drawScaled(source, 1024)
  const payload = await postAssist({
    mode: 'describe',
    imageDataUrl: toJpegDataUrl(canvas, 0.7),
    ...(context ? { context: context.slice(0, 2000) } : {}),
    ...(question ? { question: question.slice(0, 1000) } : {})
  }, 12_000)
  const answer = (payload.answer ?? '').trim()
  if (!answer) throw new CloudError('The AI service returned an empty answer.', 502)
  return answer
}
