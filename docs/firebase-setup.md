# Firebase setup and deployment

How to set up Firebase for Peerlytics, and how to put the app online. Sections 1 to 6 are done once. Section 7 is the deployment.

Nothing is deployed by GitHub. CI only tests, without secrets.

> **Never put real keys in any file in the repo.** Real values go only in your own `.env`, which git ignores, and in the hosts' environment settings. `.env.example` lists the names with empty values.

## 1. What you need

- A Firebase project. The repo's default project is in `.firebaserc`; use `firebase use <project-id>` to pick another.
- The Firebase CLI: `npm install -g firebase-tools`, then `firebase login`.
- **Authentication** with Email/Password turned on (console → Build → Authentication → Sign-in method).
- **Cloud Firestore** in production mode (console → Build → Firestore Database).
- **Storage** (console → Build → Storage) for payment screenshots and the payment QR image. Storage needs the Blaze (pay-as-you-go) plan. Without Storage the admin screens still work, but nobody can attach a screenshot or upload a QR image.
- **Remote Config** (console → Run → Remote Config) for the feature flags.

## 2. The web config (website)

1. Console → Project settings (gear icon) → **General** → **Your apps**.
2. If there is no web app yet, click the `</>` icon, give it a name and register it. Hosting does not need to be ticked.
3. Under **SDK setup and configuration**, choose **Config**. Copy the six values into your `.env`:

| `firebaseConfig` key | `.env` name |
|---|---|
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `storageBucket` | `VITE_FIREBASE_STORAGE_BUCKET` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

These values end up in the built website, where anyone can read them; `firestore.rules` and `storage.rules` are what protect the data. They still belong in `.env` and the build settings, not in a file in the repo. Without them the website shows a "Firebase required" screen.

## 3. A service account key (backend and collab server)

The backend uses the Admin SDK for roles (custom claims), the billing and college admin routes, the deadline lock and the reminder emails. The collab server uses it to check ID tokens and store documents.

1. Console → Project settings → **Service accounts** → **Generate new private key**. A JSON file downloads.
2. Keep the file **outside the repo folder** (for example in your Documents folder). Never commit it or send it in chat.
3. Set `FIREBASE_SERVICE_ACCOUNT` to either:
   - the file's path, relative to `backend/` (or absolute); or
   - the JSON itself on one line, in single quotes: `FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'`.

If a key gets out, delete it on the same Service accounts page (Manage service account permissions → Keys) and generate a new one.

## 4. Where each value goes

| Value | Local development | Backend host | Collab host | Website build |
|---|---|---|---|---|
| `VITE_FIREBASE_*` (six) | `.env` | — | — | `.env` on the computer that builds it |
| `VITE_API_URL`, `VITE_COLLAB_URL` | `.env` (empty) | — | — | `.env` when building; see section 7 |
| `FIREBASE_SERVICE_ACCOUNT` | `.env` | the host's environment settings, as the JSON itself | the same | never |
| `CORS_ORIGIN`, `PORT`, `PANGRAM_API_KEY`, `OPENAI_API_KEY`, `HF_API_KEY`, `VWT_API_KEY`, `SMTP_*` | `.env` | the host's environment settings | — | never |
| `COLLAB_PORT`, `COLLAB_DEBOUNCE_MS` | `.env` | — | the host's environment settings | never |

`.env.example` lists every name with a one-line comment.

## 5. Password reset emails

"Forgot password?" on the sign-in page (`/forgot-password`) sends Firebase's reset email. Two settings in console → Authentication → **Templates** → **Password reset**:

- **Action URL** (pencil icon → *Customize action URL*): set it to `https://<your-site>/reset-password`. The link then opens the app's own page, styled like sign-in. If you leave the default, Firebase's own page resets the password and then returns to `/login`; both work.
- **Sender name and reply-to**: optional; set them so the email looks like it comes from Peerlytics.

The site's domain must be in Authentication → Settings → **Authorized domains** (`localhost` is there by default). The page never says whether an email address has an account.

