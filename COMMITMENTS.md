# Commitments

## What Commitments Are

Commitments track explicit promises made by project members—who owns what, when it was originally due vs. currently due, source meeting evidence, optional linked task, and an append-only audit trail of every change.

---

## Files

| File | Purpose |
| --- | --- |
| `src/pages/CommitmentsPage.jsx` | UI page (`/commitments?project=<projectId>`): pulse summary, filters, create/edit modal, Archived access, restore action, and event history |
| `src/lib/commitments.js` | Statuses, date serialization, pulse calculations, filtering/sorting, deterministic transition IDs, and migration planning |
| `src/lib/commitmentWrites.js` | Shared Firestore transactions for retry-safe saves, archive/restore transitions, and paginated queries |
| `firestore.rules` | Member access, schema validation, atomic commitment/event enforcement, `isArchived` transition guards, immutable original deadlines |
| `firestore.indexes.json` | Composite index for paginated archived commitments (`isArchived` ASC, `deletedAt` DESC) |
| `scripts/migrate-commitments-is-archived.mjs` | Idempotent REST backfill script for `isArchived` (`--dry-run` / `--apply`) |
| `src/lib/commitments.test.js` | Unit tests for `src/lib/commitments.js` |
| `src/lib/commitments.rules.test.js` | Firestore Emulator tests for access rules, atomic saves, idempotent archive/restore, and cursor pagination |

---

## Data Model

### Commitment Document
Path: `projects/{projectId}/commitments/{commitmentId}`

| Field | Type | Rules / Notes |
| --- | --- | --- |
| `projectId` | `string` | Required, immutable, matches parent project |
| `title` | `string` | Required, `1..180` chars |
| `description` | `string` | `0..2000` chars |
| `status` | `string` | One of `active`, `at_risk`, `blocked`, `fulfilled`, `cancelled`, `superseded` |
| `ownerId` | `string \| null` | `null` or project `leaderId` / `memberIds` entry |
| `originalDueAt` | `timestamp \| null` | Set on create, **immutable** on update |
| `currentDueAt` | `timestamp \| null` | Editable due date |
| `linkedTaskId` | `string \| null` | Must exist in `tasks/{taskId}` with same `projectId` |
| `sourceMeetingTitle` | `string \| null` | Optional, `<= 180` chars |
| `sourceMeetingId` | `string \| null` | Optional; linked meeting must belong to the same project |
| `evidenceQuote` | `string \| null` | Optional, `<= 1000` chars |
| `evidenceTimestamp` | `string \| null` | Optional, `<= 80` chars |
| `reviewRequired` | `boolean` | Flags item for review |
| `createdBy` | `string` | Required, immutable, `request.auth.uid` |
| `createdAt` | `timestamp` | Required, immutable |
| `updatedAt` | `timestamp` | Required on create/update |
| `schemaVersion` | `number` | Must be `1` |
| `revision` | `number` | Starts at `1`; increments on every update, archive, or restore |
| `isArchived` | `boolean` | Canonical archive flag (`false` active, `true` archived); required on create |
| `deletedAt` | `timestamp \| null` | Non-null when archived; cleared on restore |
| `deletedBy` | `string \| null` | Archiving member's user ID; cleared on restore |
| `lastEventId` | `string` | Must match event written atomically with this change |

### Event Document (Audit History)
Path: `projects/{projectId}/commitments/{commitmentId}/events/{eventId}`

| Field | Type | Rules / Notes |
| --- | --- | --- |
| `commitmentId` | `string` | Matches parent commitment |
| `projectId` | `string` | Matches parent project |
| `type` | `string` | `created`, `edited`, `owner_changed`, `due_date_changed`, `status_changed`, `task_linked`, `fulfilled`, `reopened`, `cancelled`, `superseded`, `archived`, `restored` |
| `actorId` | `string` | `request.auth.uid` |
| `createdAt` | `timestamp` | Server timestamp |
| `changeSetId` | `string` | Must equal `eventId` and parent commitment's `lastEventId` |
| `field` | `string` | Optional, `<= 80` chars |
| `previousValue` / `newValue` | `string \| number \| bool \| null` | Optional diff; dates are ISO 8601 strings or null |
| `reason` | `string` | Optional, `<= 300` chars |

---

## How It Works

