// GET /api/health: the only route without a token. Docker HEALTHCHECK and the Kubernetes
// probes call it. It answers 200 whenever the process is up and reads nothing from Firestore.
// `ok`, `name` and `version` are the fields the frontend's healthCheck() has always read.
import { Router } from 'express';

export const VERSION = '1.0.0';

export function createHealthRouter() {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ ok: true, status: 'ok', name: 'Peerlytics API', version: VERSION });
  });
  return router;
}
