# Phase 4 — Optional Gemini Cloud AI

Status: Gemini API integration committed; configure secrets and run deployment tests.

## Provider
- Google Gemini Developer API using `gemini-2.5-flash-lite`.
- Uses the REST `generateContent` endpoint.
- Supports text questions, local text context and one optional still image.
- API key is read only by the serverless function; it is never exposed to the browser.
- Requests require explicit user consent and are protected by Upstash rate limiting.

## Required environment variables
- `GEMINI_API_KEY`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

No OpenAI key or model variable is required.

## Configure
Create a Gemini API key in Google AI Studio and a Redis database in Upstash. Add the three values to the Vercel project environment settings for each deployment environment. Do not commit secrets.

## Free-tier and privacy notes
Gemini API free-tier availability, quotas, model access and data-use terms are controlled by Google and can change. The free tier is suitable for development/testing, not a guarantee of unlimited production usage. Review Google's current terms before sending sensitive information. User-approved still images and question/context are sent to Google; local OCR, object detection and reading remain local.

## Validation
- [x] Server-side Gemini REST integration.
- [x] Text and optional image input support.
- [x] Existing origin check and Upstash rate limiting retained.
- [x] API key remains server-side.
- [ ] GitHub Actions typecheck and production build pass.
- [ ] Verify text-only request.
- [ ] Verify optional still-image request.
- [ ] Verify invalid key, quota and safety-block responses.
