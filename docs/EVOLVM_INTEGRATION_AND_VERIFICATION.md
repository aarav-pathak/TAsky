# Evolvm: Meeting → Commitment → Task Integration

Living reference document. Update when any schema, field, route, or verified behaviour changes.

**Last updated:** 2026-12-02  
**Automated checks:** Unit tests (13/13 worker, 25/25 commitments, 13/13 meetings), 21/21 Firestore rules tests, lint, and build all passed on 2026-12-02.  
**Browser workflow:** Verified (A–L PASS) against local Firebase Auth + Firestore emulators (`demo-tasky`) and Vite (`http://127.0.0.1:5174`). Live Gemini extraction requires rotating `GEMINI_API_KEY` and deploying the updated Worker.

---

## 1. Implementation Status

| Subsystem | Status |
|-----------|--------|
| Gemini Worker extraction proxy (`worker/`) | ✅ Implemented and unit-tested (10/10 pass) |
| Frontend Gemini adapter & fallback workflow | ✅ Implemented and unit-tested (9/9 pass) |
| Owner resolution (all 6 states) | ✅ Implemented and tested |
| `public_profiles` hydration in Review Drawer | ✅ Fixed |
| `public_profiles` hydration in Commitment Ledger | ✅ Fixed |
| `ownerExplicitlyUnassigned` state | ✅ Implemented and tested |
| Unresolved-owner approval guard | ✅ Implemented and tested |
| `needs_clarification` evidence guard | ✅ Implemented |
| "View in Ledger" link from Review Drawer | ✅ Implemented |
| `?commitment=<id>` deep-link to Ledger drawer | ✅ Implemented |
| Cross-project task link validation | ✅ Implemented |
| "View task" link from Commitment detail drawer | ✅ Implemented |
| Task card scroll-to + highlight via `?task=<id>` | ✅ Implemented |
| Task card → matching commitment navigation | ✅ Implemented; resolves through the commitment's `linkedTaskId` |
| Commitment → source meeting navigation | ✅ Implemented; loads by stable meeting ID through the existing `/meetings` route |
| All unit tests passing (24/24 commitments, 9/9 meetings) | ✅ Verified |
| Firestore rules tests | ✅ 20/20 passed, including private-meeting delete regression |
| `npm run lint` | ✅ Passed |
| `npm run build` | ✅ Success |
| Browser workflow | ✅ Verified A–L against local Auth + Firestore emulators (`demo-tasky`) |

---

## 2. Verified Collection Paths and Field Names

### Project membership
```
projects/{projectId}
  .leaderId        string   Firebase Auth UID of project leader
  .memberIds       string[] Array of Firebase Auth UIDs
  .members[]       object   Array of { uid, email, designation } — no displayName
```

> **Important:** `members[].displayName` is NOT stored in `projects/{projectId}`.
> Display names are fetched separately from `public_profiles/{uid}.displayName`
> via the `useUserProfiles` hook and hydrated by `buildProjectMembers()`.

### Commitments
```
projects/{projectId}/commitments/{commitmentId}
  .projectId       string
  .title           string
  .description     string
  .ownerId         string|null   Firebase Auth UID (null = unassigned/unknown)
  .status          'active'|'at_risk'|'blocked'|'fulfilled'|'cancelled'|'superseded'
  .currentDueAt    Timestamp|null
  .originalDueAt   Timestamp|null
  .sourceMeetingId string|null
  .sourceMeetingTitle string|null
  .evidenceQuote   string|null
  .evidenceTimestamp string|null
  .linkedTaskId    string|null
  .reviewRequired  boolean
  .isArchived      boolean
  .deletedAt       Timestamp|null
  .deletedBy       string|null
  .revision        number        Incremented on every write; used for OCC
  .lastEventId     string        Event document ID matching atomic batch
  .schemaVersion   number        1
  .createdBy       string
  .createdAt       Timestamp
  .updatedAt       Timestamp

projects/{projectId}/commitments/{commitmentId}/events/{eventId}
  .commitmentId    string
  .projectId       string
  .type            string   ('created'|'edited'|'owner_changed'|'due_date_changed'|'status_changed'|'task_linked'|'fulfilled'|'reopened'|'cancelled'|'superseded'|'archived'|'restored')
  .actorId         string
  .createdAt       Timestamp (server request.time)
  .changeSetId     string   (must equal eventId)
  .field           string   (optional)
  .previousValue   string|number|bool|null (optional)
  .newValue        string|number|bool|null (optional)
  .reason          string   (optional)
```

