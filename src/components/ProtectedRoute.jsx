import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';
import RolePicker from './RolePicker';
import VerifyEmail from './VerifyEmail';
import { needsEmailVerification } from '../utils/signupLogic';
import { useThemePreference } from '../hooks/useThemePreference';
import { pageBackground } from './authStyles';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const { darkMode } = useThemePreference();

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: pageBackground(darkMode),
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <Logo variant="banner" darkMode={darkMode} width={240} height={64} />
        <p style={{ color: darkMode ? '#9a9a9a' : '#5f6f66', margin: 0, fontSize: 14 }}>Loading…</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Email/password accounts verify their address first (Google and admin accounts skip this).
  if (needsEmailVerification(user)) {
    return <VerifyEmail />;
  }

  // Signed in without a role yet (e.g. first Google sign-in): pick one before the dashboard.
  if (user.role === null) {
    return <RolePicker />;
  }

  return children;
}
