# GitHub settings for Peerlytics

For a new copy of the repository, or to check the settings. `scripts/setup-github.sh` applies sections 1 and 2. It needs `gh` (signed in as the repository's admin) and `jq`, and is safe to run again.

```powershell
& "C:\Program Files\Git\bin\bash.exe" scripts/setup-github.sh
```

## 1. Branch protection for `develop` and `main`

Settings → **Branches → Add branch protection rule**, once for each branch.

| Setting | develop | main |
|---|---|---|
| Require a pull request before merging | On | On |
| Required approvals | 1 | 1 |
| Dismiss stale approvals when new commits are pushed | On | On |
| Require review from Code Owners | Off | On (`.github/CODEOWNERS`) |
| Require status checks to pass, and branches to be up to date | On | On |
| Do not allow bypassing the above settings | Off, so the admin can merge in an emergency | Off |
| Allow force pushes, allow deletions | Off | Off |

**Required checks.** These are job names, not file names. A check only appears in the search box after it has run once on a pull request.

| Check name | Workflow file |
|---|---|
| `Website (lint, test, build)` | `.github/workflows/ci.yml` |
| `backend (lint, test)` | `.github/workflows/ci.yml` |
| `Firestore rules tests` | `.github/workflows/ci.yml` |
| `Jira key in PR title` | `.github/workflows/jira-check.yml` |

If a job is renamed, update `CHECKS` in `scripts/setup-github.sh` and run it again. Otherwise every pull request waits for a check that never runs.

GitHub Free only enforces these settings on **public** repositories.

## 2. Release tags

Settings → **Rules → Rulesets → New tag ruleset**: name `release-tags`, active, tags `v*`, restrict creations, updates and deletions, with Repository admin on the bypass list.

## 3. Secrets

CI uses none. The deploy from `main` (`deploy.yml`) needs the secrets `FIREBASE_SERVICE_ACCOUNT` and `RENDER_DEPLOY_HOOK` and the `VITE_*` variables, listed in `docs/firebase-setup.md` section 7. Other keys belong in your own `.env` and in Render's settings.

## 4. Moving the repository to another account

**Transfer it** (keeps pull requests, issues, tags and the old links):

1. The present owner opens Settings → General → Danger Zone → **Transfer ownership** and enters the new account's username.
2. The new owner accepts from the email GitHub sends.
3. Add the team again under Settings → Collaborators if someone is missing.

Afterwards:

- Everyone runs `git remote set-url origin https://github.com/<new-owner>/Peerlytics.git`.
- Change the username in `.github/CODEOWNERS` and the CI badge in `README.md`.
- Check sections 1 and 2.