### Email verification

Sign-up with email and password sends Firebase's **Email address verification** email. Until the link is clicked, the app shows a "Check your email" screen (with *Resend email*) instead of the dashboard. Google accounts and the two admin roles are not held.

- Firebase uses **one action URL for all templates**. With it set to `/reset-password` as above, verification links open the same page, which sees `mode=verifyEmail` and confirms the address (`src/components/EmailAction.jsx`). With the default URL, Firebase's own page confirms it; the user then presses *I've verified my email*.
- Accounts that signed up with a password **before this change** and never verified will see the "Check your email" screen on their next sign-in. They press *Resend email* and click the link. To let one through without the email, mark it verified in the Admin SDK (`auth.updateUser(uid, { emailVerified: true })`).

### Institutions register

Someone with a verified account opens `/register-institution` (linked from the sign-up page and the profile) and sends a short form. A super admin approves or refuses it under Institutions. Approving makes the college, university or school and turns that person into its admin, who signs in again and chooses a plan. A super admin can also add an institution and appoint its admin directly.

### Lecturers are invited

Nobody chooses a role at sign-up. The college admin invites a lecturer's exact address (Lecturers → Invite lecturer). When that address is verified, the account becomes a lecturer there. Someone who already had an account sees the invitation on the dashboard and accepts it. Everyone else gets a free account: 2 workspaces of their own, 5 students in each.

The institution's email domain is optional. When it is set, it only stops typing mistakes in invitations.

## 6. Roles

Roles are Firebase custom claims (`superAdmin`, `collegeAdmin`, `lecturer`, `student`), mirrored to `users/{uid}.role`. The backend checks them on every request except `/api/health`.

- **First super admin.** Sign up in the website, copy your UID from console → Authentication, then run, from the repo root:

  ```bash
  node backend/src/auth/set-role.js <uid> superAdmin
  ```

  Sign out and in again so the new claim reaches the browser. After that, super admins change roles on the **Users** screen. A super admin can't be demoted, and nobody can be made a super admin, from the screens; use the script for that.
- **College admins** are appointed by a super admin on the **Institutions** screen (colleges, universities and schools). The person signs up first.
- **Existing accounts from before custom claims:** run once, after the backend is deployed:

  ```bash
  node backend/src/auth/migrate-roles.js --dry-run   # shows what would change
  node backend/src/auth/migrate-roles.js
  ```

## 7. Deploy

Four things make up the app, and only the first two are on Firebase Hosting and Firestore:

| Part | Where it runs |
|---|---|
| Website (`dist/`) | Firebase Hosting |
| Rules and indexes | Firestore and Storage |
| API (`backend/`) | **Not on Firebase Hosting.** It needs a Node 22 host |
| Live editing (`collab/`) | Optional. Leave `yjs_enabled` off and nothing needs it |

Without the API people can open the website, but they can't finish signing up, make a workspace, join a class, hand in work or pay. So the website, the rules and the API go live together.

### Before you start

1. Merge the version you want into `develop`, with CI green.
2. Run `npm run test:rules`. It tests `firestore.rules` and `storage.rules` on your computer.
3. `firebase login:list` shows the account that owns the project, and `firebase use` shows the right project.

### Step 1: the API

Any host that runs Node 22 works. It needs the **whole repo**, not only `backend/`, because the backend also loads a few files from `src/utils`.

| Setting | Value |
|---|---|
| Build command | `npm ci --prefix backend` |
| Start command | `node backend/server.js` |
| Health check | `/api/health` |

Environment settings on the host:

| Name | Value |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | the key's JSON on one line |
| `CORS_ORIGIN` | `https://<project-id>.web.app,https://<project-id>.firebaseapp.com` |
| `NODE_ENV` | `production` |
| `DEADLINE_TIMEZONE` | `Asia/Thimphu` |
| `HF_API_KEY`, `PANGRAM_API_KEY`, `OPENAI_API_KEY`, `SMTP_*` | only the ones you have. A missing one is shown as unavailable |

