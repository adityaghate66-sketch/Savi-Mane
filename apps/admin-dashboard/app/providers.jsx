'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  formatAuthError,
  getFirebaseAuth,
  isFirebaseConfigured,
  signInWithEmail,
  signOutAdmin,
  subscribeAdminAuth,
} from '../lib/firebase';
import { apiFetch, API_BASE } from '../lib/api';

const AuthContext = createContext(null);

export function useAdminAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAdminAuth must be used inside AuthProvider');
  return ctx;
}

function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading'); // loading | signed_out | authorized | forbidden | error
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const verifyAdmin = useCallback(async (user) => {
    if (!user) {
      setAdmin(null);
      setStatus('signed_out');
      return false;
    }
    setStatus('loading');
    setAuthError('');
    try {
      const token = await user.getIdToken();
      const data = await apiFetch('/admin/me', { token });
      setAdmin(data.admin);
      setStatus('authorized');
      return true;
    } catch (err) {
      if (err.status === 401) {
        // Firebase session present but backend rejected token (e.g. wrong project).
        setAuthError('The backend rejected your session token. Check that the dashboard and backend use the same Firebase project.');
        setStatus('error');
      } else if (err.status === 403) {
        setAuthError('This account is signed in but is not listed as an active admin. Ask an existing admin to add your Firebase UID to the admins table.');
        setStatus('forbidden');
      } else {
        setAuthError(err.message || 'Could not verify admin access.');
        setStatus('error');
      }
      setAdmin(null);
      return false;
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setStatus('signed_out');
      return undefined;
    }
    const unsubscribe = subscribeAdminAuth((user) => {
      setFirebaseUser(user);
      if (!user) {
        setAdmin(null);
        setStatus('signed_out');
        return;
      }
      verifyAdmin(user);
    });
    return unsubscribe;
  }, [verifyAdmin]);

  const signIn = useCallback(async (email, password) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const user = await signInWithEmail(email, password);
      setFirebaseUser(user);
      const ok = await verifyAdmin(user);
      if (!ok) {
        // Keep the Firebase user out of any admin screens; a forbidden account
        // can sign out from the gate screen.
      }
      return ok;
    } catch (err) {
      setAuthError(formatAuthError(err));
      throw err;
    } finally {
      setSigningIn(false);
    }
  }, [verifyAdmin]);

  const signOut = useCallback(async () => {
    await signOutAdmin();
    setFirebaseUser(null);
    setAdmin(null);
    setAuthError('');
    setStatus('signed_out');
  }, []);

  const retryVerify = useCallback(async () => {
    const auth = getFirebaseAuth();
    const user = auth?.currentUser;
    if (!user) {
      setStatus('signed_out');
      return;
    }
    const token = await user.getIdToken(true).catch(() => null);
    if (!token) {
      await signOutAdmin();
      setStatus('signed_out');
      return;
    }
    await verifyAdmin(user);
  }, [verifyAdmin]);

  const value = useMemo(
    () => ({
      status,
      firebaseUser,
      admin,
      authError,
      signingIn,
      configured: isFirebaseConfigured,
      signIn,
      signOut,
      retryVerify,
    }),
    [status, firebaseUser, admin, authError, signingIn, signIn, signOut, retryVerify]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function Providers({ children }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15000 } } })
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
