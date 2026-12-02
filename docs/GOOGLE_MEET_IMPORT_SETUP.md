# Evolvm — Google Meet Transcript Import Setup & Runbook

## 1. Architecture & Data Flow

```mermaid
flowchart LR
  U[Evolvm User Browser] -->|1. Firebase ID Token| W[Cloudflare Worker]
  W -->|2. OAuth Start + Signed State in KV| GAuth[Google OAuth 2.0]
  GAuth -->|3. Auth Code Callback| W
  W -->|4. Exchange & Encrypt Refresh Token| KV[(GOOGLE_OAUTH_KV)]
  U -->|5. List Conferences / Fetch Transcript| W
  W -->|6. Meet REST API v2| Meet[Google Meet API]
  U -->|7. Idempotent Project Import| FS[(Firestore: meetings)]
  U -->|8. Existing Review Drawer| Ext[Gemini Extraction + Manual Approval]
```

## 2. Firestore Schema Changes (`meetings/{meetingId}`)

Imported meetings are stored in the existing `meetings` collection using deterministic IDs (`gmeet_<hash(projectId + ':' + transcriptName)>`) with `visibility: 'project'`.

Added fields on imported `meetings` documents:
- `sourceProvider`: `'google_meet'`
- `sourceConferenceRecord`: `conferenceRecords/{id}`
- `sourceTranscriptName`: `conferenceRecords/{id}/transcripts/{id}`
- `importedBy`: Evolvm user `uid`
- `importedAt`: Firestore `serverTimestamp()`
- `transcriptLanguageCode`: BCP-47 string or `null`
- `transcriptEntries`: array of `{ speakerName, startTime, endTime, text }` (capped at 400 entries)
- `notes`: canonical `[HH:MM:SS] Speaker: text` transcript (capped at `50,000` chars)

## 3. Exact Google Cloud Console Configuration

1. Open Google Cloud Console → **APIs & Services → Library** → Enable **Google Meet API** (`meet.googleapis.com`).
2. Open **APIs & Services → OAuth consent screen**:
   - Add scope: `https://www.googleapis.com/auth/meetings.space.readonly`
   - Add scopes: `openid`, `email`
   - Add test users (while in Testing mode) or submit for verification for External production.
3. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID (Web application)**:
   - **Authorized JavaScript origins:**
     - `https://www.evolvm.tech`
     - `https://evolvm.tech`
     - `http://localhost:5173` (local dev only)
   - **Authorized redirect URIs:**
     - `https://evolvm-ai-api.aaravpathak9984.workers.dev/api/google-meet/oauth/callback`
     - `http://127.0.0.1:8787/api/google-meet/oauth/callback` (local dev only)

## 4. Environment Variables & Cloudflare KV

### Cloudflare Worker Secrets (`worker/`)
Never commit these or expose them in `VITE_*`:
- `GOOGLE_OAUTH_CLIENT_ID` — OAuth Client ID from Google Cloud Console
- `GOOGLE_OAUTH_CLIENT_SECRET` — OAuth Client Secret from Google Cloud Console
- `OAUTH_TOKEN_ENCRYPTION_KEY` — 32+ char random secret (used for AES-256-GCM token encryption and HMAC-SHA256 OAuth state signing)
- `GEMINI_API_KEY` — Existing Gemini key

### Cloudflare Workers KV (`worker/wrangler.toml`)
Create a free-tier KV namespace and bind it as `GOOGLE_OAUTH_KV`:
```bash
cd worker
npx wrangler kv namespace create GOOGLE_OAUTH_KV
```
Uncomment `[[kv_namespaces]]` in `worker/wrangler.toml` with the returned `id`.

### Frontend (`.env` / Vercel)
- `VITE_EVOLVM_AI_URL=https://evolvm-ai-api.aaravpathak9984.workers.dev` (already used for Gemini extraction; local dev: `http://127.0.0.1:8787`).

## 5. Local Testing

```bash
# Unit & Worker tests (mocked Google APIs)
npm run test:commitments
npm run test:meetings
npm run test:worker

# Firestore rules tests (local emulator)
firebase emulators:exec --only firestore "npm run test:rules"

# Local full-stack dev
# 1. Add GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, OAUTH_TOKEN_ENCRYPTION_KEY to worker/.dev.vars
node worker/dev-server.mjs
VITE_EVOLVM_AI_URL=http://127.0.0.1:8787 npm run dev
```

## 6. Production Deployment Checklist

1. Create `GOOGLE_OAUTH_KV` namespace and add its `id` to `worker/wrangler.toml`.
2. Set Worker secrets:
   ```bash
   cd worker
   npx wrangler secret put GOOGLE_OAUTH_CLIENT_ID
   npx wrangler secret put GOOGLE_OAUTH_CLIENT_SECRET
   npx wrangler secret put OAUTH_TOKEN_ENCRYPTION_KEY
   ```
3. Set `ALLOW_DEV_ORIGINS = "false"` in `worker/wrangler.toml` for production.
4. Deploy Worker (`npx wrangler deploy`) and Firestore rules (`firebase deploy --only firestore:rules`).
5. Deploy frontend (`npm run build`).

## 7. Security, Privacy & Remaining Limitations

- **Token Isolation:** OAuth client secret, refresh tokens, and access tokens stay strictly in the Worker + AES-256-GCM encrypted KV. Nothing is stored in `localStorage` or returned to the browser.
- **Retention & Deletion:** Calling Disconnect (`POST /api/google-meet/disconnect`) revokes the token at `oauth2.googleapis.com/revoke` and deletes `oauth_conn:<uid>` from KV. Imported transcripts in Firestore follow normal meeting deletion rules (creator or project leader).
- **Limitations:**
  - Google Meet REST API v2 only returns transcripts for meetings where transcription was enabled and the user has permission to access the conference record, within Google's API availability window.
  - Transcripts exceeding `50,000` characters are truncated at entry boundaries to match Evolvm's `meetings.notes` limit.
  - Live Google Meet OAuth cannot be tested automatically in CI without real Google user credentials; automated tests cover all flows with mocked Google API responses and real Firestore Emulator rules.