The host sets `PORT` itself. Open `https://<api-address>/api/health`; it should say `"ok": true`.

**If the host sleeps when nobody uses it** (most free ones do): the first visit after a quiet time is slow, and reminder emails are only sent while it is awake. Deadlines still hold, because `firestore.rules` stops writing at the deadline. Work that was due is handed in when the API wakes up. Some free hosts also block the email ports, so invitations are recorded but not emailed.

### Step 2: rules and indexes

From the repo root:

```bash
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only storage          # only when Storage is turned on (Blaze plan)
```

Wait until Firestore → Indexes says every index is **Enabled**; it can take a few minutes.

### Step 3: the website

Put the API's address in `.env` as `VITE_API_URL`, without `/api`. Then:

```bash
npm run build
firebase deploy --only hosting
```

Make `VITE_API_URL` empty again afterwards, or your local website will use the live API.

### Step 4: check it

1. Open the site, sign in as the super admin, and open Institutions and Plans.
2. Sign up with a new address, verify it and make a workspace.
3. Optional: `BASE_URL=https://<project-id>.web.app/ API_URL=https://<api-address> npm run test:e2e:staging`.

### Going back

- **Website:** console → Hosting → release history → **Rollback**.
- **API:** deploy the earlier commit again on the host.
- **Rules:** console → Firestore → Rules → history, or deploy the earlier commit's rules.

`firebase hosting:disable` takes the website down. Accounts and data stay.

## 8. Remote Config and Storage CORS

**Remote Config.** Run `firebase deploy --only remoteconfig` once, for a new project. Deploying `remoteconfig.template.json` **replaces** the live template, so every flag goes back to its default (off). To change one flag, change it in the console instead (Run → Remote Config → edit the parameter → Publish changes). See [feature-flags.md](feature-flags.md) and, for the editor flag, [blocknote.md](blocknote.md).

**Storage CORS.** The admin screens read images with `getBlob`, which needs the bucket to allow the website's origin. Once per bucket, with the Google Cloud CLI:

```bash
cat > cors.json <<'EOF'
[{ "origin": ["https://<your-site>", "http://localhost:3000"], "method": ["GET"], "maxAgeSeconds": 3600 }]
EOF
gcloud storage buckets update gs://<VITE_FIREBASE_STORAGE_BUCKET> --cors-file=cors.json
```

Use your own site address in `origin`, and delete `cors.json` afterwards; it is not part of the repo.

## 9. Cost

- **Free Spark plan.** Firestore includes 50,000 reads, 20,000 writes and 20,000 deletes a day, and 1 GiB of storage. When a daily limit is reached, Firestore refuses requests until the next day. Check the current numbers on the Firebase pricing page.
- **File storage needs Blaze.** Payment screenshots and the payment QR image use Cloud Storage, which Firebase only offers on the pay-as-you-go Blaze plan. Blaze keeps the free daily amounts and charges for what is above them.
- **Move to Blaze before real colleges use it.** A daily limit reached on a deadline day would stop students from saving.
- **Set a budget alert first:** Google Cloud console → Billing → Budgets & alerts. An alert only sends an email; it does not stop the spending.
- **What uses the most reads:** open live screens, such as the files and activity of a workspace. The deadline job reads only the groups that are due, at least one read a minute (about 1,440 a day).
- **Not part of Firebase's free plan:** the API, the live-editing server and LanguageTool need somewhere to run. Firebase Hosting only serves the website.

## 10. Local emulators

For tests and screenshots without a real project:

```bash
npm run test:rules      # Firestore and Storage rules
npm run test:billing    # billing and college admin store
npm run test:stores     # classes, modules, colleges and licences
npm run test:visual     # screenshots (SHOT_DIR=..., SHOT_ADMIN=true for the admin screens)
```

To run the website against the emulators yourself, set `VITE_USE_EMULATORS=true` in `.env` and start them with `firebase emulators:start --only auth,firestore,storage --project demo-peerlytics`. Emulator data is test data only and never goes to a real project.
