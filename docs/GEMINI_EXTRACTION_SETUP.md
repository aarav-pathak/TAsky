# Gemini Meeting Outcome Extraction Setup

This guide covers configuring, testing, and deploying the Cloudflare Worker proxy (`worker/`) that powers Gemini AI meeting outcome extraction in Evolvm.

## 1. Architecture Summary

- **Browser (`MeetingOutcomeReviewDrawer.jsx` + `src/lib/geminiExtractionClient.js`):** Sends `POST /api/extract-meeting-outcomes` with the signed-in user's Firebase ID token (`Authorization: Bearer <idToken>`), `meetingId`, `sourceText`, `timezone`, and optional fallback `meetingDate`.
- **Cloudflare Worker (`worker/src/index.js`):**
  1. Validates CORS origin (`evolvm.tech`, `www.evolvm.tech`, `taskmanager-1f579.web.app`, `taskmanager-1f579.firebaseapp.com`, Capacitor `https://localhost` / `capacitor://localhost`, plus dev origins only when `ALLOW_DEV_ORIGINS=true`).
  2. Enforces pre-auth IP and post-auth per-UID rate limits, JSON content type, and 128 KiB / 50,000-char bounds.
  3. Verifies the Firebase ID token signature (RS256 via Google JWKS + Web Crypto API), `aud`, `iss`, `exp`, `iat`, and `sub`/`user_id`.
  4. Reads `meetings/{meetingId}` (and `projects/{projectId}` + `public_profiles/{uid}` when linked to a project) from the Firestore REST API using the caller's verified token so `firestore.rules` and Worker-side visibility/membership checks both enforce access.
  5. Calls the Gemini `generateContent` REST API (`v1beta/models/${GEMINI_MODEL}:generateContent`) using `GEMINI_API_KEY` from the Worker environment, structured JSON Schema output (`responseJsonSchema`), and prompt-injection isolation for untrusted notes.
  6. Validates and grounds every returned item (`evidenceQuote`, `evidenceTimestamp`, `ownerId` membership, calendar-valid ISO `dueAt`) before returning JSON to the client.
- **Persistence:** Only the signed-in user writes extractions (`meetings/{meetingId}/extractions/ext_<hash>`) and approved commitments (`projects/{projectId}/commitments/{commitmentId}`) to Firestore. Gemini and the Worker never write to Firestore.

---

## 2. Environment Variables & Secrets

### Worker Non-Secret Vars (`worker/wrangler.toml`)

| Variable | Production Value | Purpose |
| :--- | :--- | :--- |
| `FIREBASE_PROJECT_ID` | `taskmanager-1f579` | Expected Firebase Auth `aud`/`iss` and Firestore project |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID supporting structured JSON output (no deprecated 2.5 alias; paid fallback disabled) |
| `ALLOW_DEV_ORIGINS` | `"false"` | Keep `"false"` in production; set `"true"` only in local `.dev.vars` |
| `ENVIRONMENT` | `"production"` | Ensures emulator `alg: "none"` tokens are always rejected in production |
| `ALLOWED_ORIGINS` | *(optional)* | Comma-separated extra exact CORS origins if needed |

### Worker Secret (`GEMINI_API_KEY`)

**Never** place `GEMINI_API_KEY` in `wrangler.toml`, `.env`, `VITE_*`, or git.

- **Local development:** create `worker/.dev.vars` (gitignored):
  ```ini
  GEMINI_API_KEY=your-gemini-api-key
  ALLOW_DEV_ORIGINS=true
  ENVIRONMENT=development
  ```
- **Production deployment (manual CLI step):**
  ```bash
  cd worker
  npx wrangler secret put GEMINI_API_KEY
  ```

### Frontend Environment Variable

Set `VITE_EVOLVM_AI_URL` in `.env` / `.env.local` (dev) or your Vercel/CI build environment (prod):

```ini
# Local Worker dev:
VITE_EVOLVM_AI_URL=http://127.0.0.1:8787

# Deployed Cloudflare Worker (evolvm-ai-api):
VITE_EVOLVM_AI_URL=https://evolvm-ai-api.aaravpathak9984.workers.dev
```