### Meetings
```
meetings/{meetingId}
  .title           string
  .dateTime        string   ISO 8601 local datetime
  .link            string
  .userId          string   creator's Firebase Auth UID
  .projectId       string|null
  .visibility      'project'|'private'
  .notes           string|null
  .notesHash       string
  .notesVersion    number
  .createdAt       Timestamp

meetings/{meetingId}/extractions/{extractionId}
  .meetingReviewId string
  .projectId       string|null
  .schemaVersion   number   1
  .status          'processing'|'completed'|'failed'
  .sourceTextHash  string   16-char deterministic hex hash (hashSourceText)
  .sourceTextVersion number
  .modelProvider   string   ('gemini'|'local-deterministic')
  .modelVersion    string
  .promptVersion   string
  .errorMessage    string|null
  .decisions[]     ExtractionItem
  .proposedCommitments[]  ExtractionItem
  .openQuestions[] ExtractionItem
  .followUps[]     ExtractionItem
  .createdBy       string   userId
  .createdAt       Timestamp
  .updatedAt       Timestamp
```

**ExtractionItem shape:**
```
{
  id                       string   deterministic hash-based ID
  category                 'decision'|'commitment'|'open_question'|'follow_up'
  title                    string
  context                  string
  ownerName                string|null   display name from transcript
  ownerId                  string|null   Firebase Auth UID (resolved or human-selected)
  ownerExplicitlyUnassigned boolean     true when user chose "No owner"
  dueAt                    string|null   ISO-8601 string
  relatedTopic             string|null
  evidenceQuote            string        verbatim substring or '' if unverified
  evidenceTimestamp        string|null
  evidenceInterpretation   string|null   optional brief rationale/interpretation (<= 300 chars)
  confidence               'high'|'medium'|'low'
  uncertaintyReason        string|null
  reviewStatus             'pending'|'approved'|'rejected'|'edited'|'needs_clarification'
  reviewedBy               string|null   userId who last edited
  approvedCommitmentId     string|null   set after successful approval
  approvalOperationId      string|null
}
```

### Tasks
```
tasks/{taskId}
  .title           string
  .description     string
  .completed       boolean
  .userId          string   creator's Firebase Auth UID
  .createdBy       string   creator identity
  .projectId       string
  .createdAt       Timestamp
```

Tasks have no assignee field or assignment model. `userId` and `createdBy` identify
the creator; neither is an assignee. A commitment's `ownerId` is the person responsible
for the promise and is distinct from the task creator. The task-to-commitment relation
is intentionally stored only on the commitment as `linkedTaskId`; existing tasks need
no schema change and remain valid without a relationship field.

---

## 3. Owner Resolution Rules (All 6 States)

Implemented in `src/lib/meetingOutcomeExtraction.js → resolveOwnerForCommitment(item, members)`.

| State | Trigger | `uid` | Meaning |
|-------|---------|-------|---------|
| `matched` | `ownerId` present and found in members, OR `ownerName` matches exactly one member | UID | Resolved; safe to approve |
| `ambiguous` | `ownerName` matches 2+ members | `null` | Human must choose |
| `unresolved` | `ownerName` present but matches 0 members | `null` | Human must resolve or unassign |
| `invalid` | `ownerId` present but not in members (removed?) | original UID | Warn; human must fix |
| `none` | No `ownerName` and no `ownerId` | `null` | No owner stated in transcript |
| `unassigned` | `ownerExplicitlyUnassigned === true` and `ownerId === null` | `null` | Human deliberately chose no owner |

**Approval pre-condition:**
- `matched` → allowed
- `none` → allowed (commits with `ownerId: null`)
- `unassigned` → allowed (commits with `ownerId: null`)
- `ambiguous`, `unresolved`, `invalid` → `approveProposedCommitment` throws; must resolve first

---

## 4. Meeting ↔ Commitment ↔ Task Relationships

