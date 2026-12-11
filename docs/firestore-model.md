# Firestore data model

Firestore is the only database of Peerlytics. PostgreSQL was removed on purpose, so there is no database server to run. Until that work is finished, the old schema is still in `docs/db-schema.md`.

**Status** below means:

- **Used:** the app reads or writes it now.
- **Moving:** the rules and shape are agreed here, and the backend code moves to it in the Firebase-only change.
- **Planned:** documented only. No code or screen uses it.

## Conventions

- Times are Firestore timestamps. Some older fields hold ISO text and are kept as they are.
- There are no joins. A document carries the names its screens show (`collegeName`, `courseCode`, `className`). The backend updates the copies when the original changes.
- Class, course and assignment ids are UUIDs, because the API checks for them.
- "Only one" rules use a small extra document whose id is the thing being taken, for example `joinCodes/{code}`. It is created in the same transaction, so two people can't both get it.
- Totals use `count()` and `sum()` queries or a counter updated in a transaction. Nothing reads a whole collection to add it up.
- What a student types while writing is never stored as tracking data (`docs/privacy-notice.md`).

## Workspaces

| Collection | Status | Holds | Who writes |
|---|---|---|---|
| `groups/{id}` | Used | name, `memberIds`, `lecturerIds`, `submittedToLecturers`, deadline fields; for a module group also `assignmentId`, `assignmentTitle`, `courseId`, `courseCode`, `className` | members; the backend for module and lock fields |
| `groups/{id}/files`, `folders`, `versions`, `pasteEvents`, `activity`, `notifications`, `presence`, `feedback` | Used | workspace content and tracking | members, see `firestore.rules` |
| `groups/{id}/grades/{uid}` | Used | the current grade per student | lecturer, after submission |
| `groups/{id}/overrides` | Used | who changed a grade, when and why. **Write-once** | lecturer, after submission |
| `documents/{fileId}` | Used | document text | student members |
| `collabDocs/{name}` | Used | live-editing state | collab server |
| `submissions`, `reports`, `analytics/{groupId}/members` | Used | submitted work, its report (create-once) and activity totals | students; the deadline job |

### Deadline fields on `groups/{id}`

| Field | Meaning |
|---|---|
| `deadline` | The original deadline as text. Kept for the screens |
| `extendedDeadline`, `extension` | A lecturer's extension, backend only |
| `deadlineAt` | **The deadline that counts**, as a timestamp: the extension if there is one, otherwise the deadline |
| `locked` | `false` until the deadline job has submitted the work, then `true` |

- `firestore.rules` stops student writes when `deadlineAt` passes, whether or not the job has run.
- The deadline job asks for `locked == false` and `deadlineAt <= now`. There is no lower limit on the time, so deadlines missed while the server slept are found on the next run. Reminders use the same query for the next few hours.
- For a module group only the backend writes `deadline` and `deadlineAt`. For a standalone workspace the browser writes them together, and members can't move them once the deadline has passed or been extended.
- Groups made before `deadlineAt` existed are filled in once by the backend. Until then only `locked` protects them.

## Classes and modules

No client reads these directly. Everything goes through `/api`.

| Collection | Status | Holds |
|---|---|---|
| `classes/{id}` | Moving | `name`, `collegeId`, `ownerId`, `joinCode`, `lecturerCode`, `joinEnabled`, `lecturerIds`, `lecturerNames`, `studentCount`, `createdAt` |
| `classes/{id}/members/{uid}` | Moving | `name`, `email`, `role`, `joinedAt` |
| `courses/{id}` | Moving | a module: `classId`, `className`, `code`, `title`, `description`, `ownerId`, `lecturerIds`, `lecturerName`, `createdAt` |
| `courses/{id}/announcements/{id}` | Moving | `body`, `authorId`, `authorName`, `createdAt` |
| `assignments/{id}` | Moving | `courseId`, `courseCode`, `classId`, `title`, `brief`, `deadline`, `rubric`, `createdBy` |

| "Taken" record | Status | Makes sure that |
|---|---|---|
| `classNames/{scope and name}` | Moving | a college has one 1IT (without a college, a lecturer has one) |
| `joinCodes/{code}` | Moving | a code opens one class, for students or for lecturers |
| `studentClasses/{uid}` | Moving | a student is in one class |
| `assignments/{id}/members/{uid}` | Moving | a student is in one group per assignment |
| `assignments/{id}/groupNames/{name}` | Moving | group names differ within an assignment |

## Colleges and billing

| Collection | Status | Holds | Read by |
|---|---|---|---|
| `colleges/{id}` | Used; `slug` and `currentLicence` moving | `name`, `emailDomain`, `adminUids` | super admin, that college's admin |
| `colleges/{id}/licences/{id}` | Moving | `plan`, `seats`, `monthlyAiBudgetUsd`, `startsOn`, `endsOn`. Setting a licence adds one | super admin, that college's admin |
| `collegeSlugs/{slug}` | Moving | which college has the slug | backend |
| `collegeDomains/{domain}` | Used | which college an email domain belongs to | anyone, one at a time |
| `colleges/{id}/seats/{uid}`, `invites/{email}` | Used | lecturer seats (given in a transaction) and invites | super admin, that college's admin |
| `plans`, `subscriptions/{collegeId}`, `payments`, `paymentSettings` | Used | plans and manual payments | see `firestore.rules` |
| `usage/{collegeId}/months/{yyyy-mm}` | Used | analysis counters for one month | super admin, that college's admin |
| `auditLog/{id}` | Used | `at`, `actorUid`, `actorName`, `action`, `target`, `reason`, `details`. **Write-once**, backend only | super admin |

## From the old PostgreSQL tables

| Table | Firestore | Status |
|---|---|---|
| `users` | `users/{uid}` | Used |
| `colleges`, `college_domains`, `licences` | `colleges`, `collegeDomains`, `colleges/{id}/licences` | Used; licences moving |
| `classes`, `class_members` | `classes`, `classes/{id}/members` | Moving |
| `courses`, `announcements`, `assignments` | the same names; announcements under their course | Moving |
| `enrolments` | no separate collection: students through `classes/{id}/members`, lecturers through `courses.lecturerIds` | Moving |
| `workspaces`, `workspace_members` | `groups/{id}` and the "taken" records above | Used |
| `group_extensions` | `extension` on the group, with each change in `auditLog` | Used |
| `submissions`, `grades`, `overrides` | `submissions`, `groups/{id}/grades`, `groups/{id}/overrides` | Used |
| `analysis_results` | `reports` today; `analysisResults/{id}` for results recorded by the backend. **Write-once**, backend only | Planned |
| `tasks` | `groups/{id}/tasks/{id}` | Planned |
| `peer_evaluations` | `groups/{id}/peerEvaluations/{raterUid_rateeUid}` | Planned |
| `usage`, `audit_log` | `usage/{collegeId}/months`, `auditLog` | Used |

Planned collections without a rule are closed to every client, which is Firestore's default.

## Composite indexes

In `firestore.indexes.json`:

| Collection | Fields | For |
|---|---|---|
| `groups` | `locked`, `deadlineAt` | the deadline job and reminders |
| `assignments` | `courseId`, `deadline` | a module's assignments and the next one due |
| `payments` | `status`, `reviewedAt`, `amount` | revenue per month |
| `payments` | `status`, `amount` | the total waiting for checking |
| `submissions`, `reports` | unchanged | existing screens |
