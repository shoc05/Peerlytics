// /api/auth/me, /api/auth/role and /api/admin/users/:uid/role (docs/auth-contract.md section 5).
import { randomUUID } from 'node:crypto';
import express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { sendError, zodDetails } from './errors.js';
import { createRequireAuth, requireRole } from './middleware.js';
import { adminSetRoleBody, applyRole, claimsToRole, pickRoleBody, uidParam } from './roles.js';
import { getAdmin } from './firebaseAdmin.js';
import { linkLecturerToCollege } from './collegeLink.js';

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/** `getClients()` returns { auth, db } from firebase-admin, or null when not configured. */
export function createAuthRouter({ getClients = getAdmin } = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth(() => getClients()?.auth ?? null);

  router.get('/auth/me', requireAuth, (req, res) => {
    const { uid, email, role, collegeId } = req.user;
    res.json({ uid, email, role, collegeId });
  });

  // Pick student or lecturer, once. The users/{uid} doc is read and written in a transaction
  // so two requests sent at the same time can't both succeed.
  router.post(
    '/auth/role',
    requireAuth,
    wrap(async (req, res) => {
      const parsed = pickRoleBody.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'INVALID_BODY', zodDetails(parsed.error));
      const { role } = parsed.data;
      const { uid } = req.user;
      const { auth, db } = getClients();

      // The caller's token may predate a role set elsewhere, so check the live record too.
      const record = await auth.getUser(uid);
      const claimed = claimsToRole(record.customClaims).role;
      if (req.user.role || claimed) return sendError(res, 409, 'ROLE_ALREADY_SET');

      const ref = db.collection('users').doc(uid);
      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const mirrored = snap.exists ? snap.get('role') : undefined;
        // A mirror equal to the requested role with no claim means an earlier attempt stopped
        // half-way; let it finish. Any other existing role (including legacy ones) is final.
        if (mirrored && mirrored !== role) return 'taken';
        tx.set(ref, { role }, { merge: true });
        return 'ok';
      });
      if (outcome === 'taken') return sendError(res, 409, 'ROLE_ALREADY_SET');

      await applyRole({ auth, db, uid, role });
      // A lecturer with a verified college address joins that college straight away.
      let collegeId = null;
      if (role === 'lecturer' && req.user.emailVerified) {
        try {
          ({ collegeId } = await linkLecturerToCollege({ auth, db, uid, email: req.user.email }));
        } catch (err) {
          console.warn('[auth] college link failed:', err.message);
        }
      }
      return res.json({ role, collegeId });
    })
  );

  // After verifying their email, a lecturer joins the college of their email domain (if any).
  router.post(
    '/auth/college',
    requireAuth,
    requireRole('lecturer'),
    wrap(async (req, res) => {
      if (!req.user.emailVerified) return sendError(res, 403, 'EMAIL_NOT_VERIFIED');
      const { auth, db } = getClients();
      const linked = await linkLecturerToCollege({ auth, db, uid: req.user.uid, email: req.user.email });
      return res.json({ collegeId: linked.collegeId, collegeName: linked.collegeName ?? null });
    })
  );

  router.post(
    '/admin/users/:uid/role',
    requireAuth,
    requireRole('superAdmin'),
    wrap(async (req, res) => {
      const target = uidParam.safeParse(req.params.uid);
      const parsed = adminSetRoleBody.safeParse(req.body);
      if (!target.success) return sendError(res, 400, 'INVALID_BODY', zodDetails(target.error));
      if (!parsed.success) return sendError(res, 400, 'INVALID_BODY', zodDetails(parsed.error));
      const uid = target.data;
      const { role, reason = '' } = parsed.data;
      const collegeId = parsed.data.collegeId ?? null;

      if (uid === req.user.uid) return sendError(res, 403, 'CANNOT_CHANGE_OWN_ROLE');
      // superAdmins are made and unmade with backend/src/auth/set-role.js, never from the app.
      if (role === 'superAdmin') return sendError(res, 403, 'SUPERADMIN_LOCKED');

      const { auth, db } = getClients();
      let record;
      try {
        record = await auth.getUser(uid);
      } catch (err) {
        if (err?.code === 'auth/user-not-found') return sendError(res, 404, 'USER_NOT_FOUND');
        throw err;
      }

      const previous = claimsToRole(record.customClaims).role;
      if (previous === 'superAdmin') return sendError(res, 403, 'SUPERADMIN_LOCKED');
      await applyRole({ auth, db, uid, role, collegeId, revoke: true });
      // Write-once audit entry (firestore.rules: clients can read it as superAdmin, never write).
      const actor = await db.collection('users').doc(req.user.uid).get();
      await db
        .collection('auditLog')
        .doc(randomUUID())
        .set({
          at: FieldValue.serverTimestamp(),
          actorUid: req.user.uid,
          actorName: (actor.exists && actor.get('name')) || req.user.email || req.user.uid,
          action: 'Role changed',
          target: record.email || uid,
          reason,
          details: { uid, from: previous ?? null, to: role, collegeId },
        });
      return res.json({ uid, role, collegeId });
    })
  );

  return router;
}
