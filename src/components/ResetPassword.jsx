// Reset password: the page the reset email links to (?mode=resetPassword&oobCode=...).
// Checks the link, then sets the new password and sends the user to sign in.
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import AuthThemeToggle from './AuthThemeToggle';
import { checkPasswordResetCode, completePasswordReset } from '../firebase/authService';
import { MIN_PASSWORD_LENGTH, mapResetError, newPasswordError, readActionLink } from '../utils/passwordReset';
import { authPageStyle, authCardStyle, authInputStyle, authBtnStyle, authSubtitleStyle, authLabelStyle, authLinkStyle, authTitleStyle } from './authStyles';
import { useThemePreference } from '../hooks/useThemePreference';

export default function ResetPassword() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const { darkMode, toggleTheme } = useThemePreference();
  const [{ mode, oobCode }] = useState(() => readActionLink(search));
  const [status, setStatus] = useState('checking'); // checking | ready | invalid | done
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== 'resetPassword' || !oobCode) {
      setStatus('invalid');
      setError('This page needs the link from the reset email.');
      return;
    }
    checkPasswordResetCode(oobCode)
      .then((address) => {
        setEmail(address);
        setStatus('ready');
      })
      .catch((err) => {
        setStatus('invalid');
        setError(mapResetError(err));
      });
  }, [mode, oobCode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = newPasswordError(password, confirm);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await completePasswordReset(oobCode, password);
      setStatus('done');
      setTimeout(() => navigate('/login?reset=done', { replace: true }), 2500);
    } catch (err) {
      setError(mapResetError(err));
      if (['auth/expired-action-code', 'auth/invalid-action-code'].includes(err?.code)) setStatus('invalid');
    } finally {
      setSaving(false);
    }
  };

  const input = (id, label, value, onChange, auto) => (
    <>
      <label htmlFor={id} style={{ ...authLabelStyle(darkMode), marginTop: 16 }}>{label}</label>
      <input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete={auto}
        value={value}
        onChange={(e) => { onChange(e.target.value); setError(''); }}
        minLength={MIN_PASSWORD_LENGTH}
        required
        disabled={saving}
        style={authInputStyle(darkMode)}
      />
    </>
  );

  return (
    <div style={authPageStyle(darkMode)}>
      <AuthThemeToggle darkMode={darkMode} onToggle={toggleTheme} />
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
          <Logo variant="banner" darkMode={darkMode} width={280} height={72} />
        </div>
        <h1 style={{ ...authTitleStyle(darkMode), textAlign: 'center' }}>Choose a new password</h1>

        {status === 'checking' && <AuthAlert type="info" message="Checking your reset link…" />}

        {status === 'invalid' && (
          <>
            <AuthAlert type="error" message={error} />
            <Link to="/forgot-password" style={{ ...authBtnStyle, display: 'block', textAlign: 'center', marginTop: 20, textDecoration: 'none', boxSizing: 'border-box' }}>
              Get a new link
            </Link>
          </>
        )}

        {status === 'done' && <AuthAlert type="success" message="Your password has been changed. Taking you to sign in…" />}

        {status === 'ready' && (
          <form onSubmit={handleSubmit} noValidate>
            <p style={{ ...authSubtitleStyle(darkMode), textAlign: 'center' }}>For {email}</p>
            {input('new-password', 'New password', password, setPassword, 'new-password')}
            {input('confirm-password', 'Type it again', confirm, setConfirm, 'new-password')}
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, fontSize: 13, color: authSubtitleStyle(darkMode).color }}>
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              Show passwords
            </label>
            <p style={{ fontSize: 12, color: authSubtitleStyle(darkMode).color, margin: '8px 0 0' }}>
              At least {MIN_PASSWORD_LENGTH} characters. You'll be signed out on your other devices.
            </p>
            <AuthAlert type="error" message={error} />
            <button type="submit" disabled={saving} style={{ ...authBtnStyle, marginTop: 20, opacity: saving ? 0.7 : 1 }}>
              {saving ? 'Saving…' : 'Save new password'}
            </button>
          </form>
        )}

        <p style={{ textAlign: 'center', color: authSubtitleStyle(darkMode).color, fontSize: 13, marginTop: 20 }}>
          <Link to="/login" style={authLinkStyle}>Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
