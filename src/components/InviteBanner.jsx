import React, { useEffect, useState } from 'react';
import { getMe } from '../api';
import { acceptLecturerInvite } from '../firebase/authService';
import { useAuth } from '../context/AuthContext';

// Someone who already had an account when a college admin invited them says yes here. It is a
// question, not automatic, because a lecturer can no longer write in student workspaces.
export default function InviteBanner({ darkMode }) {
  const { user, applyProfile } = useAuth();
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getMe()
      .then((me) => { if (live) setInvite(me.invite || null); })
      .catch(() => {}); // the server is down: ask again next time
    return () => { live = false; };
  }, [user?.uid]);

  if (!invite) return null;

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      applyProfile(await acceptLecturerInvite());
      setInvite(null);
    } catch (err) {
      setError(err.message || 'Could not accept the invitation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="region" aria-label="Lecturer invitation" style={{
      display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 20px', fontSize: 14,
      background: darkMode ? '#0d2a20' : '#e8f5ef', color: darkMode ? '#b8ecd6' : '#0b4f3e',
      borderBottom: `1px solid ${darkMode ? '#1d5a45' : '#b9dfcf'}`,
    }}>
      <span style={{ flex: 1, minWidth: 220 }}>
        <strong>{invite.collegeName}</strong> invited you as a lecturer. As a lecturer you set and review work, and you can no longer edit in student workspaces.
        {error && <span role="alert" style={{ display: 'block', marginTop: 4, color: darkMode ? '#ff9c9c' : '#b3261e' }}>{error}</span>}
      </span>
      <button type="button" onClick={accept} disabled={busy} style={{
        background: '#0F6E56', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: busy ? 'wait' : 'pointer',
      }}>
        {busy ? 'Accepting…' : 'Accept'}
      </button>
      <button type="button" onClick={() => setInvite(null)} disabled={busy} style={{
        background: 'none', border: 'none', color: 'inherit', fontSize: 13, textDecoration: 'underline', cursor: 'pointer',
      }}>
        Not now
      </button>
    </div>
  );
}