If `VITE_EVOLVM_AI_URL` is unset, `MeetingOutcomeReviewDrawer` clearly displays that the AI endpoint is not configured and uses the labeled **Local deterministic fallback**.

---

## 3. Local Development & Testing

### Automated Unit & Security Suites (No API Key Needed)

```bash
npm run test:worker        # Worker auth, authz, CORS, rate limit, schema, grounding tests
npm run test:commitments   # Commitment pure logic & owner resolution tests
npm run test:meetings      # Extraction normalization, Gemini adapter, workflow tests
firebase emulators:exec --only firestore "npm run test:rules"
npm run lint
npm run build
```

### Running the Worker Locally

Option A — **Wrangler CLI:**
```bash
cd worker
npx wrangler dev --port 8787
```

Option B — **Zero-dependency Node bridge (useful when `wrangler` is not installed):**
```bash
node worker/dev-server.mjs
```

### Testing Against Local Firebase Emulators (`demo-tasky`)

When testing the full app against `firebase emulators:start --only auth,firestore --project demo-tasky`:

1. In `worker/.dev.vars`:
   ```ini
   GEMINI_API_KEY=your-gemini-api-key
   FIREBASE_PROJECT_ID=demo-tasky
   ALLOW_DEV_ORIGINS=true
   ALLOW_FIREBASE_EMULATOR=true
   FIRESTORE_EMULATOR_HOST=http://127.0.0.1:8080
   ENVIRONMENT=development
   ```
2. Start the frontend with emulator mode and Worker URL:
   ```bash
   VITE_USE_FIREBASE_EMULATORS=true VITE_EVOLVM_AI_URL=http://127.0.0.1:8787 npm run dev
   ```

---

## 4. Deployment & Endpoint Verification

1. Deploy the Worker (`evolvm-ai-api`) from `worker/` (note: `GEMINI_API_KEY` is already configured as a Cloudflare Secret):
   ```bash
   cd worker
   npx wrangler deploy
   ```
2. Set `VITE_EVOLVM_AI_URL=https://evolvm-ai-api.aaravpathak9984.workers.dev` in your web build (Vercel / GitHub Actions).
3. Verify the deployed endpoint:
   ```bash
   # Preflight check (expect 204 with Access-Control-Allow-Origin: https://evolvm.tech)
   curl -i -X OPTIONS "https://<worker-host>/api/extract-meeting-outcomes" \
     -H "Origin: https://evolvm.tech" \
     -H "Access-Control-Request-Method: POST" \
     -H "Access-Control-Request-Headers: Authorization, Content-Type"

   # Missing auth check (expect 401 UNAUTHORIZED)
   curl -i -X POST "https://<worker-host>/api/extract-meeting-outcomes" \
     -H "Origin: https://evolvm.tech" \
     -H "Content-Type: application/json" \
     -d '{"meetingId":"mtg-1","sourceText":"Test note"}'
   ```

---

## 5. Key Rotation & Known Limitations

- **Key rotation:** Create a new Gemini API key in Google AI Studio, run `npx wrangler secret put GEMINI_API_KEY` from `worker/` (takes effect immediately for new Worker invocations), verify extraction in `/meetings`, then revoke the old key in Google AI Studio.
- **Rate limiting scope:** The built-in sliding-window limiter (`12 req/min` per UID, `30 req/min` per IP) runs per Worker isolate in memory. For strict global enforcement across Cloudflare edge PoPs, add a Cloudflare Rate Limiting rule in the Cloudflare dashboard or `wrangler.toml`.
- **Fallback & quota behavior:** On Gemini quota exhaustion (`QUOTA_EXCEEDED`), unavailable free tier (`FREE_TIER_UNAVAILABLE`), unavailable model (`MODEL_UNAVAILABLE`), or invalid key (`INVALID_API_KEY`), the client does not retry repeatedly or switch to a paid model. The drawer displays the exact reason and offers **Use local fallback**, clearly labeled **Local deterministic extraction** (never labeled as Gemini AI extraction).
- **Zero-cost policy:** Keep cloud fallback disabled unless Google AI Studio confirms active free-tier quota for the configured model without enabling billing.