```
Meeting (meetings/{meetingId})
  └─ Extraction (meetings/{meetingId}/extractions/{extractionId})
       └─ ProposedCommitment (item in proposedCommitments[])
            │  approved via approveProposedCommitment()
            ▼
       Commitment (projects/{projectId}/commitments/{commitmentId})
            .sourceMeetingId   → back-link to meeting
            .linkedTaskId      → optional forward-link to task
            └─ Task (tasks/{taskId}) [user-created separately]

Task (tasks/{taskId})
  └─ reverse lookup: commitment where projectId == task.projectId
                     and linkedTaskId == task.id
```

**Navigation paths:**
- Review Drawer → "View in Ledger" → `/commitments?project={projectId}&commitment={commitmentId}`.
- Commitment detail → "View task" → `/dashboard?project={projectId}&task={taskId}`; the Dashboard scrolls to and highlights that task.
- Task card → "View commitment" → `/commitments?project={projectId}&commitment={commitmentId}`. The app searches only the task's project for a unique commitment whose `linkedTaskId` equals the task document ID. No match shows an unlinked state; missing, ambiguous, or inconsistent data does not navigate.
- Commitment detail → "View source meeting" uses the existing `/meetings` route and navigation state `{ openMeetingId, openMeetingProjectId }`. The Meetings page loads the exact `meetings/{sourceMeetingId}` document; it does not search by title or create a meeting.

The commitment is the single source of truth for task linkage. No `tasks.commitmentId`
field or duplicate task is created. Existing unlinked tasks need no migration.

---

## 5. Source Files and Responsibilities

| File | Responsibility |
|------|----------------|
| `src/lib/commitments.js` | Commitment pure logic, `buildProjectMembers()`, resolution helpers |
| `src/lib/commitmentWrites.js` | Firestore write helpers for commitments (OCC, event log) |
| `src/lib/meetingOutcomeExtraction.js` | Local deterministic fallback, normalization, `resolveOwnerForCommitment`, 6 states |
| `src/lib/geminiExtractionClient.js` | Cloudflare Worker Gemini extraction adapter & typed client errors |
| `src/lib/meetingExtractionWorkflow.js` | Drawer extraction workflow, staleness guards, explicit fallback metadata |
| `src/lib/meetingOutcomeWrites.js` | Firestore write helpers for extraction + approval, approval guards |
| `worker/src/*` | Cloudflare Worker proxy (`auth.js`, `firestore.js`, `gemini.js`, `validation.js`, `rateLimit.js`, `index.js`) |
| `src/components/MeetingOutcomeReviewDrawer.jsx` | Review UI, AI/fallback provenance, retry/fallback controls, owner state pills, approve/reject/edit |
| `src/pages/CommitmentsPage.jsx` | Commitment Ledger, `?commitment=` deep-link, validated task link, source meeting action |
| `src/pages/MeetingsPage.jsx` | Meeting list, exact-ID source meeting loading, extraction, Review Drawer |
| `src/pages/DashboardPage.jsx` | Task list, `?task=` scroll-to + highlight, reverse commitment lookup |
| `src/hooks/useUserProfiles.js` | Fetches `public_profiles/{uid}` for a list of UIDs |
| `firestore.rules` | Security rules for all collections |
| `firestore.indexes.json` | Composite indexes for commitment queries |

---

## 6. Security and Project Isolation

- All commitment reads/writes are scoped to `projects/{projectId}` where the authenticated user is `leaderId` or in `memberIds`.
- Meeting reads (including exact-ID reads) and extraction access require either the meeting creator or a project member with `visibility == 'project'`. A private meeting is readable only by its creator; other project members cannot read it or its extraction. Private meeting updates/deletes are likewise limited to the creator.
- **Gemini Worker proxy (`worker/`):** Verifies Firebase RS256 ID tokens (`aud`, `iss`, `exp`, `iat`, `sub`) via Web Crypto + Google JWKS, verifies meeting & project membership against Firestore REST API using the caller's token (plus Worker-side checks), never trusts client-supplied `projectId`/`userId`/`visibility`/`members`, keeps `GEMINI_API_KEY` exclusively in Worker env, and never writes to Firestore. See `docs/GEMINI_EXTRACTION_SETUP.md`.
- `sourceMeetingId` navigation uses Firestore-authorized document reads. Deleted, inaccessible, or unavailable meetings show a generic unavailable message; the UI does not disclose whether the record exists or is private.
- New approvals do not copy private meeting title/evidence into a shared commitment. The approved commitment's promise text is deliberately shared by approval. Previously written commitment documents are not migrated; any old copied text remains subject to commitment document access rules.
- Task links are validated against both records before saving and again in the Firestore transaction/security rules. The task and commitment must have the same verified `projectId`; missing tasks and cross-project links are rejected. The task creator fields are not changed.
- No Firestore rules were weakened. Project membership remains required for commitment reads/writes; meetings and their extractions use the visibility checks above.
- `buildProjectMembers` loads only members of the current project — never other projects.
- No task-assignment model exists. Do not use `userId` or `createdBy` as an assignee.

