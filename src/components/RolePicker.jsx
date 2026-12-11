import React, { useState } from 'react';
import Logo from './Logo';
import AuthAlert from './AuthAlert';
import { CollegeHint, RoleCards } from './AuthFields';
import './auth-signup.css';
import { pickRole, logOut } from '../firebase/authService';
import { useAuth } from '../context/AuthContext';
import { mapAuthError } from '../utils/authErrors';
import { useThemePreference } from '../hooks/useThemePreference';
import {
  authPageStyle,
  authCardStyle,
  authBtnStyle,
  authSubtitleStyle,
  authLinkStyle,
} from './authStyles';

// Shown once to a signed-in user without a role (new Google users, or an email sign-up whose
// role call failed). The choice is final; only a super admin can change it later.
export default function RolePicker() {
  const { user, applyProfile } = useAuth();
  const { darkMode } = useThemePreference();
  const [role, setRole] = useState('student');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      applyProfile(await pickRole({ role }));
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={authPageStyle(darkMode)}>
      <div style={authCardStyle(darkMode)}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 24, gap: 10 }}>
          <Logo variant="banner" darkMode={darkMode} width={280} height={72} />
          <p style={{ ...authSubtitleStyle(darkMode), margin: 0 }}>Are you a student or a lecturer?</p>
        </div>

        <form onSubmit={handleSubmit}>
          <RoleCards value={role} onChange={setRole} darkMode={darkMode} disabled={loading} />
          <CollegeHint email={user?.email || ''} role={role} darkMode={darkMode} />
          <p style={{ ...authSubtitleStyle(darkMode), fontSize: 12, margin: '8px 0 0' }}>
            You can choose only once. To change it later, ask an administrator.
          </p>

          <AuthAlert type="error" message={error} />

          <button type="submit" disabled={loading} style={{ ...authBtnStyle, marginTop: 20, opacity: loading ? 0.7 : 1 }}>
            {loading ? 'Saving…' : 'Continue'}
          </button>
        </form>

        <p style={{ textAlign: 'center', fontSize: 13, marginTop: 20 }}>
          <a href="/login" onClick={(e) => { e.preventDefault(); logOut(); }} style={authLinkStyle}>
            Sign out
          </a>
        </p>
      </div>
    </div>
  );
}
