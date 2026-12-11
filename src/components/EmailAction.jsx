// The page Firebase's email links open when the console's action URL is set to /reset-password.
// Firebase uses one action URL for all its emails, so this sends each mode to its own screen.
import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import AuthThemeToggle from './AuthThemeToggle';
import ResetPassword from './ResetPassword';
import { applyVerificationCode } from '../firebase/authService';
import { useAuth } from '../context/AuthContext';
import { mapResetError, readActionLink } from '../utils/passwordReset';
import { useThemePreference } from '../hooks/useThemePreference';
import { authPageStyle, authCardStyle, authBtnStyle, authTitleStyle } from './authStyles';

function VerifyEmailLink({ oobCode }) {
  const { user, applyProfile } = useAuth();
  const { darkMode, toggleTheme } = useThemePreference();
  const [status, setStatus] = useState('checking'); // checking | done | invalid
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    applyVerificationCode(oobCode)
      .then((sessionUser) => {
        if (!live) return;
        if (sessionUser) applyProfile(sessionUser);
        setStatus('done');
      })
      .catch((err) => {
        if (!live) return;
        setStatus('invalid');
        setError(err?.code === 'auth/invalid-action-code'
          ? 'This link was already used or is not valid. If your email is verified, just sign in.'
          : mapResetError(err));
      });
    return () => { live = false; };
  }, [oobCode, applyProfile]);

  const next = user ? '/dashboard' : '/login';
  return (
    <div style={authPageStyle(darkMode)}>
      <AuthThemeToggle darkMode={darkMode} onToggle={toggleTheme} />
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
          <Logo variant="banner" darkMode={darkMode} width={240} height={62} />
        </div>
        <h1 style={{ ...authTitleStyle(darkMode), fontSize: 22, textAlign: 'center' }}>Verify your email</h1>
        {status === 'checking' && <AuthAlert type="info" message="Checking your link…" />}
        {status === 'done' && <AuthAlert type="success" message="Your email is verified." />}
        {status === 'invalid' && <AuthAlert type="error" message={error} />}
        {status !== 'checking' && (
          <Link to={next} style={{ ...authBtnStyle, display: 'block', textAlign: 'center', marginTop: 20, textDecoration: 'none', boxSizing: 'border-box' }}>
            {user ? 'Continue to Peerlytics' : 'Sign in'}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function EmailAction() {
  const { search } = useLocation();
  const { mode, oobCode } = readActionLink(search);
  if (mode === 'verifyEmail' && oobCode) return <VerifyEmailLink oobCode={oobCode} />;
  return <ResetPassword />;
}
