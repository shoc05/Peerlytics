// The dashboard for college admins and super admins. It shares the dark mode setting with the
// student and lecturer screens (localStorage 'peerlytics-theme').
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { logOut } from '../firebase/authService';

const AdminShell = lazy(() => import('./AdminShell'));
const THEME_KEY = 'peerlytics-theme';

export default function AdminApp() {
  const navigate = useNavigate();
  const { user, isSuperAdmin } = useAuth();
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      /* private mode */
    }
  }, [darkMode]);

  const onLogout = async () => {
    try {
      sessionStorage.removeItem('peerlytics-admin-view');
    } catch {
      /* private mode */
    }
    await logOut();
    navigate('/login');
  };

  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: 'center' }} role="status">Loading…</div>}>
      <AdminShell
        role={isSuperAdmin ? 'superAdmin' : 'collegeAdmin'}
        user={user}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((v) => !v)}
        onLogout={onLogout}
      />
    </Suspense>
  );
}
