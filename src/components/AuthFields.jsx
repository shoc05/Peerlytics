// Small pieces shared by the sign-up, role picker and change-password forms.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { authInputStyle, authLabelStyle, authLinkStyle, authSubtitleStyle } from './authStyles';
import { passwordStrength } from '../utils/signupLogic';
import { emailDomain, normalizeDomain } from '../utils/billing';
import { getCollegeByDomain } from '../firebase/firestoreService';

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

function StudentIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12 16 6l13 6-13 6z" />
      <path d="M9 15v6c0 2 3.5 4 7 4s7-2 7-4v-6" />
      <path d="M27 13v7" strokeLinecap="round" />
    </svg>
  );
}

function LecturerIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <rect x="11" y="4" width="18" height="13" rx="1.5" />
      <path d="M15 9h10M15 13h6" />
      <circle cx="7" cy="14" r="3" />
      <path d="M2 28v-3a5 5 0 0 1 10 0v3M11 19l5-3" />
    </svg>
  );
}

const ROLES = [
  { value: 'student', title: 'Student', text: 'Write with your group and see your own progress.', Icon: StudentIcon },
  { value: 'lecturer', title: 'Lecturer', text: 'Set assignments and review submitted work.', Icon: LecturerIcon },
];

/** Two big cards to pick student or lecturer (a radio group). */
export function RoleCards({ value, onChange, darkMode, disabled, error }) {
  const move = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const next = value === 'student' ? 'lecturer' : 'student';
    onChange(next);
    document.getElementById(`role-card-${next}`)?.focus();
  };
  return (
    <div style={{ marginTop: 18 }}>
      <span id="role-cards-label" style={authLabelStyle(darkMode)}>I am a…</span>
      <div role="radiogroup" aria-labelledby="role-cards-label" className="pl-role-cards" onKeyDown={move}>
        {ROLES.map(({ value: v, title, text, Icon }) => {
          const checked = value === v;
          return (
            <button
              key={v}
              id={`role-card-${v}`}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (!value && v === 'student') ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(v)}
              className={`pl-role-card${checked ? ' is-checked' : ''}${darkMode ? ' is-dark' : ''}`}
            >
              <span className="pl-role-card-icon"><Icon /></span>
              <span className="pl-role-card-title">{title}</span>
              <span className="pl-role-card-text">{text}</span>
            </button>
          );
        })}
      </div>
      <FieldError id="role-error" message={error} />
    </div>
  );
}

/**
 * For a lecturer: "Your college: X" when the email's domain belongs to a college. The link
 * itself happens on the server, after the address is verified (backend/src/auth/collegeLink.js).
 */
export function CollegeHint({ email, role, darkMode }) {
  const domain = role === 'lecturer' ? normalizeDomain(emailDomain(email)) : '';
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!domain) { setFound(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      getCollegeByDomain(domain)
        .then((college) => { if (live) setFound(college?.collegeId ? { domain, name: college.name || domain } : null); })
        .catch(() => { if (live) setFound(null); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [domain]);
  if (!found || found.domain !== domain) return null;
  return (
    <p role="status" style={{
      margin: '8px 0 0', padding: '8px 10px', borderRadius: 8, fontSize: 13,
      background: darkMode ? '#0d2a20' : '#e8f5ef', color: darkMode ? '#7fd8b4' : '#0F6E56',
    }}>
      Your college: <strong>{found.name}</strong>. You'll join it once your email is verified.
    </p>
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
