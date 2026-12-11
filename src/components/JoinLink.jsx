// /join/<code>: the invite link a lecturer shares. The code waits (courses/joinCode.js) while the
// person signs up or in, then the Modules tab opens with it filled in. They still press Join.
import React, { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { savePendingJoinCode } from '../courses/joinCode';

export default function JoinLink() {
  const { code } = useParams();
  const { user, loading } = useAuth();
  // Saved before the redirect renders, so the next page can read it.
  useState(() => savePendingJoinCode(code));
  if (loading) return null;
  return <Navigate to={user ? '/dashboard' : '/signup'} replace />;
}
