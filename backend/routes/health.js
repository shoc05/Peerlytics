// GET /api/health: the only route without a token. The host's
// health check calls it. It answers 200 whenever the process is up and reads nothing from Firestore.
// `ok`, `name` and `version` are the fields the frontend's healthCheck() has always read.
// `commit` is the git commit the host built (Render sets RENDER_GIT_COMMIT), so the deploy
// workflow can wait until the new code is the one answering. It is left out when not known.
import { Router } from 'express';

export const VERSION = '1.0.0';

const commit = () => {
  const sha = process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || '';
  return /^[0-9a-f]{7,40}$/i.test(sha) ? sha.toLowerCase() : null;
};

export function createHealthRouter() {
  const router = Router();
  router.get('/health', (_req, res) => {
    const sha = commit();
    res.json({ ok: true, status: 'ok', name: 'Peerlytics API', version: VERSION, ...(sha ? { commit: sha } : {}) });
  });
  return router;
}
