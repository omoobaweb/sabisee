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


export type CloudReadiness = {
  available: boolean
  reason: string
}

const READINESS_TIMEOUT_MS = 10_000
const READINESS_RETRIES = 1

function wait(ms: number) {
  return new Promise<void>(resolve => window.setTimeout(resolve, ms))
}

async function requestReadiness(): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt <= READINESS_RETRIES; attempt++) {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), READINESS_TIMEOUT_MS)
    try {
      return await fetch('/api/assist', {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })
    } catch (error) {
      lastError = error
      if (attempt < READINESS_RETRIES) await wait(500)
    } finally {
      window.clearTimeout(timeout)
    }
  }
  throw lastError
}

export async function checkCloudReadiness(): Promise<CloudReadiness> {
  if (typeof navigator === 'undefined' || !navigator.onLine) {
    return { available: false, reason: 'SabiSee is offline. Connect to the internet to use Gemini visual understanding. Text reading can still use the on-device OCR backup.' }
  }
  if (getCloudConsent() !== 'granted') {
    return { available: false, reason: 'Gemini cloud AI is turned off. Open Access settings or the cloud consent panel and enable it before using camera descriptions.' }
  }
  if (Date.now() < backoffUntil) {
    const seconds = Math.max(1, Math.ceil((backoffUntil - Date.now()) / 1000))
    return { available: false, reason: `Gemini recently failed or reached a limit. Please wait about ${seconds} seconds before trying again.` }
  }

  try {
    const response = await requestReadiness()
    if (!response.ok) return { available: false, reason: response.status === 404
      ? 'The Gemini service endpoint is missing from this deployment. Redeploy the latest SabiSee API.'
      : `The SabiSee service health check failed (HTTP ${response.status}). Try again later.` }

    let data: { geminiConfigured?: boolean; rateLimitConfigured?: boolean }
    try {
      data = await response.json() as { geminiConfigured?: boolean; rateLimitConfigured?: boolean }
    } catch {
      return { available: false, reason: 'The SabiSee service returned an invalid health-check response. Please try again.' }
    }
    if (!data.geminiConfigured) return { available: false, reason: 'Gemini is not configured on this deployment. Add GEMINI_API_KEY to the deployment environment and redeploy.' }
    if (!data.rateLimitConfigured) return { available: false, reason: 'The cloud protection service is not configured. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, then redeploy.' }

    // This endpoint confirms configuration and API reachability only. The Gemini key,
    // model access and quota are verified by the actual image-analysis request.
    return { available: true, reason: 'SabiSee service is reachable and Gemini is configured. Gemini will be verified when you capture an image.' }
  } catch (error) {
    return { available: false, reason: error instanceof Error && error.name === 'AbortError'
      ? 'The SabiSee service did not respond after two 10-second attempts. Check your connection or try again shortly.'
      : 'SabiSee could not reach its service after two attempts. Check your internet connection and try again.' }
  }
}
