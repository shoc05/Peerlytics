// At most `max` requests per signed-in user in each window, kept in memory. Per user and not per
// address, because a whole class shares one college network. Goes after requireAuth.
import { sendError } from './errors.js';

export function limitPerUser({ max, windowMs, now = Date.now }) {
  const tries = new Map();
  return (req, res, next) => {
    const at = now();
    for (const [uid, t] of tries) if (at - t.start >= windowMs) tries.delete(uid);
    const t = tries.get(req.user.uid) ?? { start: at, count: 0 };
    tries.set(req.user.uid, t);
    t.count += 1;
    if (t.count <= max) return next();
    res.set('Retry-After', String(Math.ceil((t.start + windowMs - at) / 1000)));
    return sendError(res, 429, 'TOO_MANY_TRIES');
  };
}
