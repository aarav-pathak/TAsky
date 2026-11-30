# Evolvm

**Live Web App:** [https://evolvm.tech](https://evolvm.tech)<br>
**Android Package:** `com.evolvm.app` (Capacitor 8)

Evolvm is a real-time team workspace for managing projects, task checklists, calendar deadlines, collaborative notes, daily standups, and scheduled meetings across desktop, mobile web, and Android.

---

## 1. What Evolvm Is

Evolvm replaces scattered task lists, meeting docs, and status pings with a single calm, fast workspace backed by Firebase:

- **Project-centric collaboration:** Organize work into projects with a leader (`leaderId`) and invited members (`memberIds`), or join via shareable invite codes (`/join/:code`).
- **Real-time by default:** Changes to tasks, notes, standups, meetings, and team rosters sync live across tabs and devices using Firestore `onSnapshot` listeners and IndexedDB offline persistence.
- **Cross-platform:** Runs as a React SPA on the web (`evolvm.tech`) and as a native-wrapped Android app (`com.evolvm.app`) built from the same `dist/` bundle.

---

## 2. What's Live Now

### Core Workspace (Authenticated Routes)

| Route | Page | What's Live |
| :--- | :--- | :--- |
| `/dashboard` | `DashboardPage` | Project switcher, project creation, task creation & checklists, **Checked by / Unchecked by** user attribution on task toggles, and a scrollable **24-hour rolling standup feed** per project. |
| `/calendar` | `CalendarPage` | Deadline and schedule view synced with project tasks, plus mobile-friendly DateTimePicker modal. |
| `/notes` | `NotesPage` | Personal and team-scoped (`visibility: 'team'`) notes linked to projects. |
| `/team` | `TeamPage` | Workspace member roster, role management, and shareable invite link/code generation (`InviteCardModal`). |
| `/join/:code` | `JoinPage` | One-click project join flow backed by `project_invites` and `project_joins` verification. |
| `/meetings` | `MeetingsPage` | Scheduled project meetings scoped strictly to project members. |
| `/notifications` | `NotificationsPage` | Live activity feed (`useNotifications`) scoped to **teammate** project updates (self-activity excluded). |
| `/profile` | `ProfilePage` | Display name, custom avatar picker, light/dark theme toggle (`ThemeContext`), and full account deletion. |

### Public, Onboarding & Platform Features

- **Authentication (`/auth` — `AuthPage`):** Email/password sign-in & sign-up, password reset (`sendPasswordResetEmail`), and Google Sign-In via popup (`signInWithPopup` with `prompt: 'select_account'`).
- **First-Run Onboarding (`OnboardingWizard`):** Enforced post-signup onboarding flow with launch video (`evolvm-launch.mp4` / `evolvm-launch.jpg`) and initial project/workspace setup.
- **Public Info & Legal (`/about`, `/privacy` — `AboutPage`):** Product overview, credits, Terms of Service, Privacy Policy, Cookie/localStorage notice, interactive `AppTour`, and Android APK download card (`DownloadAppCard`).
- **Error & 404 Handling (`/error`, `*`):** `SetupErrorBoundary` (`ErrorFallback`) and custom `NotFoundPage` (`Herbarium404Background`).
- **SEO & PWA Readiness:**
  - `public/sitemap.xml` and `public/robots.txt` for Google Search Console (`https://evolvm.tech/sitemap.xml`).
  - Open Graph & Twitter card meta tags with `public/og-image.png` and Google site verification tag in `index.html`.
  - Service Worker (`public/sw.js`) caching static `/assets/*`, `favicon.svg`, and Google Fonts.

---

## 3. How It Works (Architecture)

### Tech Stack

- **Frontend:** React 19, Vite 8, React Router 7 (lazy-loaded route chunks), Tailwind CSS v4 (`@tailwindcss/vite`), Framer Motion, Lucide React, Radix Slot.
- **Backend / BaaS:** Firebase Authentication, Cloud Firestore, Firebase Analytics (`firebase` v12).
- **Mobile:** Capacitor 8 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`).
- **Hosting & CI/CD:** Vercel (primary web domain `evolvm.tech`) + GitHub Actions auto-deploy to Firebase Hosting (`.github/workflows/firebase-deploy.yml`).

### Authentication & Session Flow

1. `AuthProvider` (`src/contexts/AuthContext.jsx`) subscribes to `onAuthStateChanged`.
2. On sign-in, it subscribes to `users/{uid}` in Firestore and mirrors `displayName` and `photoURL` into `public_profiles/{uid}` so teammates can resolve avatars and names without exposing private user documents.
3. **Google Sign-In (`src/lib/auth.js`):** Uses `signInWithPopup` exclusively (never `signInWithRedirect`, which breaks on Safari/Brave/ITP due to partitioned cross-origin `sessionStorage`).
4. **Same-Origin Auth Proxy (`vercel.json`):** Rewrites `/__/auth/(.*)` to `https://taskmanager-1f579.firebaseapp.com/__/auth/$1` so OAuth handler state stays same-origin on `evolvm.tech`.

### Real-Time Sync & Offline Persistence

- `src/lib/firebase.js` initializes Firestore with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` for instant IndexedDB-backed reads, multi-tab coordination, and offline resilience.
- `src/lib/firestoreQueries.js` deduplicates project listeners per user (`subscribeToAccessibleProjects`), running two `onSnapshot` queries (`leaderId == uid` and `memberIds array-contains uid`), merging/normalizing member records, and debouncing listener teardown.
- `src/hooks/useUserProfiles.js` batches `public_profiles` lookups in chunks of up to 30 `documentId()`s to match Firestore query limits.

### Firestore Data Model & Security Rules (`firestore.rules`)

| Collection | Purpose | Access Rules |
| :--- | :--- | :--- |
| `users/{userId}` | Private user account data | `get`: signed-in; `list`: disabled; `write`: owner only |
| `public_profiles/{userId}` | Public `displayName` & `photoURL` | `get`: signed-in; `list`: signed-in (`limit <= 30`); `write`: owner only |
| `projects/{projectId}` | Project metadata, `leaderId`, `memberIds`, `members` | `list`: leader or member; `create`: leader; `update`: leader, member, or verified `canJoinProject`; `delete`: leader |
| `project_invites/{code}` | Invite codes mapped to `projectId` | Signed-in read/write |
| `project_joins/{joinId}` | Join proof docs (`{projectId}_{uid}`) checked via `getAfter` | Signed-in read/write |
| `tasks/{taskId}` | Project/personal tasks & completion attribution | Creator or `projectMember` read/update; creator or `projectLeader` delete |
| `meetings/{meetingId}` | Scheduled meetings | Creator or `projectMember` read/update; creator or `projectLeader` delete |
| `notes/{noteId}` | Personal or `visibility: 'team'` notes | Creator, `team` visibility, or `projectMember` read/update; creator or `projectLeader` delete |
| `standups/{standupId}` | 24h rolling project status updates | `projectMember` read/create; author (`uid`) update/delete |
| `workspace_members/{memberId}` | Workspace roster entries | Signed-in read/write |
| `activity_logs/{logId}` | Immutable audit/notification events | Creator or `projectMember` read; creator create; `update, delete: if false` |

### Hosting & Routing

- **Vercel (`vercel.json`):** Serves static files from `dist/` (including `sitemap.xml`, `robots.txt`, `sw.js`, media assets) first, proxies `/__/auth/*` to Firebase Auth, and falls back all other routes to `/` for React Router.
- **Firebase Hosting (`firebase.json`):** Serves `dist/` with immutable caching for `/assets/*` JS/CSS/fonts, `no-cache` for `index.html`, and SPA rewrite excluding `.apk` files.

---

## 4. What We're Building (Roadmap & Next Steps)

Grounded in current repository configuration and active work:

1. **Android Push Notifications (FCM):** `android/app/build.gradle` already checks for `google-services.json` and conditionally applies `com.google.gms.google-services` — wiring `google-services.json` and notification channels enables native Android push alerts for teammate activity and meetings.
2. **Signed Play Store Release Pipeline:** Transitioning `android/` (`com.evolvm.app`, currently `versionCode 1`, `minifyEnabled false`) to signed release builds with R8/ProGuard minification for Google Play distribution.
3. **Full Custom `authDomain` Cutover:** Completing Firebase Console authorized-domain and OAuth client configuration for `www.evolvm.tech` / `evolvm.tech` to eliminate dependency on `taskmanager-1f579.firebaseapp.com`.
4. **Search Indexing & Growth:** Monitoring `https://evolvm.tech/sitemap.xml` in Google Search Console for `/auth`, `/about`, and `/privacy` indexing.
5. **Product Direction:** Next feature priorities are being evaluated via `evolvm-strategy-questions.html`.

---

## 5. Repository Structure

```text
├── .github/workflows/
│   └── firebase-deploy.yml      # Auto-deploy dist/ to Firebase Hosting on main push
├── android/                     # Capacitor Android project (com.evolvm.app)
├── public/                      # Static assets served at root (sitemap.xml, robots.txt, sw.js, og-image.png, evolvm-launch.mp4)
├── src/
│   ├── components/              # Layout, ProtectedRoute, OnboardingWizard, InviteCardModal, AppTour, ErrorBoundary
│   ├── contexts/                # AuthContext, ThemeContext
│   ├── design/                  # EvolvmLogo, NotchCard, avatar system
│   ├── hooks/                   # useNotifications, useUserProfiles
│   ├── lib/                     # firebase.js, auth.js, firestoreQueries.js, utils.js
│   ├── pages/                   # Route pages (Dashboard, Calendar, Notes, Team, Meetings, Join, Notifications, Profile, Auth, About, NotFound)
│   └── App.jsx                  # Router & route protection setup
├── capacitor.config.json        # Capacitor config (com.evolvm.app, evolvm.tech allowNavigation)
├── firebase.json                # Firestore rules/indexes & Firebase Hosting config
├── firestore.rules              # Production Firestore security rules
├── vercel.json                  # Vercel OAuth proxy & SPA rewrites
└── package.json                 # Scripts & dependencies
```

---

## 6. Local Development

### Prerequisites

- Node.js 20+
- npm
- Android Studio / JDK (only if building the Android app)

### Commands

```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Run ESLint
npm run lint

# Build production web bundle (outputs to dist/)
npm run build

# Preview production build locally
npm run preview
```

### Android (Capacitor)

```bash
# Build web assets and sync into android/
npm run build && npx cap sync android

# Open in Android Studio
npx cap open android
```
