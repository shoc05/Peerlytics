// "Change password" for a signed-in user, used in the profile panel and the admin screens.
import React, { useState } from 'react';
import { PasswordInput, PasswordStrength, FieldError } from './AuthFields';
import AuthAlert from './AuthAlert';
import { changePassword } from '../firebase/authService';
import { changePasswordErrors, mapChangePasswordError } from '../utils/signupLogic';
import { authBtnStyle, authSubtitleStyle } from './authStyles';

export default function ChangePasswordForm({ user, darkMode, onDone }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!user?.hasPassword) {
    return (
      <p style={{ ...authSubtitleStyle(darkMode), fontSize: 13, lineHeight: 1.5 }}>
        You sign in with Google, so there is no Peerlytics password to change. Manage your password in your Google account.
      </p>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    const problems = changePasswordErrors({ current, next, confirm });
    setErrors(problems);
    setError('');
    setDone(false);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      setDone(true);
      onDone?.();
    } catch (err) {
      setError(mapChangePasswordError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Change password">
      <PasswordInput id="cp-current" label="Current password" value={current} onChange={setCurrent} darkMode={darkMode} autoComplete="current-password" disabled={saving} error={errors.current} />
      <PasswordInput id="cp-next" label="New password" value={next} onChange={setNext} darkMode={darkMode} disabled={saving} error={errors.next} />
      <PasswordStrength password={next} darkMode={darkMode} />
      <PasswordInput id="cp-confirm" label="Confirm new password" value={confirm} onChange={setConfirm} darkMode={darkMode} disabled={saving} error={errors.confirm} />
      <FieldError id="cp-error" message={error} />
      <AuthAlert type="success" message={done ? 'Your password has been changed.' : ''} />
      <button type="submit" disabled={saving} style={{ ...authBtnStyle, marginTop: 16, opacity: saving ? 0.7 : 1 }}>
        {saving ? 'Saving…' : 'Change password'}
      </button>
    </form>
  );
}