---

## 7. Test Commands and Latest Results

Run order matters: unit tests first, then rules tests (require emulator).

```bash
# Unit tests (no emulator needed)
npm run test:worker        # node --test worker/test/*.test.js
npm run test:commitments   # node --test src/lib/commitments.test.js
npm run test:meetings      # node --test src/lib/meetingOutcomeExtraction.test.js src/lib/geminiExtractionClient.test.js

# Firestore rules tests (requires emulator)
firebase emulators:exec --only firestore "npm run test:rules"

# Static analysis
npm run lint

# Production build check
npm run build
```

**Results verified 2026-12-02:**

| Command | Result |
|---------|--------|
| `npm run test:worker` | ✅ 13/13 pass |
| `npm run test:commitments` | ✅ 25/25 pass |
| `npm run test:meetings` | ✅ 13/13 pass |
| `firebase emulators:exec --only firestore "npm run test:rules"` | ✅ 21/21 pass (including private-meeting & Gemini provider-switch tests) |
| `npm run lint` | ✅ Passed |
| `npm run build` | ✅ Success |

---

## 8. Browser Smoke Tests

**Status: VERIFIED (A–L PASS).** Executed in Playwright against Vite (`http://127.0.0.1:5174`, `VITE_USE_FIREBASE_EMULATORS=true`) and Firebase Auth (`127.0.0.1:9099`) + Firestore (`127.0.0.1:8080`) emulators (`demo-tasky`).

| Check | Browser result |
|-------|----------------|
| A. Meeting → Review → approve → Ledger | PASS — approved extracted promise in `Alpha Weekly Sync`, followed `View in Ledger` to `/commitments?project=proj-alpha&commitment=mtg_29574318852c2815` |
| B. Ledger member name after refresh | PASS — after full page reload, Ledger displayed `Bob Chen` from `public_profiles` and `Unassigned` for explicitly unassigned item |
| C. Commitment → exact source meeting | PASS — `View source meeting` opened `/meetings` and launched `Alpha Weekly Sync` review drawer with preserved notes and extraction state |
| D. Commitment → exact linked task | PASS — linked `task-alpha-1`, clicked `View task` to `/dashboard?project=proj-alpha&task=task-alpha-1`, verified scroll/highlight |
| E. Task → correct commitment | PASS — `task-alpha-1` showed `No commitment linked` before linking, then `View commitment` after linking, opening the exact commitment drawer |
| F. Unresolved owner approval blocked | PASS — `Zack` item showed `Needs selection — from: “Zack”` with `Approve` disabled |
| G. Ambiguous owner requires explicit selection | PASS — `Bob` item showed `Ambiguous — select owner` until `Bob Chen` was selected and saved |
| H. Explicitly unassigned owner remains valid | PASS — selecting `Unassigned` on `We` item enabled `Approve` and saved with `ownerId: null` |
| I. Cross-project links rejected | PASS — UI task picker listed only same-project tasks; direct emulator write linking `task-beta-1` (`proj-beta`) to `proj-alpha` rejected by both `saveCommitmentAtomically` and Firestore rules (`permission-denied`) |
| J. Deleted/inaccessible linked records show safe states | PASS — deleted links showed `Task unavailable` and `Source details are unavailable or access denied.`; Bob's private meeting stayed hidden and showed `Source meeting unavailable or access denied.` |
| K. Manual commitments work | PASS — created `Manual smoke check commitment` and verified in Ledger |
| L. Archive, restore, search, filters, and event history | PASS — search filtered `Manual smoke`, archive moved item to `Archived 1`, restore returned it to Active with `revision: 3` and `created`/`archived`/`restored` history |

**Manual browser procedure when local prerequisites are available:**
1. Start Auth and Firestore emulators with the isolated project:
   `firebase emulators:start --only auth,firestore --project demo-tasky`.
