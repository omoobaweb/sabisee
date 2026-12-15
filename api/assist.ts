type ApiRequest = {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}
type ApiResponse = {
  setHeader: (name: string, value: string) => void
  status: (code: number) => ApiResponse
  json: (value: unknown) => void
}
declare const process: { env: Record<string, string | undefined> }

type Mode = 'read' | 'describe' | 'ask'

const MAX_IMAGE_CHARS = 5_000_000
const MAX_QUESTION_CHARS = 1200
const MAX_CONTEXT_CHARS = 5000
const RATE_LIMIT_PER_MINUTE = 20
// Set GEMINI_MODEL in the deployment environment to any free-tier Gemini model that accepts image input.
// See https://ai.google.dev/gemini-api/docs/models for current model IDs.
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

export const config = { maxDuration: 30, api: { bodyParser: { sizeLimit: '6mb' } } }

const SYSTEM_PROMPT = 'You are SabiSee, an assistive reading and visual description assistant for blind and low-vision users. Be accurate, concise and plain-language. Clearly distinguish what is visible from uncertain interpretation. Never claim to detect every object or hazard. Never advise whether a road is safe to cross, whether a route is safe, or how close a hazard is. Do not identify people or infer sensitive personal traits. Do not provide medical diagnosis or dosage decisions. If the image is unclear, say so.'

const READ_PROMPT = 'Transcribe all printed or handwritten text visible in this image exactly as written, in natural reading order (top to bottom, column by column). Join lines that belong to the same sentence or paragraph and repair words split by line-end hyphens. Keep headings on their own line. Preserve numbers, amounts, dates and names exactly. If a word is unreadable write [unclear]. Do not summarise, translate, explain or add commentary: output only the text. If the image contains no readable text, reply with exactly: NO_TEXT_FOUND'

const DESCRIBE_PROMPT = 'You are describing a single still camera image to a blind or low-vision person. Begin with a brief orientation to the overall setting, then identify the most important visible objects and describe their approximate positions and relationships (left, centre, right; foreground or background only when visually clear). Mention colours, shapes, materials and visible actions only when they are actually supported by the image. Read clearly legible signs, labels or large text verbatim when useful. Separate direct observations from uncertainty. Do not invent details, identify people, infer sensitive traits, estimate exact distances, assess hazards, or advise whether a road, path or route is safe. If the image is blurry, dark, obstructed or ambiguous, explain the limitation and give one practical suggestion. Use natural, concise spoken language, normally four to seven short sentences.'

function reply(res: ApiResponse, status: number, body: unknown) {
  res.status(status).json(body)
}

function headerValue(req: ApiRequest, name: string) {
  const value = req.headers[name]
  return Array.isArray(value) ? value[0] : value
}

function getClientKey(req: ApiRequest) {
  // Many mobile users share one carrier IP, so prefer the anonymous per-device id the app sends.
  const device = headerValue(req, 'x-sabisee-device')
  if (device && /^[a-zA-Z0-9-]{16,64}$/.test(device)) return `device:${device}`
  const ip = headerValue(req, 'x-forwarded-for')?.split(',')[0]?.trim()
  return `ip:${(ip || 'unknown').replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 80) || 'unknown'}`
}

// Serverless instances do not share memory, so this is a best-effort emergency
// limiter only. Upstash remains the shared limiter whenever it is reachable.
const localRateBuckets = new Map<string, { count: number; resetAt: number }>()
const RATE_WINDOW_MS = 60_000
const MAX_LOCAL_RATE_BUCKETS = 5000

function checkLocalRateLimit(key: string) {
  const now = Date.now()
  for (const [bucketKey, bucket] of localRateBuckets) {
    if (bucket.resetAt <= now) localRateBuckets.delete(bucketKey)
  }
  let bucket = localRateBuckets.get(key)
  if (!bucket || bucket.resetAt <= now) {
    if (localRateBuckets.size >= MAX_LOCAL_RATE_BUCKETS) {
      const oldestKey = localRateBuckets.keys().next().value
      if (oldestKey) localRateBuckets.delete(oldestKey)
    }
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS }
    localRateBuckets.set(key, bucket)
  }
  bucket.count += 1
  return bucket.count <= RATE_LIMIT_PER_MINUTE
}

async function checkRateLimit(req: ApiRequest) {
  const clientKey = getClientKey(req)
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (url && token) {
    try {
      const key = `sabisee:cloud-assist:${clientKey}`
      const script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n"
      const response = await fetch(`${url.replace(/\/$/, '')}/eval`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify([script, '1', key])
      })
      if (!response.ok) throw new Error('UPSTASH_REQUEST_FAILED')
      const data = await response.json() as { result?: number }
      if (typeof data.result !== 'number') throw new Error('UPSTASH_INVALID_RESPONSE')
      return data.result <= RATE_LIMIT_PER_MINUTE
    } catch {
      // Keep visual assistance usable during a Redis outage; the local fallback is per instance.
      return checkLocalRateLimit(clientKey)
    }
  }
  return checkLocalRateLimit(clientKey)
}

