# Peerlytics AI Workspace System

[![CI](https://github.com/shoc05/Peerlytics/actions/workflows/ci.yml/badge.svg)](https://github.com/shoc05/Peerlytics/actions/workflows/ci.yml)

Academic collaboration platform with Firebase auth, Firestore as the only database, a TipTap workspace, and AI + plagiarism checks. Released as `v1.0.0`; see [Deployment](#deployment) for how it is hosted and what that limits.

## Features

- **Firebase Authentication** — email/password signup and login with Student / Lecturer roles
- **Firestore database** — users, groups (workspace = project = group), documents, versions, activity, analytics, reports, submissions, grades
- **Invite-only projects** — new users see “No projects yet”; create a project or get invited (no default data)
- **Lecturer gating** — lecturers only see projects after student submission
- **Protected routes** — `/dashboard` requires login; unauthenticated users go to `/login`
- **Workspace** — Google Docs–style TipTap editor with autosave, version history, paste detection
- **Check & Submit** — backend analysis (AI likelihood, writing quality, grammar; see `docs/analysis.md`), plus paste events. Only for workspaces made under an institution's plan; a group submits once. If a provider is unavailable, the submission still goes through. AI detection is a signal, not proof
- **Lecturer tools** — analytics, submission reports, grade overrides (existing UI preserved)

## Setup

You need Node.js 22 and Git, plus Java 21 for the Firebase emulator tests. There is no database server to run: Firestore is the only database. All commands run from the repo root unless a step says otherwise.

### 1. Install dependencies

The frontend (repo root) and the backend (`backend/`) are two separate packages, so install both:

```bash
npm install
cd backend
npm install
cd ..
```

The live-editing server in `collab/` is a third package and is only needed with the `yjs_enabled` flag on; see `collab/README.md`.

Run this again **after every `git pull` that changes a `package.json`**. Otherwise Vite stops with errors like `Failed to resolve import "dompurify"`, and tests fail with `Cannot find package 'jsdom'`.

### 2. Firebase project

The team project is **peerlytics-4367c** (`.firebaserc`). Ask Sangay for access. If you are setting up a new project instead:

1. Create a project at [Firebase Console](https://console.firebase.google.com/).
2. Authentication → Sign-in method: turn on **Email/Password** and **Google**.
3. Create a **Firestore Database**.
4. Register a **Web app** and copy its config values into `.env` (step 3).
5. Deploy the rules: `firebase deploy --only firestore:rules,firestore:indexes` (see `DEPLOY-FIREBASE.md`).

**Service account key (backend).** The role routes, Google sign-up, the server deadline lock and the reminder emails need it.

1. Firebase Console → ⚙ Project settings → **Service accounts** → **Generate new private key**.
2. Save the file as `backend/serviceAccountKey.json`. Git ignores it; never commit it or send it in chat.

The key must come from the same project as the `VITE_FIREBASE_*` values. A key from another project makes Google sign-up fail with "Your sign-in could not be verified".

### 3. Environment variables

Copy `.env.example` to `.env` in the repo root. One file serves the frontend and the backend.

```bash
cp .env.example .env
```

Then fill in:

| Variable | Where it comes from |
|---|---|
| `VITE_FIREBASE_*` | The web app config from step 2 |
| `FIREBASE_SERVICE_ACCOUNT` | `./serviceAccountKey.json` (the path is relative to `backend/`) |
| `CORS_ORIGIN` | `http://localhost:3000` |
| `FLAG_AI_PROVIDER`, `PANGRAM_API_KEY`, `OPENAI_API_KEY`, `LANGUAGETOOL_URL` | Pangram, OpenAI and LanguageTool (`docs/analysis.md`) |
| `HF_API_KEY`, `VWT_API_KEY` | Hugging Face and Virtual Writing Tutor keys, the backup services. Without them, analysis shows "unavailable" and submissions still work |
| `SMTP_USER`, `SMTP_PASS` | Optional, for reminder emails. With Gmail, `SMTP_PASS` is an **App Password**, not your normal password |

Leave the other values as they are in `.env.example`. Each one has a comment that explains it.

### 4. Run locally

**Terminal 1 — frontend:**

```bash
npm run dev
```

**Terminal 2 — API:**

```bash
npm run dev:server
```

Check the API's start-up lines. With everything set up, there is no "is not set" warning, and it prints `Server deadline lock ON`. http://localhost:5000/api/health should answer `"ok": true`.

- Sign up: http://localhost:3000/signup
- Sign in: http://localhost:3000/login
- App: http://localhost:3000/dashboard

### 5. Lint and tests

```bash
npm run lint
npm test
cd backend
npm run lint
npm test
cd ..
```

The tests below start the Firebase emulators on your computer, so the live project is never touched:

```bash
npm run test:rules       # who may read and write what
npm run test:stores      # classes, modules, colleges
npm run test:billing
npm run test:auth
npm run test:deadlines
```

### After every `git pull`

```bash
npm install
cd backend
npm install
cd ..
```

Then restart both terminals.

## Firestore collections

| Collection | Purpose |
|------------|---------|
| `users/{uid}` | Profile: name, email, role, groupId |
| `groups/{groupId}` | Workspace metadata, memberIds, lecturerIds |
| `groups/{id}/folders`, `files`, `versions`, `activity`, `pasteEvents`, `grades`, `overrides`, `feedback`, `notifications`, `presence` | Workspace & collaboration |
| `analytics/{groupId}/members/{uid}` | Contribution metrics |
| `documents/{fileId}` | HTML/text document bodies |
| `reports/{reportId}` | AI + plagiarism reports |
| `submissions/{id}` | Handed-in work, one per lecturer. Written by the backend only |

New users start with no project. Students must either create a project or be invited into one by a lecturer before their workspace becomes available.

## Auth flows

- **Sign-up** — nobody chooses a role. After verifying their email, a person gets a free account (2 workspaces, 5 students in each).
- **Lecturers** — a college admin invites their exact email address; signing up or in with it makes them a lecturer there.
- **College admins** — appointed by a super admin.
- **Invite member** — Groups tab: invite by email (user must already have an account)

## Branding

Logo: `public/logo.png` — used on Login, Signup, navbar, and loading screen.

## Production build

```bash
npm run build
npm run preview
```

## API

`POST /api/groups/{groupId}/submission` — body: `{ type: 'file' | 'folder', id }` — the server reads the saved work, analyses it and returns the report. The other routes are in `backend/openapi.yaml`.

## Admin access

There is no default admin account. To make the first `superAdmin`:

1. Sign up normally, then copy your **User UID** from Firebase Console → Authentication → Users.
2. From the repo root, with `FIREBASE_SERVICE_ACCOUNT` set in `.env`, run:

   ```bash
   node backend/src/auth/set-role.js <your-uid> superAdmin
   ```

3. Sign out and back in. You now get the **Admin · Grading Oversight** screen.

After that, a superAdmin changes other users' roles through `POST /api/admin/users/:uid/role`. Nobody can change their own role. See `docs/auth-contract.md`.

## College licensing

Licensing is not finished. What exists is the licence history under `colleges/{id}/licences` in Firestore (plan, seats, monthly AI budget, start and end dates), set through `/api/admin/colleges`, and the `licensing_enabled` flag, which is off by default. Paid plans, payments and lecturer seats are separate: `backend/src/billing/`.

## Deployment

Staging and production both run on one PC, not a cloud VM: WSL2 Ubuntu with Docker Desktop and a GitHub self-hosted runner (`DEPLOY_MODE=local`). Full steps are in `docs/deploy.md`.

| | Trigger | Website | API |
|---|---|---|---|
| **Staging** | CI passes on `develop` | https://shoc05.github.io/Peerlytics/ | `http://staging.localhost` |
| **Production** | A `v*.*.*` tag on `main`, then approval | https://peerlytics-4367c.web.app | `http://prod.localhost` |

Limits of this setup:

- The API addresses only exist on that PC, so features that need the backend only work there, and only while it is on.
- A deploy waits until the PC, Docker Desktop and the runner (`cd ~/actions-runner && ./run.sh` in Ubuntu) are all running.
- On a free GitHub plan, the repository must be public for the staging website and the production approval step to work.
- There is one machine and no high availability. Production's blue/green switch and `infra/scripts/rollback.sh prod` cover a bad release, not the PC going down.

## Direct pushes

Every change to `develop` and `main` goes through a pull request. Two guards check this:

- **On GitHub:** the *Push guard* workflow (`.github/workflows/push-guard.yml`) runs on every push to `develop` and `main`. If any pushed commit did not come through a merged pull request, the run fails, an issue titled "Direct push to &lt;branch&gt; by &lt;user&gt;" is opened with the `direct-push` label, and the job summary lists the commits. Bots and anyone in the repository variable `ALLOWED_DIRECT_PUSHERS` (comma-separated usernames, empty by default) are skipped.
- **On your computer:** the `pre-push` hook in `.githooks/` refuses a push to `develop` or `main` with "Push to your feature branch and open a PR instead." `npm install` turns it on (`git config core.hooksPath .githooks`).

The local hook can be skipped with `git push --no-verify`, but the workflow still catches the push.

**If you pushed to `develop` or `main` by mistake:**

1. Don't force-push. Create a branch from `develop` (or `main`) and revert the commit there: `git revert <sha>`.
2. Push that branch and open a PR to undo the change.
3. Redo your change on a feature branch and open a normal PR. Mention the `direct-push` issue so Sangay can close it.
