// Super admin: every approval, rejection, grant, revoke, role change and settings change, with
// who, when and why. The log is write-once: firestore.rules allow no client writes, and the
// backend only ever adds entries.
import React, { useState } from 'react';
import { subscribeAuditLog } from '../../firebase/firestoreService';
import { toMillis } from '../../utils/billing.js';
import { Card, Empty, ErrorNote, Loading, Page, formatDateTime, useLive } from '../ui';

export default function AuditLog() {
  const log = useLive((cb) => subscribeAuditLog(cb), []);
  const [search, setSearch] = useState('');
  if (log.loading) return <Loading />;
  const q = search.trim().toLowerCase();
  const rows = (log.data || []).filter(
    (e) => !q || [e.action, e.actorName, e.target, e.reason].some((v) => String(v || '').toLowerCase().includes(q))
  );

  return (
    <Page title="Audit log" intro="Who did what, when and why. Entries can't be edited or deleted. Newest first; the last 500 are shown.">
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={log.error} />
        <Card>
          <div style={{ maxWidth: 340, marginBottom: 8 }}>
            <label className="sr-only" htmlFor="audit-search">Search the audit log</label>
            <input id="audit-search" className="in" placeholder="Search action, person or reason" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {rows.length === 0 ? (
            <Empty title={q ? 'No matching entries' : 'Nothing logged yet'}>
              {q ? null : 'Approvals, rejections, grants, revokes, role changes and settings changes appear here.'}
            </Empty>
          ) : (
            <ul className="audit">
              {rows.map((e) => (
                <li key={e.id}>
                  <span className="w num">{formatDateTime(toMillis(e.at))}</span>
                  <div>
                    <strong>{e.action}</strong>
                    {e.target ? ` · ${e.target}` : ''}
                    <div className="w">by {e.actorName || e.actorUid || 'system'}</div>
                    {e.reason && <div className="why">“{e.reason}”</div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