function resolveModel() {
  const configured = process.env.GEMINI_MODEL?.trim()
  return configured && /^[a-zA-Z0-9._-]{3,80}$/.test(configured) ? configured : DEFAULT_GEMINI_MODEL
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Origin')
  if (req.method === 'GET') {
    const geminiConfigured = !!process.env.GEMINI_API_KEY
    const upstashConfigured = !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN
    // A bounded per-instance limiter is available when Upstash is absent or unreachable.
    const rateLimitConfigured = true
    return reply(res, 200, { ok: geminiConfigured, geminiConfigured, rateLimitConfigured, rateLimitMode: upstashConfigured ? 'upstash-with-local-fallback' : 'local-fallback' })
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return reply(res, 405, { error: 'Use GET to check availability or POST for cloud assistance.' })
  }

  const origin = headerValue(req, 'origin')
  const host = headerValue(req, 'x-forwarded-host') || headerValue(req, 'host')
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return reply(res, 403, { error: 'This request origin is not allowed.' })
      }
    } catch {
      return reply(res, 403, { error: 'This request origin is not allowed.' })
    }
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return reply(res, 503, { error: 'Gemini cloud assistance is not configured on this deployment.' })
  try {
    if (!await checkRateLimit(req)) return reply(res, 429, { error: 'Cloud request limit reached. Please wait a minute and try again.' })
  } catch {
    return reply(res, 503, { error: 'Cloud assistance is temporarily unavailable because its protection service is not configured or reachable.' })
  }

  const body = req.body as Record<string, unknown> | undefined
  const mode: Mode = body?.mode === 'read' || body?.mode === 'describe' ? body.mode : 'ask'
  const question = typeof body?.question === 'string' ? body.question.trim() : ''
  const context = typeof body?.context === 'string' ? body.context.trim().slice(0, MAX_CONTEXT_CHARS) : ''
  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : undefined

  if (mode === 'ask' && (!question || question.length > MAX_QUESTION_CHARS)) {
    return reply(res, 400, { error: 'Enter a question of up to 1,200 characters.' })
  }
  if (question.length > MAX_QUESTION_CHARS) {
    return reply(res, 400, { error: 'Enter a question of up to 1,200 characters.' })
  }
  if (mode !== 'ask' && !imageDataUrl) {
    return reply(res, 400, { error: 'An image is required for this request.' })
  }
  if (imageDataUrl && (imageDataUrl.length > MAX_IMAGE_CHARS || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl))) {
    return reply(res, 400, { error: 'The selected image is too large or uses an unsupported format.' })
  }

  const instruction = mode === 'read' ? READ_PROMPT
    : mode === 'describe' ? `${DESCRIBE_PROMPT}${question ? `\n\nThe user also asked: ${question}` : ''}${context ? `\n\nAdditional description guidance (not visual evidence):\n${context}` : ''}`
    : `User question: ${question}${context ? `\n\nAdditional context supplied by SabiSee (may be incomplete):\n${context}` : ''}`
  const parts: Array<Record<string, unknown>> = [{ text: instruction }]
  if (imageDataUrl) {
    const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/)
    if (!match) return reply(res, 400, { error: 'The selected image is invalid.' })
    parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
  }

  const generationConfig = mode === 'read'
    ? { maxOutputTokens: 3000, temperature: 0.1 }
    : mode === 'describe' ? { maxOutputTokens: 500, temperature: 0.4 }
    : { maxOutputTokens: 700, temperature: 0.4 }

  try {
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${resolveModel()}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts }],
        generationConfig
      })
    })
    if (!upstream.ok) {
      const code = upstream.status
      const failure = await upstream.json().catch(() => ({})) as {
        error?: { message?: string; status?: string }
      }
      const upstreamMessage = failure.error?.message || ''
      const diagnostic = upstreamMessage.toLowerCase()
      // Keep provider details in server logs for debugging, but never expose credentials or raw responses.
      console.error('[SabiSee Gemini]', { status: code, model: resolveModel(), providerStatus: failure.error?.status, message: upstreamMessage.slice(0, 500) })

      if (code === 429) {
        return reply(res, 429, { error: 'Gemini quota or rate limit reached. On the Free Tier, wait for the quota to reset; check your project usage and limits in Google AI Studio.' })
      }
      if (code === 401 || diagnostic.includes('api key not valid') || diagnostic.includes('invalid api key')) {
        return reply(res, 503, { error: 'Google rejected the Gemini API key. Check that GEMINI_API_KEY is an active key from the intended Google AI Studio project.' })
      }
      if (code === 403 && (diagnostic.includes('free tier') || diagnostic.includes('project') || diagnostic.includes('permission'))) {
        return reply(res, 503, { error: 'Google denied Gemini API access for this project. Check the project status and billing tier in Google AI Studio. A model change or a new key in the same restricted project may not resolve this.' })
      }
      if (code === 403) {
        return reply(res, 503, { error: 'Google denied this Gemini request. Check the API key restrictions and Gemini API access for its Google Cloud project.' })
      }
      if (code === 404) {
        return reply(res, 503, { error: `The Gemini model "${resolveModel()}" is unavailable to this project. Check GEMINI_MODEL and the models enabled for this project.` })
      }
      if (code === 400) {
        return reply(res, 400, { error: 'Google rejected the Gemini request. Check the image format, request configuration and model compatibility.' })
      }
      if (code >= 500) {
        return reply(res, 502, { error: 'Google Gemini is temporarily unavailable or overloaded. Please try again shortly.' })
      }
      return reply(res, 502, { error: `Gemini request failed (HTTP ${code}). Check the SabiSee server logs for the provider diagnostic.` })
    }
    const data = await upstream.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
      promptFeedback?: { blockReason?: string }
    }
    const answer = (data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '').trim()
    if (!answer) return reply(res, 502, { error: data.promptFeedback?.blockReason ? 'Gemini could not answer this request because it was blocked by its safety filters.' : 'Gemini returned no readable answer.' })
    if (mode === 'read' && /^NO_TEXT_FOUND\b/.test(answer)) return reply(res, 200, { answer: '', noText: true, mode })
    return reply(res, 200, { answer, mode, truncated: data.candidates?.[0]?.finishReason === 'MAX_TOKENS' })
  } catch {
    return reply(res, 502, { error: 'Could not reach Gemini. Check the connection and try again.' })
  }
}
