# Commitments

## What Commitments Are

Commitments track explicit promises made by project members—who owns what, when it was originally due vs. currently due, source meeting evidence, optional linked task, and an append-only audit trail of every change.

---

## Files

| File | Purpose |
| --- | --- |
| `src/pages/CommitmentsPage.jsx` | UI page (`/commitments?project=<projectId>`): pulse summary, search/filter, create/edit modal, detail drawer with history, delete confirmation |
| `src/lib/commitments.js` | Pure logic: status constants, date helpers, overdue/due-soon/review checks, pulse aggregation, filtering/sorting, event type classification |
| `firestore.rules` | Access control, schema validation, atomic `lastEventId` / `changeSetId` enforcement, immutable original due dates, and delete rules |
| `src/lib/commitments.test.js` | Unit tests for `src/lib/commitments.js` |
| `src/lib/commitments.rules.test.js` | Emulator tests for Firestore security rules |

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
| `evidenceQuote` | `string \| null` | Optional, `<= 1000` chars |
| `evidenceTimestamp` | `string \| null` | Optional, `<= 80` chars |
| `reviewRequired` | `boolean` | Flags item for review |
| `createdBy` | `string` | Required, immutable, `request.auth.uid` |
| `createdAt` | `timestamp` | Required, immutable |
| `updatedAt` | `timestamp` | Required on create/update |
| `schemaVersion` | `number` | Must be `1` |
| `lastEventId` | `string` | Must match the `events` doc created in the same batch; must change on update |

### Event Document (Audit History)
Path: `projects/{projectId}/commitments/{commitmentId}/events/{eventId}`

| Field | Type | Rules / Notes |
| --- | --- | --- |
| `commitmentId` | `string` | Matches parent commitment |
| `projectId` | `string` | Matches parent project |
| `type` | `string` | `created`, `edited`, `owner_changed`, `due_date_changed`, `status_changed`, `task_linked`, `fulfilled`, `reopened`, `cancelled`, `superseded` |
| `actorId` | `string` | `request.auth.uid` |
| `createdAt` | `timestamp` | Server timestamp |
| `changeSetId` | `string` | Must equal `eventId` and parent commitment's `lastEventId` |
| `field` | `string` | Optional, `<= 80` chars |
| `previousValue` / `newValue` | `string \| number \| bool \| null` | Optional change diff |
| `reason` | `string` | Optional, `<= 300` chars |

---

## How It Works

### 1. Real-Time Sync
`CommitmentsPage.jsx` subscribes via `onSnapshot` to:
- `projects/{projectId}/commitments`
- `tasks` where `projectId == projectId` (for task linking)
- `projects/{projectId}/commitments/{selected.id}/events` when a commitment drawer is open (sorted newest-first)

### 2. Pulse & Filtering (`src/lib/commitments.js`)
- **Active**: `status === 'active'`
- **Due soon**: `currentDueAt` within `[now, now + 3 days]` and status in `['active', 'at_risk', 'blocked']`
- **Overdue**: `currentDueAt < now` and status not in `['fulfilled', 'cancelled', 'superseded']`
- **Blocked**: `status === 'blocked'`
- **Need review**: `reviewRequired === true` or missing `ownerId` or missing `currentDueAt`
- **Sort order**: earliest `currentDueAt` first (missing due dates last), tie-broken by latest `updatedAt`.

### 3. Atomic Create & Update
`save()` writes the commitment, its audit event, and an optional new linked task in a single Firestore `writeBatch`:
- Generates stable refs in `operationRefs` so retries don't duplicate writes (checks `getDoc(eventRef)` before committing).
- On create, sets `originalDueAt` and `currentDueAt` to the chosen due date and writes a `created` event.
- On edit, diffs the 10 mutable fields; if nothing changed, skips the write. Single-field changes emit a specific event type via `commitmentEventType()`; multi-field changes emit `edited` with `field: 'multiple'`.
- Firestore rules enforce `eventMatchesAfter` + `getAfter` cross-checks so neither a commitment nor an event can be written without the other.

### 4. Delete
`removeCommitment()` reads all docs in `commitments/{id}/events` and deletes the commitment plus every event doc in one `writeBatch`:
- Linked tasks in `tasks/{taskId}` are kept untouched.
- Firestore rules allow `delete` on commitments for `projectMember(projectId)` and allow `delete` on events only when `!existsAfter(commitmentPath(projectId, commitmentId))` (standalone event deletion and event updates remain blocked).

---

## Verification

```sh
npm run test:commitments
firebase emulators:exec --only firestore "npm run test:rules"
npm run lint
npm run build
```
