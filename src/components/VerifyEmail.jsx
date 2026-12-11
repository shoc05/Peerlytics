// Shown to a signed-in email/password user whose address is not verified yet
// (needsEmailVerification in utils/signupLogic.js). Google accounts and admins never see it.
import React, { useEffect, useState } from 'react';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import AuthThemeToggle from './AuthThemeToggle';
import { confirmEmailVerified, logOut, resendVerificationEmail, VERIFY_SENT_KEY } from '../firebase/authService';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../utils/authErrors';
import { resendWaitSeconds } from '../utils/signupLogic';
import { useThemePreference } from '../hooks/useThemePreference';
import {
  authPageStyle,
  authCardStyle,
  authBtnStyle,
  authSecondaryBtnStyle,
  authSubtitleStyle,
  authTitleStyle,
  authLinkStyle,
} from './authStyles';

function readSentAt() {
  try { return Number(sessionStorage.getItem(VERIFY_SENT_KEY)) || null; } catch { return null; }
}

export default function VerifyEmail() {
  const { user, applyProfile } = useAuth();
  const { darkMode, toggleTheme } = useThemePreference();
  // Right after sign-up an email has just gone out, so "Resend" waits for the cooldown.
  const [sentAt, setSentAt] = useState(readSentAt);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState('');

  const wait = resendWaitSeconds(sentAt, now);
  // Sign-up opens this screen just before its email is recorded as sent, so keep reading the time.
  useEffect(() => {
    const t = setInterval(() => {
      setSentAt(readSentAt());
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const resend = async () => {
    setBusy('resend'); setError(''); setInfo('');
    try {
      await resendVerificationEmail();
      const at = Date.now();
      setSentAt(at); setNow(at);
      setInfo(`We sent a new link to ${user?.email}.`);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy('');
    }
  };

  const check = async () => {
    setBusy('check'); setError(''); setInfo('');
    try {
      const next = await confirmEmailVerified();
      if (next.emailVerified) {
        applyProfile(next);
      } else {
        setError('Your email is not verified yet. Click the link in the email, then press this button again.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy('');
    }
  };

  return (
    <div style={authPageStyle(darkMode)}>
      <AuthThemeToggle darkMode={darkMode} onToggle={toggleTheme} />
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
          <Logo variant="banner" darkMode={darkMode} width={240} height={62} />
        </div>
        <h1 style={{ ...authTitleStyle(darkMode), fontSize: 22, textAlign: 'center' }}>Check your email</h1>
        <p style={{ ...authSubtitleStyle(darkMode), textAlign: 'center', lineHeight: 1.55 }}>
          We sent a link to <strong>{user?.email}</strong>. Click it to verify your address, then come back here.
          If you can't find it, look in your spam folder.
        </p>

        <AuthAlert type="error" message={error} />
        <AuthAlert type="success" message={info} />

        <button type="button" onClick={check} disabled={!!busy} style={{ ...authBtnStyle, marginTop: 20, opacity: busy ? 0.7 : 1 }}>
          {busy === 'check' ? 'Checking…' : "I've verified my email"}
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={!!busy || wait > 0}
          style={{ ...authSecondaryBtnStyle(darkMode), marginTop: 10, opacity: busy || wait > 0 ? 0.6 : 1 }}
        >
          {busy === 'resend' ? 'Sending…' : wait > 0 ? `Resend email (${wait}s)` : 'Resend email'}
        </button>

        <p style={{ textAlign: 'center', fontSize: 13, marginTop: 20, color: authSubtitleStyle(darkMode).color }}>
          Wrong address?{' '}
          <a href="/login" onClick={(e) => { e.preventDefault(); logOut(); }} style={authLinkStyle}>Sign out</a>
          {' '}and sign up again.
        </p>
      </div>
    </div>
  );
}
