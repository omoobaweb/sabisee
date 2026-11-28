# Phase 4 — Optional Cloud AI

Status: code implementation; deployment configuration and end-to-end provider validation required.

## What this phase adds
- An optional cloud-assistance panel in Auto Mode.
- A clear, unchecked-by-default consent control for every request.
- Text-only cloud questions using the user's prompt and a limited amount of local observation context.
- An optional single still camera frame, included only when the user explicitly selects it and approves the request.
- No continuous camera streaming and no automatic background uploads.
- A same-origin serverless API endpoint at `/api/assist`; the browser never receives the provider API key.
- Server-side input validation, request-size limits, same-origin checks, no-store responses and rate limiting.
- Rate limiting through Upstash Redis REST. The endpoint fails closed if rate-limit credentials are missing or unavailable.
- A configurable OpenAI model using the server-side `OPENAI_MODEL` variable (defaults to `gpt-4.1-mini`).
- Guardrails in the system instruction against navigation/safety decisions, medical diagnosis/dosage advice, person identification and sensitive-trait inference.

## Request flow
1. The user chooses whether to include one current still image.
2. The user enters a question and checks the consent box.
3. The frontend sends one POST to the same-origin `/api/assist` route.
4. The server validates the question and optional image, enforces a per-IP rate limit, then calls the AI provider using the server-side secret.
5. Only the answer is returned to the browser. The endpoint does not persist prompts, images or answers.

## Required deployment environment variables
Configure these in the hosting provider's server-side environment settings. Never add secrets to Vite `VITE_*` variables, source files or Git.

- `OPENAI_API_KEY`: secret provider API key.
- `OPENAI_MODEL`: optional model override; default is `gpt-4.1-mini`.
- `UPSTASH_REDIS_REST_URL`: Upstash Redis REST endpoint.
- `UPSTASH_REDIS_REST_TOKEN`: Upstash Redis REST token.

The API intentionally returns a service-unavailable response until both the provider key and rate-limit service are configured. The Redis limiter allows 12 requests per IP per 60-second window. This is an abuse-control baseline, not a substitute for account-level quotas, billing alerts, bot protection or production monitoring.

## Deployment
The API file uses Vercel's Node serverless function convention. Deploy the repository to Vercel (or adapt the `api/assist.ts` handler to the chosen Node-compatible serverless host). Configure the four environment variables in the hosting dashboard and redeploy. The Vite static preview alone does not run serverless API routes; local cloud testing requires the host's development runtime or a deployed preview.

## Privacy and security boundaries
- Consent is required for every cloud request and is not saved as a permanent preference.
- The still image is excluded by default.
- The camera is never continuously streamed to the provider.
- Local OCR, object detection and reading continue to work without cloud configuration or internet access.
- The provider key is read only by the serverless function.
- The endpoint does not log request bodies or store prompts, images or responses.
- Configure provider-side data controls and retention settings appropriate to the deployment before public release.
- Add user authentication, account-level quotas and abuse monitoring before broad public rollout.

## Known limitations / release checks
- A serverless host and the required secrets/Upstash database must be configured before cloud requests work.
- This implementation does not include user accounts, billing, subscription enforcement or per-user usage history.
- Rate limiting is IP-based and can be shared by users behind the same network.
- Cloud output can be wrong, incomplete or delayed. It is not a safety, navigation or medical system.
- Validate API limits, image upload size, network timeout, provider errors and rate-limit behavior in a deployed preview.
- Test consent clarity and screen-reader announcement behavior with blind and low-vision participants.
- Verify that no client bundle contains provider or Redis secrets.
