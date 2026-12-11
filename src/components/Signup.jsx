import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import AuthThemeToggle from './AuthThemeToggle';
import GoogleSignInButton from './GoogleSignInButton';
import { CollegeHint, FieldError, PasswordInput, PasswordStrength, PrivacyNote, RoleCards } from './AuthFields';
import { signUp } from '../firebase/authService';
import { readPendingJoinCode, savePendingJoinCode } from '../courses/joinCode';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../utils/authErrors';
import { MIN_PASSWORD_LENGTH, signupErrors } from '../utils/signupLogic';
import {
  authPageStyle,
  authCardStyle,
  authInputStyle,
  authBtnStyle,
  authSubtitleStyle,
  authLabelStyle,
  authLinkStyle,
} from './authStyles';
import { useThemePreference } from '../hooks/useThemePreference';
import './auth-signup.css';

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5 10 17 19 7" />
    </svg>
  );
}

// Three people's pages flowing into one shared document, drawn for this page.
function GroupWritingArt() {
  return (
    <svg className="pl-signup-art" viewBox="0 0 340 170" role="img" aria-label="Three students writing one shared document">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${12 + i * 10} ${18 + i * 46})`}>
          <rect width="78" height="36" rx="7" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.55)" />
          <circle cx="16" cy="18" r="8" fill="rgba(255,255,255,0.85)" />
          <rect x="30" y="12" width="36" height="4" rx="2" fill="rgba(255,255,255,0.75)" />
          <rect x="30" y="21" width="24" height="4" rx="2" fill="rgba(255,255,255,0.5)" />
        </g>
      ))}
      <path d="M100 36 C140 36 150 80 190 82 M110 82 H190 M120 128 C150 128 160 86 190 84" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2" strokeDasharray="4 5" />
      <rect x="196" y="22" width="128" height="128" rx="10" fill="#ffffff" />
      <rect x="212" y="40" width="70" height="7" rx="3" fill="#0F6E56" />
      {[60, 74, 88, 102, 116].map((y, i) => (
        <rect key={y} x="212" y={y} width={i % 2 ? 76 : 96} height="5" rx="2.5" fill={['#1D9E75', '#d98a1c', '#5b7fd6'][i % 3]} opacity="0.75" />
      ))}
      <rect x="212" y="130" width="40" height="8" rx="4" fill="#e8f5ef" />
    </svg>
  );
}

function WhatPeerlyticsDoes() {
  return (
    <aside className="pl-signup-aside" aria-label="What Peerlytics does">
      <h2>Write together. Get credit for your own part.</h2>
      <p>Peerlytics is a shared writing space for group assignments.</p>
      <GroupWritingArt />
      <ul>
        <li><Tick />Co-write one document with your group, live.</li>
        <li><Tick />Each member's time, edits and pastes count for that member only.</li>
        <li><Tick />Lecturers see the work after you submit, with a suggested grade they can change.</li>
        <li><Tick />AI detection is a signal, not proof.</li>
      </ul>
    </aside>
  );
}

export default function Signup() {
  const navigate = useNavigate();
  const { applyProfile } = useAuth();
  const { darkMode, toggleTheme } = useThemePreference();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState('student');
  const [classCode, setClassCode] = useState(() => readPendingJoinCode());
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problems = signupErrors({ name, email, password, confirm, role });
    setFieldErrors(problems);
    if (Object.keys(problems).length) {
      setError('');
      return;
    }
    setError('');
    setLoading(true);
    // Used on the Modules tab once the email is verified. Lecturers get their codes from each other.
    savePendingJoinCode(role === 'student' ? classCode : '');
    try {
      applyProfile(await signUp({ email, password, name, role }));
      // The dashboard route shows "check your email" until the address is verified.
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const labelGap = { ...authLabelStyle(darkMode), marginTop: 16 };

  return (
    <div style={authPageStyle(darkMode)}>
      <AuthThemeToggle darkMode={darkMode} onToggle={toggleTheme} />
      <div className={`pl-signup-shell${darkMode ? ' is-dark' : ''}`}>
        <div className="pl-signup-form" style={authCardStyle(darkMode)}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 20, gap: 10 }}>
            <Logo variant="banner" darkMode={darkMode} width={260} height={66} />
            <p style={{ ...authSubtitleStyle(darkMode), margin: 0 }}>Create your account</p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor="signup-name" style={authLabelStyle(darkMode)}>Name</label>
            <input
              id="signup-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              autoComplete="name"
              disabled={loading}
              aria-invalid={fieldErrors.name ? 'true' : undefined}
              style={authInputStyle(darkMode)}
            />
            <FieldError id="signup-name-error" message={fieldErrors.name} />

            <label htmlFor="signup-email" style={labelGap}>Email</label>
            <input
              id="signup-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="your@college.edu"
              autoComplete="email"
              disabled={loading}
              aria-invalid={fieldErrors.email ? 'true' : undefined}
              style={authInputStyle(darkMode)}
            />
            <FieldError id="signup-email-error" message={fieldErrors.email} />
            <CollegeHint email={email} role={role} darkMode={darkMode} />

            <PasswordInput
              id="signup-password"
              label="Password"
              value={password}
              onChange={setPassword}
              darkMode={darkMode}
              disabled={loading}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              error={fieldErrors.password}
            />
            <PasswordStrength password={password} darkMode={darkMode} />

            <PasswordInput
              id="signup-confirm"
              label="Confirm password"
              value={confirm}
              onChange={setConfirm}
              darkMode={darkMode}
              disabled={loading}
              placeholder="Type it again"
              error={fieldErrors.confirm}
            />

            <RoleCards value={role} onChange={setRole} darkMode={darkMode} disabled={loading} error={fieldErrors.role} />
            <p style={{ ...authSubtitleStyle(darkMode), fontSize: 12, marginTop: 8 }}>
              You choose once. To change it later, ask an administrator.
            </p>

            {role === 'student' && (
              <>
                <label htmlFor="signup-class-code" style={labelGap}>Class code (optional)</label>
                <input
                  id="signup-class-code"
                  type="text"
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value.toUpperCase())}
                  placeholder="From your lecturer, e.g. for 1IT"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={20}
                  disabled={loading}
                  style={authInputStyle(darkMode)}
                />
                <p style={{ ...authSubtitleStyle(darkMode), fontSize: 12, marginTop: 6 }}>You can also join your class later.</p>
              </>
            )}

            <PrivacyNote darkMode={darkMode} />

            <AuthAlert type="error" message={error} />

            <button type="submit" disabled={loading} style={{ ...authBtnStyle, marginTop: 16, opacity: loading ? 0.7 : 1 }}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <GoogleSignInButton darkMode={darkMode} disabled={loading} onError={setError} />

          <p style={{ textAlign: 'center', color: authSubtitleStyle(darkMode).color, fontSize: 13, marginTop: 20 }}>
            Already have an account?{' '}
            <Link to="/login" style={authLinkStyle}>Sign in</Link>
          </p>
        </div>
        <WhatPeerlyticsDoes />
      </div>
    </div>
  );
}
