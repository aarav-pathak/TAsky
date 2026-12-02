# Evolvm Phase 2 — Google Meet Transcript Import Architecture

## 1. Phase 0 Audit Findings

- **Authentication (`src/lib/firebase.js`, `src/lib/auth.js`, `src/contexts/AuthContext.jsx`):**
  - Evolvm uses Firebase Authentication (`projectId: taskmanager-1f579`, `authDomain: www.evolvm.tech` with Vercel `/__/auth/*` proxy).
  - Google Sign-In uses `signInWithPopup` only (no `signInWithRedirect` due to Safari/Brave/Helium ITP).
  - `MeetingsPage.jsx` uses `linkWithPopup`/`reauthenticateWithPopup` for a short-lived `calendar.events` client token. Firebase Auth does **not** issue server-side refresh tokens or Google Meet REST API scopes.
- **Meetings & Extraction (`src/pages/MeetingsPage.jsx`, `src/components/MeetingOutcomeReviewDrawer.jsx`, `src/lib/meetingOutcomeWrites.js`):**
  - Meetings live in `meetings/{meetingId}` with `title`, `dateTime`, `link`, `userId`, `userName`, `projectId`, `projectName`, `visibility` (`'private' | 'project'`), `createdAt`, and `notes` (up to `50,000` chars).
  - `MeetingOutcomeReviewDrawer` reads `meeting.notes`, sends it to `VITE_EVOLVM_AI_URL` (`/api/extract-meeting-outcomes`), and writes reviewed outcomes to `meetings/{meetingId}/extractions/ext_<hash>` and approved commitments to `projects/{projectId}/commitments/{id}`.
- **Project Membership & Security (`firestore.rules`, `src/lib/firestoreQueries.js`):**
  - `projects/{projectId}` defines `leaderId` and `memberIds`.
  - `projectMember(projectId)` in `firestore.rules` enforces `leaderId == uid || memberIds.hasAny([uid])`.
- **Backend (`worker/`):**
  - Cloudflare Worker (`evolvm-ai-api`) is the only server-side backend. It already verifies Firebase ID tokens via Google JWKS (`worker/src/auth.js`), queries Firestore REST API (`worker/src/firestore.js`), enforces CORS, and rate-limits requests (`worker/src/rateLimit.js`).

## 2. OAuth Callback & Token-Handling Location

All Google OAuth 2.0 authorization code exchange, state validation, token encryption/storage, token refresh, revocation, and Google Meet REST API calls will live in the **existing Cloudflare Worker (`worker/`)**.

- **Why:**
  - Keeps `GOOGLE_OAUTH_CLIENT_SECRET`, refresh tokens, and access tokens strictly server-side.
  - Reuses existing Firebase ID token verification (`verifyFirebaseIdToken`), CORS allowlists, and rate limiting.
  - Avoids introducing a second backend framework, Firebase Functions billing, or third-party integration.
- **Token Storage:**
  - Cloudflare Workers KV binding `GOOGLE_OAUTH_KV` (free tier) stores:
    - `oauth_state:<nonce>` (10-minute TTL): `{ uid, returnOrigin, exp }` for single-use CSRF-safe state validation without cross-site cookies (which Safari/Helium ITP block).
    - `oauth_conn:<uid>`: AES-256-GCM encrypted JSON `{ refreshToken, accessToken, expiresAt, scope, googleEmail, connectedAt }` using `OAUTH_TOKEN_ENCRYPTION_KEY`.
  - Local dev (`worker/dev-server.mjs`) and unit tests use an in-memory KV shim when `GOOGLE_OAUTH_KV` is not bound.

## 3. OAuth & Google Meet API Design

- **OAuth Scopes (minimal):**
  - `https://www.googleapis.com/auth/meetings.space.readonly`
  - `openid email` (for displaying connected Google account email in UI)
- **Worker Endpoints:**
  - `GET /api/google-meet/connection` — Firebase auth; returns connection status & `googleEmail` (never tokens).
  - `POST /api/google-meet/oauth/start` — Firebase auth; validates `returnOrigin`, stores single-use nonce in KV, returns `{ authUrl }` with HMAC-SHA256 signed `state`.
  - `GET /api/google-meet/oauth/callback` — Verifies `state` HMAC + single-use KV nonce + `redirect_uri`, exchanges `code` for tokens, verifies granted scope, encrypts tokens in KV, redirects to `${returnOrigin}/meetings/import?meet_import=connected`.
  - `POST /api/google-meet/disconnect` — Firebase auth; revokes token at `oauth2.googleapis.com/revoke` and deletes `oauth_conn:<uid>`.
  - `GET /api/google-meet/conferences` — Firebase auth; lists completed `conferenceRecords` (`endTime` set) with pagination and checks `conferenceRecords/{id}/transcripts` availability (`available`, `processing`, `unavailable`).
  - `GET /api/google-meet/transcript` — Firebase auth; fetches `Transcript` metadata, paginates all `entries` and `participants`, sorts chronologically, resolves speaker names, and returns formatted transcript + structured entries.

## 4. Idempotent Import & Extraction Reuse

- **Route:** `Meetings -> Import from Google Meet` (`/meetings/import`).
- **Import Target:** Normal `meetings/{meetingId}` document with deterministic ID `gmeet_<hash(projectId + ':' + transcriptName)>`.
- **Duplicate Prevention:** Checks `getDoc(doc(db, 'meetings', meetingId))` before writing. Duplicate imports return the existing meeting instead of creating duplicates; overwrite requires explicit user confirmation.
- **Extraction Reuse:** Imported meetings populate `notes` (formatted `[HH:MM:SS] Speaker: text`, bounded to `50,000` chars) and appear directly on `MeetingsPage`, where `MeetingOutcomeReviewDrawer` runs the existing Gemini extraction and manual commitment approval workflow unchanged.
