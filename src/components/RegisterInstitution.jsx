// /register-institution: a college, university or school asks to join. It needs an account with a
// verified email first; a super admin then approves it and the person becomes its admin.
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import { FieldError } from './AuthFields';
import { requestCollege } from '../api';
import { useAuth } from '../context/AuthContext';
import { logOut } from '../firebase/authService';
import { subscribeCollegeRequest } from '../firebase/firestoreService';
import { useThemePreference } from '../hooks/useThemePreference';
import { INSTITUTION_TYPES } from '../utils/billing.js';
import { BLANK_REGISTRATION, markRegistration, registrationErrors, registrationPayload } from '../utils/registration.js';
import { needsEmailVerification } from '../utils/signupLogic';
import {
  authBtnStyle,
  authCardStyle,
  authInputStyle,
  authLabelStyle,
  authLinkStyle,
  authPageStyle,
  authSecondaryBtnStyle,
  authSubtitleStyle,
  authTitleStyle,
} from './authStyles';

const linkButton = { textAlign: 'center', textDecoration: 'none', display: 'block', boxSizing: 'border-box', marginTop: 12 };
const TYPE_LABEL = { college: 'College', university: 'University', school: 'School' };

export default function RegisterInstitution() {
  const { user, loading } = useAuth();
  const { darkMode } = useThemePreference();
  const navigate = useNavigate();
  const [request, setRequest] = useState({ loading: true });
  const uid = user?.uid;
  const role = user?.role;
  const isFree = role === 'student';

  useEffect(() => {
    if (!isFree) return undefined;
    return subscribeCollegeRequest(uid, (data) => setRequest({ data }));
  }, [isFree, uid]);

  // So the dashboard can bring them back here once the account is ready.
  useEffect(() => {
    if (!loading && (!uid || role == null || isFree)) markRegistration(true);
  }, [loading, uid, role, isFree]);

  if (loading) return null;
  if (user && (needsEmailVerification(user) || user.role === null)) return <Navigate to="/dashboard" replace />;

  const text = { ...authSubtitleStyle(darkMode), lineHeight: 1.55, marginTop: 12 };
  const signOut = async () => {
    markRegistration(false);
    await logOut();
    navigate('/login');
  };

  let body;
  if (!user) {
    body = (
      <>
        <p style={text}>
          First make an account with your work email address. Then fill in a short form. We check it, and you become the admin who chooses a plan and invites lecturers or teachers.
        </p>
        <Link to="/signup" style={{ ...authBtnStyle, ...linkButton, marginTop: 20 }}>Create an account</Link>
        <Link to="/login" style={{ ...authSecondaryBtnStyle(darkMode), ...linkButton }}>I already have an account</Link>
      </>
    );
  } else if (!isFree) {
    body = <p style={text}>This account already has another role, so it can&apos;t register an institution. Use a different account.</p>;
  } else if (request.loading) {
    body = <p role="status" style={text}>Loading…</p>;
  } else if (request.data?.status === 'pending') {
    body = (
      <p role="status" style={text}>
        <strong>{request.data.name}</strong> was sent. A Peerlytics admin is checking it. The answer appears here and in your notifications.
      </p>
    );
  } else if (request.data?.status === 'approved') {
    body = (
      <>
        <p role="status" style={text}><strong>{request.data.name}</strong> is registered. Sign in again to open its admin screens.</p>
        <button type="button" onClick={signOut} style={{ ...authBtnStyle, marginTop: 20 }}>Sign in again</button>
      </>
    );
  } else {
    body = <Form darkMode={darkMode} text={text} refused={request.data} />;
  }

  return (
    <div style={authPageStyle(darkMode)}>
      <main style={{ ...authCardStyle(darkMode), maxWidth: 520 }}>
        <Logo variant="banner" darkMode={darkMode} width={220} height={56} />
        <h1 style={{ ...authTitleStyle(darkMode), fontSize: 22, margin: '18px 0 0' }}>Register your institution</h1>
        {body}
        {user && (
          <p style={{ ...authSubtitleStyle(darkMode), marginTop: 20, textAlign: 'center' }}>
            <Link to="/dashboard" style={authLinkStyle}>Back to your workspaces</Link>
          </p>
        )}
      </main>
    </div>
  );
}

function Form({ darkMode, text, refused }) {
  // A refused request comes back filled in, so it can be corrected.
  const [form, setForm] = useState(() =>
    Object.fromEntries(Object.entries(BLANK_REGISTRATION).map(([k, blank]) => [k, String(refused?.[k] ?? blank)]))
  );
  const [errors, setErrors] = useState({});
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const send = async (e) => {
    e.preventDefault();
    const found = registrationErrors(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setFailed('');
    try {
      await requestCollege(registrationPayload(form)); // the live request then replaces this form
    } catch (err) {
      setFailed(err.message || 'Could not send it. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const field = (key, label, props = {}) => (
    <div style={{ marginTop: 16, flex: 1, minWidth: 180 }}>
      <label htmlFor={`reg-${key}`} style={authLabelStyle(darkMode)}>{label}</label>
      <input
        id={`reg-${key}`}
        value={form[key]}
        onChange={set(key)}
        disabled={busy}
        style={authInputStyle(darkMode)}
        aria-invalid={errors[key] ? 'true' : undefined}
        aria-describedby={errors[key] ? `reg-${key}-error` : undefined}
        {...props}
      />
      <FieldError id={`reg-${key}-error`} message={errors[key]} />
    </div>
  );

  return (
    <form onSubmit={send} noValidate>
      {refused && <AuthAlert type="error" message={`Not approved: ${refused.reason} You can correct it and send it again.`} />}
      <p style={text}>
        This account becomes the institution&apos;s admin account. It can&apos;t write in student workspaces any more, so use your work address.
      </p>
      <div style={{ marginTop: 16 }}>
        <label htmlFor="reg-type" style={authLabelStyle(darkMode)}>Type</label>
        <select id="reg-type" value={form.type} onChange={set('type')} disabled={busy} style={authInputStyle(darkMode)}>
          {INSTITUTION_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </div>
      {field('name', 'Name of the institution', { maxLength: 200, autoComplete: 'organization' })}
      {field('position', 'Your position there', { maxLength: 120, placeholder: 'For example Principal or Head of IT' })}
      {field('emailDomain', 'Email domain (optional)', { placeholder: 'For example college.edu.bt', autoComplete: 'off' })}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {field('lecturers', 'Lecturers or teachers', { inputMode: 'numeric' })}
        {field('students', 'Students who will use it', { inputMode: 'numeric' })}
      </div>
      <div style={{ marginTop: 16 }}>
        <label htmlFor="reg-note" style={authLabelStyle(darkMode)}>Anything else? (optional)</label>
        <textarea id="reg-note" value={form.note} onChange={set('note')} maxLength={500} rows={3} disabled={busy} style={authInputStyle(darkMode)} />
      </div>
      <AuthAlert type="error" message={failed} />
      <button type="submit" disabled={busy} style={{ ...authBtnStyle, marginTop: 16, opacity: busy ? 0.7 : 1 }}>
        {busy ? 'Sending…' : 'Send for approval'}
      </button>
    </form>
  );
}
