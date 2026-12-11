// Forgot password: ask for the email address and send Firebase's reset link.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import AuthThemeToggle from './AuthThemeToggle';
import { requestPasswordReset } from '../firebase/authService';
import { loginContinueUrl, mapResetError, resetSentMessage } from '../utils/passwordReset';
import { authPageStyle, authCardStyle, authInputStyle, authBtnStyle, authSubtitleStyle, authLabelStyle, authLinkStyle, authTitleStyle } from './authStyles';
import { useThemePreference } from '../hooks/useThemePreference';

export default function ForgotPassword() {
  const { darkMode, toggleTheme } = useThemePreference();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await requestPasswordReset(email, loginContinueUrl(window.location.origin, import.meta.env.BASE_URL));
      setSentTo(email.trim());
    } catch (err) {
      setError(mapResetError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={authPageStyle(darkMode)}>
      <AuthThemeToggle darkMode={darkMode} onToggle={toggleTheme} />
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
          <Logo variant="banner" darkMode={darkMode} width={280} height={72} />
        </div>
        <h1 style={{ ...authTitleStyle(darkMode), textAlign: 'center' }}>Reset your password</h1>
        <p style={{ ...authSubtitleStyle(darkMode), textAlign: 'center' }}>
          Enter the email you sign in with. We'll send you a link to choose a new password.
        </p>

        {sentTo ? (
          <>
            <AuthAlert type="success" message={resetSentMessage(sentTo)} />
            <button type="button" onClick={() => setSentTo('')} style={{ ...authBtnStyle, marginTop: 20 }}>
              Send another link
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <label htmlFor="reset-email" style={authLabelStyle(darkMode)}>Email</label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@email.com"
              required
              autoFocus
              disabled={loading}
              style={authInputStyle(darkMode)}
            />
            <AuthAlert type="error" message={error} />
            <button type="submit" disabled={loading} style={{ ...authBtnStyle, marginTop: 20, opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}

        <p style={{ textAlign: 'center', color: authSubtitleStyle(darkMode).color, fontSize: 13, marginTop: 20 }}>
          Remembered it?{' '}
          <Link to="/login" style={authLinkStyle}>Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