### 1. Real-Time Sync & On-Demand Queries
`CommitmentsPage.jsx` minimizes Firestore read quota while keeping the active ledger live:
- **Active commitments**: `onSnapshot` on `projects/{projectId}/commitments` filtered by `where('isArchived', '==', false)`.
- **Archived commitments**: Loaded on demand (one-time `getDocs`, 20 per page, ordered by `deletedAt` desc) only when the **Archived** view is opened, with cursor pagination (`startAfter`).
- **Project tasks**: Loaded once (`getDocs`, `limit(50)`) only when the create/edit modal opens (and cleared on close); the detail drawer fetches only the single linked task via `getDoc`.
- **Event history**: Loaded on demand (`getDocs`, 50 newest events per page, ordered by `createdAt` desc) when a commitment drawer opens, with `Load older history` cursor pagination.

### 2. Pulse & Filtering (`src/lib/commitments.js`)
- **Active**: `status === 'active'`
- **At risk**: `status === 'at_risk'`
- **Due soon**: `currentDueAt` within `[now, now + 3 days]` and status in `['active', 'at_risk', 'blocked']`
- **Overdue**: `currentDueAt < now` and status not in `['fulfilled', 'cancelled', 'superseded']`
- **Blocked**: `status === 'blocked'`
- **Need review**: `reviewRequired === true` or missing `ownerId` or missing `currentDueAt`
- Archived records are excluded from all normal filters and pulse counts; choose **Archived** to find them.
- Pulse categories can overlap.
- **Sort order**: earliest `currentDueAt` first (missing due dates last), tie-broken by latest `updatedAt`.

### 3. Atomic Create & Update
`CommitmentsPage.save()` prepares the document and event, then calls `saveCommitmentAtomically()` in `src/lib/commitmentWrites.js`:
- A single `runTransaction` writes commitment, event, and optional linked task together.
- Each UI save operation keeps stable commitment, task, and event references. The event ID derives from that operation's ID. A retry that finds the event returns without repeating writes.
- Updates compare the stored `revision` with the revision shown in the editor. Stale edits fail with a conflict message; successful updates increment `revision`.
- Create sets both deadline fields to the selected date. If there is no deadline, both are null. Later deadline edits change `currentDueAt` only; `originalDueAt` stays null or retains its create-time value.
- Date changes store ISO 8601 strings in event values. The history drawer formats dates and event times in the viewer's local locale.
- Single-field changes use a specific event type; multi-field changes use `edited` with `field: 'multiple'`.
- Firestore rules require the matching event and commitment to be written atomically. Linked task must belong to the same project.

### 4. Archive and Restore
- Archiving and restoring run via `transitionCommitmentArchiveAtomically()` in `src/lib/commitmentWrites.js` using a deterministic event ID (`commitmentTransitionEventId(commitmentId, action, expectedRevision)`).
- Retries and concurrent identical transitions detect the existing deterministic event and return idempotently without incrementing `revision` twice or creating duplicate events; stale revisions reject with a conflict error.
- Archiving sets `isArchived: true`, `deletedAt`, and `deletedBy`, then appends an `archived` event atomically. It keeps event history and linked tasks.
- The **Archived** control beside the ledger filter loads archived commitments on demand (20 per page). Open one to read its details and history, then choose **Restore commitment** to return it to the normal ledger.
- Restore sets `isArchived: false`, clears `deletedAt` and `deletedBy`, increments `revision`, and appends a `restored` event atomically.
- Firestore rules block normal edits on archived records and block permanent commitment/event deletion. Linked tasks remain untouched.

### 5. Firestore Access
- Only authenticated project members can read or write commitments and events.
- `ownerId` must be null or a project member. `linkedTaskId` and `sourceMeetingId`, when set, must reference the same project.
- `createdBy`, event `actorId`, and `deletedBy` must match the authenticated user when written.
- `createdAt`, `projectId`, `schemaVersion`, and `originalDueAt` cannot be changed after creation.
- Existing events cannot be updated or deleted. Commitment deletion is denied; use archive and restore.

---

## Verification

```sh
npm run test:commitments
firebase emulators:exec --only firestore "npm run test:rules"
npm run lint
npm run build
```

The unit suite covers pulse rules, archive filtering, date serialization, and revision checks. The emulator suite exercises the same atomic save function used by the page, including retry idempotency and stale-edit rejection, plus access, cross-project link, deadline immutability, date-value, archive, and restore rules.