2. Start the app with `VITE_USE_FIREBASE_EMULATORS=true npm run dev`.
3. Sign in through the Auth emulator, create two projects and test users, and add
   a project-visible meeting to one project. Add another private meeting as a
   different member.
4. Put a member-resolvable promise, an ambiguous owner name, an unknown owner,
   an explicitly unassigned promise, and evidence requiring clarification in
   the visible meeting notes. Review each outcome; verify unresolved approval
   is blocked, ambiguous ownership requires selection, and explicit unassigned
   approval is allowed.
5. Approve a promise, open it in the Ledger, refresh and verify the member's
   `public_profiles` display name. Open the source meeting and confirm its
   document ID matches `sourceMeetingId`.
6. Link an existing task in the same project. Verify the commitment's
   `linkedTaskId` equals the task document ID; follow "View task", then
   "View commitment" and confirm the same IDs. Try linking a task from the
   second project and verify it is rejected.
7. Check that the other project member cannot open the private meeting. Try
   deleted and inaccessible source/task records and confirm only generic safe
   error states are shown.
8. Create a manual commitment, then exercise archive/restore, search, filters,
   and event history. Inspect emulator documents rather than relying only on
   displayed labels.

---

## 9. Known Limitations

| Limitation | Reason | Priority |
|-----------|--------|----------|
| `ownerId: null` in Ledger shows "Unassigned" for both `none` and `unassigned` states | Post-approval, the distinction only matters during review; both map to null in Firestore | Acceptable |
| Task assignment is not modeled | `userId` and `createdBy` represent the creator; no assignee field exists. Separate plan: introduce optional `assigneeId`, add a same-project member picker and rules validation, record assignment changes, leave existing tasks unassigned, and add focused tests. | Separate feature |
| Legacy commitment documents may retain text copied from private meetings | No data migration was requested or run. New approvals omit meeting title/evidence; existing commitment fields are not retroactively altered. | Review existing local/emulator data before sign-off |
| Browser smoke tests are not automated | No Playwright/Cypress setup is declared in this repository; verified manually via Playwright MCP against local emulators. | Follow-up |

---

## 10. Change Log

### 2026-12-01

**Root causes fixed:**
1. `MeetingOutcomeReviewDrawer` and `CommitmentsPage` did not call `useUserProfiles` → `displayName` was always undefined → owner showed as "Unassigned" after approval.
2. Explicitly unassigning an owner in the drawer produced `status: 'none'` instead of distinct `status: 'unassigned'` — the two states were indistinguishable.
3. `approveProposedCommitment` had no guard preventing approval when `ownerName` was set but unresolved.

**Files changed:**

| File | Change |
|------|--------|
| `src/lib/commitments.js` | Added `buildProjectMembers(project, profilesByUid)` export |
| `src/lib/meetingOutcomeExtraction.js` | Added `unassigned` 6th state; `ownerExplicitlyUnassigned` field in normalization; whitespace-normalized matching |
| `src/lib/meetingOutcomeWrites.js` | Added unresolved-owner approval guard; evidence guard for `needs_clarification`; preserve human-selected owner state in `mergePreservedReviews` |
| `src/components/MeetingOutcomeReviewDrawer.jsx` | Use `useUserProfiles` + `buildProjectMembers`; `OwnerStatePill` for `unassigned`; `ownerExplicitlyUnassigned` on save; "View in Ledger" link |
| `src/pages/CommitmentsPage.jsx` | Use `useUserProfiles` + `buildProjectMembers`; `?commitment=` deep-link; cross-project task validation; task link in detail drawer |
| `src/pages/DashboardPage.jsx` | `?task=` scroll-to + highlight with `ring-2` |
| `src/lib/commitments.test.js` | 4 new tests (unassigned state, distinctness, ownerId wins, `buildProjectMembers` hydration) |
| `src/lib/meetingOutcomeWrites.rules.test.js` | 1 new test (unresolved-owner approval guard) |
| `docs/EVOLVM_INTEGRATION_AND_VERIFICATION.md` | Created (this file) |

**Integration completion:**
- Reused `commitments.linkedTaskId` as the sole task relationship field; no
  `tasks.commitmentId` was added. Reverse navigation resolves a unique
  same-project commitment from the task's stable document ID.
