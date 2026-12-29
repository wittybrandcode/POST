import React from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { isDesktopRuntime } from '../utils/apiBase';
import { formatFirebaseAuthErrorAr } from '../utils/firebaseAuthError';

export interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  /** Short-lived Google Drive OAuth access token kept strictly in JS memory. */
  driveAccessToken: string | null;
  signInWithGoogle: () => Promise<string | null>;
  clearDriveToken: () => void;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseAuthContext = React.createContext<FirebaseAuthContextValue | null>(
  null,
);

// Strictly in-memory token cache — never persisted to localStorage/sessionStorage
let inMemoryDriveToken: string | null = null;

export function FirebaseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = React.useState<User | null>(null);
  const [authReady, setAuthReady] = React.useState(false);
  const [signingIn, setSigningIn] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [driveAccessToken, setDriveAccessToken] = React.useState<string | null>(
    inMemoryDriveToken,
  );

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        if (!nextUser) {
          inMemoryDriveToken = null;
          setDriveAccessToken(null);
        }
        setAuthReady(true);
      },
      (err) => {
        console.error('Firebase auth state error:', err);
        inMemoryDriveToken = null;
        setDriveAccessToken(null);
        setAuthReady(true);
      },
    );
    return unsubscribe;
  }, []);

  const signInWithGoogle = React.useCallback(async (): Promise<string | null> => {
    const desktop = isDesktopRuntime();
    if (desktop) {
      setAuthError(
        formatFirebaseAuthErrorAr(
          'auth/operation-not-supported-in-this-environment',
          true,
        ),
      );
      return null;
    }

    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      inMemoryDriveToken = token;
      setDriveAccessToken(token);
      return token;
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const message = formatFirebaseAuthErrorAr(code, desktop);
      if (message) {
        setAuthError(message);
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const clearDriveToken = React.useCallback(() => {
    inMemoryDriveToken = null;
    setDriveAccessToken(null);
  }, []);

  const signOutUser = React.useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      inMemoryDriveToken = null;
      setDriveAccessToken(null);
    } catch {
      setAuthError('تعذر تسجيل الخروج حالياً.');
    }
  }, []);

  const clearAuthError = React.useCallback(() => setAuthError(null), []);

  const value = React.useMemo<FirebaseAuthContextValue>(
    () => ({
      user,
      authReady,
      signingIn,
      authError,
      driveAccessToken,
      signInWithGoogle,
      clearDriveToken,
      signOutUser,
      clearAuthError,
    }),
    [
      authError,
      authReady,
      clearAuthError,
      clearDriveToken,
      driveAccessToken,
      signInWithGoogle,
      signOutUser,
      signingIn,
      user,
    ],
  );

  return (
    <FirebaseAuthContext.Provider value={value}>
      {children}
    </FirebaseAuthContext.Provider>
  );
}

export function useFirebaseAuth(): FirebaseAuthContextValue {
  const ctx = React.useContext(FirebaseAuthContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
