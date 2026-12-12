// The groups of one assignment with their free places. A student takes one; only the lecturer
// can move them after that. Individual work has no groups: the student starts their own workspace.
import React, { useState } from 'react';
import { errorText } from './viewState';

export default function GroupPicker({ assignment, groups, t, ui, onJoin }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const join = async (g) => {
    setBusy(g.id ?? 'own');
    setError(null);
    try {
      await onJoin(g.id);
    } catch (err) {
      setError(errorText(t, err));
      setBusy(null);
    }
  };

  if (!assignment.joinOpen) return <p className={`m-0 text-sm ${ui.sub}`}>{t('joiningClosed')}</p>;
  if (assignment.individual) {
    return (
      <div className="grid gap-3">
        <p className={`m-0 text-sm ${ui.sub}`}>{t('startOwnWorkHelp')}</p>
        {error && <p role="alert" className={`m-0 text-sm font-medium ${ui.error}`}>{error}</p>}
        <div>
          <button type="button" className={ui.primaryBtn} disabled={busy !== null} onClick={() => join({ id: undefined })}>
            {busy !== null ? t('starting') : t('startOwnWork')}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <p className={`m-0 text-sm ${ui.sub}`}>{t('pickGroup')}</p>
      {error && <p role="alert" className={`m-0 text-sm font-medium ${ui.error}`}>{error}</p>}
      <ul className="m-0 p-0 list-none grid gap-2 sm:grid-cols-2">
        {groups.map((g) => {
          const full = g.members.length >= assignment.groupSize;
          const label = t('places', { count: g.members.length, size: assignment.groupSize });
          return (
            <li key={g.id} className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-3 ${ui.divider}`}>
              <span className="min-w-0">
                <span className="block text-sm font-bold truncate">{g.name} <span className={`font-normal ${ui.sub}`}>({label})</span></span>
                <span className={`block text-xs truncate ${ui.sub}`}>{g.members.map((m) => m.name).join(', ') || t('nobodyYet')}</span>
              </span>
              <button
                type="button"
                className={ui.ghostBtn}
                disabled={full || g.status !== 'open' || busy !== null}
                aria-label={t('joinGroupNamed', { name: g.name })}
                onClick={() => join(g)}
              >
                {full ? t('full') : busy === g.id ? t('joining') : t('joinButton')}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