- Added source-meeting navigation by `sourceMeetingId` through `/meetings`
  navigation state; no title-based lookup or duplicate meeting route/record.
- Added transactional task existence/project validation and Firestore rule
  enforcement for commitment-to-task links.
- Restricted private meeting and extraction reads to their creator; project
  members can read project-visible meetings. New approvals do not copy private
  meeting title/evidence into shared commitment fields.
- Added safe unlinked/unavailable task relationship states and navigation
  coverage in unit/rules tests. No task assignment model was found; `userId` and
  `createdBy` remain creator identities.
- Restricted project leaders from deleting another member's private meeting;
  added a rules regression test preserving the existing project-meeting delete
  behavior.
- Verification: commitments 24/24, meetings 5/5, rules 18/18 on the pre-fix
  suite, lint passed, build passed. The added rules regression test and browser
  checks A–L remain NOT RUN because Java is unavailable and the local server
  bind was denied.

### 2026-12-02

**Fixes & polish:**
- `src/pages/MeetingsPage.jsx` & `src/pages/CommitmentsPage.jsx`: reset `handledMeetingIdRef` / `linkedCommitmentRef` in effect cleanup so React StrictMode double-mount does not cancel `View source meeting` or `?commitment=` deep-link fetches.
- `src/pages/CommitmentsPage.jsx`: preserve `editing.sourceMeetingTitle` when editing a commitment with `sourceMeetingId` (previously cleared `sourceMeetingTitle` to `null`); added `Needs review` badge + status dot on list cards and detail drawer, sticky drawer header, `break-words` wrapping on long text/evidence/dates, and 5-cell mobile pulse grid alignment.
- `src/components/MeetingOutcomeReviewDrawer.jsx`: display `project?.title || project?.name || meeting.projectName`; reload extraction/reset editor only on `meeting?.id` change so background `onSnapshot` updates do not wipe unsaved notes or error state; added `Escape` key close, sticky drawer header, status dots, `break-words` wrapping, and accessible `<label>`s + focus rings on inline Edit fields.
- `src/hooks/useUserProfiles.js`: return `loading` state until initial `public_profiles` snapshot batch settles so Review Drawer and Ledger show `Resolving member…` / `Loading member…` instead of flashing `Member unavailable`.
- `src/pages/MeetingsPage.jsx`: added page subtitle, selected-card ring when reviewing outcomes, `flex-wrap` footer with bordered `Review outcomes` button, and surfaced meeting delete errors.
- `src/pages/DashboardPage.jsx`: added `scroll-mt-20` and a temporary 3.5s highlight on `?task=` navigation; removed noisy `Checking commitment link…` text on initial load.

**Verification:**
- Automated: `test:commitments` (24/24), `test:meetings` (5/5), `test:rules` (19/19 against Firestore emulator), `npm run lint`, `npm run build` all passed.
- Browser & viewports: Verified full workflow (Meetings → Review Drawer → Save/Extract → Owner states → Approve → Ledger → Refresh → Edit/Link Task → Dashboard → View Commitment → Source Meeting → Manual Create/Search/Archive/Restore) and zero horizontal overflow (`scrollWidth === innerWidth`) at `1440×900`, `1280×800`, `1024×768`, and `390×844` against local Auth + Firestore emulators (`demo-tasky`).


---

## 11. Gemini AI Extraction Integration

### Architecture
- **Proxy:** Cloudflare Worker (`worker/src/index.js`, `name = "evolvm-ai-api"`) exposing `POST /api/extract-meeting-outcomes` (and `OPTIONS` preflight) at `https://evolvm-ai-api.aaravpathak9984.workers.dev`.
- **Frontend Client:** `src/lib/geminiExtractionClient.js` (`createGeminiExtractionAdapter`, configured via `VITE_EVOLVM_AI_URL`) + `src/lib/meetingExtractionWorkflow.js` (`executeExtractionWorkflow`), wired into `src/components/MeetingOutcomeReviewDrawer.jsx`.
- **Fallback:** `localDeterministicAdapter` remains available when `VITE_EVOLVM_AI_URL` is unset or when the user explicitly clicks **Use local fallback** after an AI error. The UI labels `Gemini AI extraction` vs `Local deterministic fallback` explicitly.
- **Authority:** Gemini only proposes outcomes. Commitments are only created via `approveProposedCommitment()` after human review, owner resolution, and evidence verification.

