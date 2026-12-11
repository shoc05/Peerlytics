// Test accounts and data for the screenshot check (e2e/visual), written to the Firebase
// emulators only. Run by `npm run test:visual` inside `firebase emulators:exec`; it refuses to
// run without the emulator variables, so it can never touch a real project.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('fixtures.mjs only runs against the emulators (firebase emulators:exec).');
  process.exit(1);
}

export const PASSWORD = 'visual-check-only';
export const ACCOUNTS = {
  student: { uid: 'vis-student', email: 'student@visual.test', name: 'Student One', role: 'student' },
  student2: { uid: 'vis-student2', email: 'student2@visual.test', name: 'Student Two', role: 'student' },
  lecturer: { uid: 'vis-lecturer', email: 'lecturer@college.test', name: 'Lecturer One', role: 'lecturer', collegeId: 'vis-paid' },
  collegeAdmin: { uid: 'vis-cadmin', email: 'cadmin@college.test', name: 'College Admin', role: 'collegeAdmin', collegeId: 'vis-college' },
  superAdmin: { uid: 'vis-sadmin', email: 'sadmin@visual.test', name: 'Super Admin', role: 'superAdmin' },
};

const AT = Timestamp.fromDate(new Date('2026-12-01T09:00:00Z'));
const GROUP = 'vis-group';
const FILE = 'vis-file';

initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-peerlytics' });
const auth = getAuth();
const db = getFirestore();

for (const a of Object.values(ACCOUNTS)) {
  await auth.createUser({ uid: a.uid, email: a.email, password: PASSWORD, displayName: a.name, emailVerified: true }).catch((err) => {
    if (err.code !== 'auth/uid-already-exists') throw err;
  });
  await auth.setCustomUserClaims(a.uid, { role: a.role, collegeId: a.collegeId ?? null });
  await db.collection('users').doc(a.uid).set({
    uid: a.uid,
    email: a.email,
    name: a.name,
    role: a.role,
    ...(a.collegeId ? { collegeId: a.collegeId } : {}),
    ...(a.role === 'student' ? { groupId: GROUP } : {}),
    createdAt: AT,
  });
}

await db.collection('groups').doc(GROUP).set({
  id: GROUP,
  name: 'Visual check workspace',
  createdDate: '2026-12-01T09:00:00.000Z',
  deadline: '2027-01-15T17:00',
  memberIds: [ACCOUNTS.student.uid, ACCOUNTS.student2.uid],
  lecturerIds: [ACCOUNTS.lecturer.uid],
  submittedToLecturers: [ACCOUNTS.lecturer.uid],
  createdAt: AT,
});
for (const a of [ACCOUNTS.student, ACCOUNTS.student2]) {
  await db.doc(`analytics/${GROUP}/members/${a.uid}`).set({
    uid: a.uid,
    name: a.name,
    role: 'student',
    edits: 12,
    timeSpent: 1800,
    taskCompletion: 0,
    difficulty: 1,
    contributions: [0, 0, 0, 0, 0, 0],
    heatmap: [0, 0, 0, 0, 0, 0, 0],
  });
}
await db.doc(`groups/${GROUP}/folders/vis-folder`).set({ id: 'vis-folder', name: 'Report', order: 0, createdAt: AT });
await db.doc(`groups/${GROUP}/files/${FILE}`).set({
  id: FILE,
  name: 'Project report',
  type: 'document',
  folderId: 'vis-folder',
  createdBy: ACCOUNTS.student.name,
  lastEditedBy: ACCOUNTS.student.name,
  createdAt: AT,
  updatedAt: AT,
});
const html = '<h2>Introduction</h2><p>This report describes how our group planned and built the project.</p>';
await db.doc(`documents/${FILE}`).set({ fileId: FILE, userId: ACCOUNTS.student.uid, groupId: GROUP, html, text: html.replace(/<[^>]+>/g, ' '), updatedAt: AT });
await db.doc('submissions/vis-submission').set({
  id: 'vis-submission',
  workspaceId: GROUP,
  submittedBy: ACCOUNTS.student.uid,
  submittedByName: ACCOUNTS.student.name,
  lecturerId: ACCOUNTS.lecturer.uid,
  lecturerEmail: ACCOUNTS.lecturer.email,
  type: 'file',
  fileId: FILE,
  fileName: 'Project report',
  status: 'submitted',
  submittedAt: '2026-12-02T09:00:00.000Z',
  createdAt: AT,
  documentContent: html,
});

// The college the college admin belongs to. Nothing else for the admin screens: plans,
// payments and subscriptions stay empty so the screenshots show the empty states.
await db.doc('colleges/vis-college').set({
  name: 'Visual Check College',
  emailDomain: 'college.test',
  adminUids: [ACCOUNTS.collegeAdmin.uid],
  createdAt: AT,
});

// The lecturer's own institution has a running plan and gives them a seat, so they can set work.
await db.doc('colleges/vis-paid').set({ name: 'Paid Visual School', type: 'school', emailDomain: '', adminUids: [], createdAt: AT });
await db.doc('subscriptions/vis-paid').set({
  collegeId: 'vis-paid', collegeName: 'Paid Visual School', planName: 'Visual plan', status: 'active', seats: 5, students: 50, aiPerMonth: 100,
  startsAt: AT, endsAt: Timestamp.fromMillis(Date.now() + 400 * 86_400_000),
});
await db.doc(`colleges/vis-paid/seats/${ACCOUNTS.lecturer.uid}`).set({ uid: ACCOUNTS.lecturer.uid, assignedAt: AT });

console.log('Visual check fixtures written to the emulators.');
