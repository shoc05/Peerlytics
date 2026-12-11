// Small pieces shared by the sign-up and change-password forms.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { authInputStyle, authLabelStyle, authLinkStyle, authSubtitleStyle } from './authStyles';
import { passwordStrength } from '../utils/signupLogic';

function EyeIcon({ open }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

/** A password box with a show/hide eye button. */
export function PasswordInput({ id, label, value, onChange, darkMode, autoComplete = 'new-password', disabled, error, placeholder }) {
  const [shown, setShown] = useState(false);
  return (
    <div style={{ marginTop: 16 }}>
      <label htmlFor={id} style={authLabelStyle(darkMode)}>{label}</label>
      <div style={{ position: 'relative' }}>
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          style={{ ...authInputStyle(darkMode), paddingRight: 44 }}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={shown}
          style={{
            position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
            background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex',
            color: darkMode ? '#9a9a9a' : '#5f6f66',
          }}
        >
          <EyeIcon open={shown} />
        </button>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

export function FieldError({ id, message }) {
  if (!message) return null;
  return <p id={id} role="alert" style={{ color: '#d14343', fontSize: 12, margin: '6px 0 0' }}>{message}</p>;
}

const STRENGTH_COLORS = ['#d14343', '#d14343', '#d98a1c', '#1D9E75', '#0F6E56'];

/** Four bars and a label under the password box. */
export function PasswordStrength({ password, darkMode }) {
  if (!password) return null;
  const { score, label, tip } = passwordStrength(password);
  const color = STRENGTH_COLORS[score];
  return (
    <div style={{ marginTop: 8 }} aria-live="polite">
      <div style={{ display: 'flex', gap: 4 }} aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= score ? color : (darkMode ? '#2a2a2a' : '#e3ebe6') }} />
        ))}
      </div>
      <p style={{ ...authSubtitleStyle(darkMode), fontSize: 12, marginTop: 6 }}>
        <span style={{ color, fontWeight: 600 }}>Password strength: {label}</span>
        {tip ? ` — ${tip}` : ''}
      </p>
    </div>
  );
}

/** One line on what Peerlytics records, with a link to the privacy notice. */
export function PrivacyNote({ darkMode }) {
  return (
    <p style={{ ...authSubtitleStyle(darkMode), fontSize: 12, marginTop: 16, lineHeight: 1.5 }}>
      We record time, edits and pastes, never your keystrokes.{' '}
      <Link to="/privacy" style={authLinkStyle} target="_blank" rel="noopener noreferrer">Privacy notice</Link>
    </p>
  );
}
