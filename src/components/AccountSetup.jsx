import React, { useCallback, useEffect, useState } from 'react';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import { logOut, setUpAccount } from '../firebase/authService';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../utils/authErrors';
import { useThemePreference } from '../hooks/useThemePreference';
import { authPageStyle, authCardStyle, authBtnStyle, authSubtitleStyle, authLinkStyle } from './authStyles';

// Shown for a moment to a new account. The server decides what it becomes (nobody picks a role):
// a lecturer if a college admin invited this address, otherwise a free account.
export default function AccountSetup() {
  const { applyProfile } = useAuth();
  const { darkMode } = useThemePreference();
  const [error, setError] = useState('');

  const start = useCallback(async () => {
    setError('');
    try {
      applyProfile(await setUpAccount());
    } catch (err) {
      setError(mapAuthError(err));
    }
  }, [applyProfile]);

  useEffect(() => { start(); }, [start]);

  return (
    <div style={authPageStyle(darkMode)}>
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Logo variant="banner" darkMode={darkMode} width={280} height={72} />
          <p role="status" style={{ ...authSubtitleStyle(darkMode), margin: 0 }}>
            {error ? 'Your account could not be set up yet.' : 'Setting up your account…'}
          </p>
        </div>
        {error && (
          <>
            <AuthAlert type="error" message={error} />
            <button type="button" onClick={start} style={{ ...authBtnStyle, marginTop: 20 }}>Try again</button>
            <p style={{ textAlign: 'center', fontSize: 13, marginTop: 20 }}>
              <a href="/login" onClick={(e) => { e.preventDefault(); logOut(); }} style={authLinkStyle}>Sign out</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