### Authentication & Authorization
1. Worker extracts the `Authorization: Bearer <idToken>` header and verifies the Firebase ID token signature (`RS256` against Google's JWKS), `aud`, `iss`, `exp`, `iat`, `auth_time`, `sub`, and `user_id` (`worker/src/auth.js`).
2. Worker reads `meetings/{meetingId}` and (if `projectId` is present) `projects/{projectId}` via the Firestore REST API using the caller's Firebase ID token (`worker/src/firestore.js`), enforcing private-meeting creator-only access and active project membership.
3. Member display names are hydrated from `public_profiles/{uid}` on the server; client-supplied `ownerId` or `projectId` values are never trusted.

### Request & Response Contract
- **Request:** `POST /api/extract-meeting-outcomes` with JSON `{ meetingId, projectId?, sourceText, meetingDate?, timezone? }`. Max body size `131,072` bytes; max `sourceText` `50,000` chars. When `projectId` is provided, the Worker verifies `meeting.projectId === projectId`.
- **Response:** `{ modelProvider: 'gemini', modelVersion, promptVersion, decisions, proposedCommitments, openQuestions, followUps }`.
- **Schema Note:** Actual codebase uses `followUps` (not `followUpActions`), `createdBy`, `updatedAt`, `modelProvider`, `modelVersion`, and `promptVersion` on `meetings/{meetingId}/extractions/{extractionId}`.

### Model & Secret Configuration
- Primary model: `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL` in `worker/wrangler.toml`), using `responseMimeType: 'application/json'` and `responseJsonSchema`. Deprecated Gemini 2.5 identifiers are not used, and cloud paid fallback is disabled.
- Prompt version: `gemini-1.1.0` — explicitly retains commitments with vague/missing deadlines (e.g. `"soon"` → `dueAt: null`), separates follow-up actions from pure suggestions and completed work, and isolates untrusted `<meeting_notes>`.
- Secret `GEMINI_API_KEY` is stored exclusively as a Cloudflare Worker secret (`npx wrangler secret put GEMINI_API_KEY`). See `docs/GEMINI_EXTRACTION_SETUP.md`.

### Root Causes Fixed (2026-12-02)
1. **Missed commitments & follow-ups:** `SYSTEM_INSTRUCTION` did not explicitly instruct the model to keep explicit commitments with vague timing (`"soon"`) in `proposedCommitments` with `dueAt: null`, and `localDeterministicAdapter` missed `"please check"` / `"clean up"` follow-ups and did not filter out completed work or system-note injections.
2. **Owner matching (`Bob` / `Alice`):** `buildProjectMembers` and `buildAuthoritativeMembers` collapsed `displayName` and `email` into a single `name` string, `resolveOwnerForCommitment` only checked exact full-string equality (failing `"Bob"` against `"Bob Patel"`), and Worker `validateCategoryItem` did not resolve unambiguous `ownerName` hints when Gemini returned `ownerId: null`.
3. **Distinct Gemini error handling & UI guards:** Added distinct Worker/client error codes (`QUOTA_EXCEEDED`, `FREE_TIER_UNAVAILABLE`, `RATE_LIMITED`, `MODEL_UNAVAILABLE`, `INVALID_API_KEY`, `UPSTREAM_TIMEOUT`, `INVALID_AI_RESPONSE`) with non-retryable quota/key states, plus top summary counts, clear review-state badges, and disabled-approval explanations in `MeetingOutcomeReviewDrawer.jsx`.

### Known Limitations & Live Worker Verification
- **Live Worker status:** `POST https://evolvm-ai-api.aaravpathak9984.workers.dev/api/extract-meeting-outcomes` is live and enforces auth (`401 UNAUTHORIZED` without token) + CORS. Full live Gemini extraction cannot be verified until the rotated `GEMINI_API_KEY` is set via `npx wrangler secret put GEMINI_API_KEY`, the updated `worker/` code is deployed, and free-tier quota for `gemini-3.5-flash-lite` is confirmed in Google AI Studio.
- In-memory sliding-window rate limiter (`worker/src/rateLimit.js`) is per-Worker-isolate; for strict global rate limiting across edge POPs, pair with Cloudflare Rate Limiting rules or Durable Objects.
