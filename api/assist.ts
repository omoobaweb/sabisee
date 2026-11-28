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

const MAX_IMAGE_CHARS = 5_000_000
const MAX_QUESTION_CHARS = 1200
const MAX_CONTEXT_CHARS = 5000
const RATE_LIMIT = 12
const GEMINI_MODEL = 'gemini-2.5-flash-lite'

export const config = { maxDuration: 30, api: { bodyParser: { sizeLimit: '6mb' } } }

function reply(res: ApiResponse, status: number, body: unknown) {
  res.status(status).json(body)
}

function getClientKey(req: ApiRequest) {
  const forwarded = req.headers['x-forwarded-for']
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim()
  return (ip || 'unknown').replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 80) || 'unknown'
}

async function checkRateLimit(req: ApiRequest) {
  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) throw new Error('RATE_LIMIT_NOT_CONFIGURED')
  const key = `sabisee:cloud-assist:${getClientKey(req)}`
  const script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n"
  const response = await fetch(`${url.replace(/\/$/, '')}/eval`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([script, '1', key])
  })
  if (!response.ok) throw new Error('RATE_LIMIT_UNAVAILABLE')
  const data = await response.json() as { result?: number }
  if (typeof data.result !== 'number') throw new Error('RATE_LIMIT_UNAVAILABLE')
  return data.result <= RATE_LIMIT
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Origin')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return reply(res, 405, { error: 'Use POST for cloud assistance.' })
  }

  const originHeader = req.headers.origin
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader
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
  const question = typeof body?.question === 'string' ? body.question.trim() : ''
  const context = typeof body?.context === 'string' ? body.context.trim().slice(0, MAX_CONTEXT_CHARS) : ''
  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : undefined
  if (!question || question.length > MAX_QUESTION_CHARS) {
    return reply(res, 400, { error: 'Enter a question of up to 1,200 characters.' })
  }
  if (imageDataUrl && (imageDataUrl.length > MAX_IMAGE_CHARS || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl))) {
    return reply(res, 400, { error: 'The selected image is too large or uses an unsupported format.' })
  }

  const parts: Array<Record<string, unknown>> = [
    { text: `User question: ${question}${context ? `\\n\\nOn-device observations supplied by SabiSee (may be incomplete):\\n${context}` : ''}` }
  ]
  if (imageDataUrl) {
    const match = imageDataUrl.match(/^data:(image\\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/)
    if (!match) return reply(res, 400, { error: 'The selected image is invalid.' })
    parts.push({ inline_data: { mime_type: match[1], data: match[2] } })
  }

  try {
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: 'You are SabiSee, an assistive reading and visual description assistant. Give concise, plain-language descriptions. Clearly distinguish what is visible from uncertain interpretation. Treat OCR and object labels as fallible clues. Never claim to detect every object or hazard. Never advise whether a road is safe to cross, whether a route is safe, or how close a hazard is. Do not identify people or infer sensitive personal traits. Do not provide medical diagnosis or dosage decisions. If the image is unclear, say so. Remind the user to verify important text.' }]
        },
        contents: [{ role: 'user', parts }],
        generationConfig: { maxOutputTokens: 700, temperature: 0.4 }
      })
    })
    if (!upstream.ok) {
      const code = upstream.status
      if (code === 429) return reply(res, 429, { error: 'Gemini is busy or its free-tier request limit has been reached. Please wait and try again.' })
      if (code === 400 || code === 403) return reply(res, 503, { error: 'Gemini rejected this request or API key. Check the Gemini API key and model access.' })
      if (code === 401) return reply(res, 503, { error: 'Gemini API credentials are not valid. Contact the SabiSee administrator.' })
      return reply(res, 502, { error: 'Gemini could not complete this request. Please try again.' })
    }
    const data = await upstream.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
      promptFeedback?: { blockReason?: string }
    }
    const answer = (data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '').trim()
    if (!answer) return reply(res, 502, { error: data.promptFeedback?.blockReason ? 'Gemini could not answer this request because it was blocked by its safety filters.' : 'Gemini returned no readable answer.' })
    return reply(res, 200, { answer })
  } catch {
    return reply(res, 502, { error: 'Could not reach Gemini. Check the connection and try again.' })
  }
}
