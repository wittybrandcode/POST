import React from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { isDesktopRuntime } from '../utils/apiBase';
import { runDesktopGoogleBrowserAuth } from '../utils/desktopGoogleAuth';
import { formatFirebaseAuthErrorAr } from '../utils/firebaseAuthError';

export interface FirebaseAuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  desktopAuthPending: boolean;
  desktopAuthUrl: string | null;
  authError: string | null;
  /** Short-lived Google Drive OAuth access token kept strictly in JS memory. */
  driveAccessToken: string | null;
  signInWithGoogle: () => Promise<string | null>;
  reopenDesktopAuthBrowser: () => Promise<void>;
  cancelDesktopSignIn: () => void;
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
  const [desktopAuthPending, setDesktopAuthPending] = React.useState(false);
  const [desktopAuthUrl, setDesktopAuthUrl] = React.useState<string | null>(null);
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [driveAccessToken, setDriveAccessToken] = React.useState<string | null>(
    inMemoryDriveToken,
  );
  const desktopAbortRef = React.useRef<AbortController | null>(null);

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
    return () => {
      desktopAbortRef.current?.abort();
      unsubscribe();
    };
  }, []);

  const cancelDesktopSignIn = React.useCallback(() => {
    desktopAbortRef.current?.abort();
    desktopAbortRef.current = null;
    setDesktopAuthPending(false);
    setDesktopAuthUrl(null);
    setSigningIn(false);
  }, []);

  const reopenDesktopAuthBrowser = React.useCallback(async () => {
    if (!desktopAuthUrl) return;
    try {
      const { openExternalSafeUrl } = await import('../utils/desktopGoogleAuth');
      await openExternalSafeUrl(desktopAuthUrl);
    } catch {
      setAuthError('تعذر إعادة فتح المتصفح تلقائياً — انسخ الرابط وألصقه في المتصفح.');
    }
  }, [desktopAuthUrl]);

  const signInWithGoogle = React.useCallback(async (): Promise<string | null> => {
    const desktop = isDesktopRuntime();
    setSigningIn(true);
    setAuthError(null);

    if (desktop) {
      desktopAbortRef.current?.abort();
      const controller = new AbortController();
      desktopAbortRef.current = controller;
      setDesktopAuthPending(true);
      setDesktopAuthUrl(null);
      try {
        const tokens = await runDesktopGoogleBrowserAuth({
          signal: controller.signal,
          onBrowserUrlReady: (url) => {
            setDesktopAuthUrl(url);
          },
        });
        if (!tokens.idToken && !tokens.accessToken) {
          setAuthError('لم يُرجع Google رمز تحقق صالحاً.');
          return null;
        }
        const credential = GoogleAuthProvider.credential(
          tokens.idToken ?? null,
          tokens.accessToken ?? null,
        );
        try {
          await signInWithCredential(auth, credential);
        } catch (credErr) {
          const credCode =
            credErr && typeof credErr === 'object' && 'code' in credErr
              ? String((credErr as { code?: unknown }).code)
              : '';
          if (credCode === 'auth/invalid-credential' && tokens.idToken && tokens.accessToken) {
            await signInWithCredential(
              auth,
              GoogleAuthProvider.credential(tokens.idToken),
            );
          } else {
            throw credErr;
          }
        }
        inMemoryDriveToken = tokens.accessToken ?? null;
        setDriveAccessToken(tokens.accessToken ?? null);
        return tokens.accessToken ?? null;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return null;
        }
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code) {
          const message = formatFirebaseAuthErrorAr(code, true);
          if (message) {
            setAuthError(message);
          }
        } else if (err instanceof Error && err.message) {
          setAuthError(err.message);
        } else {
          setAuthError('تعذر إتمام تسجيل الدخول بحساب Google عبر المتصفح.');
        }
        return null;
      } finally {
        if (desktopAbortRef.current === controller) {
          desktopAbortRef.current = null;
        }
        setDesktopAuthPending(false);
        setDesktopAuthUrl(null);
        setSigningIn(false);
      }
    }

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
      const message = formatFirebaseAuthErrorAr(code, false);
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
      desktopAbortRef.current?.abort();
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
      desktopAuthPending,
      desktopAuthUrl,
      authError,
      driveAccessToken,
      signInWithGoogle,
      reopenDesktopAuthBrowser,
      cancelDesktopSignIn,
      clearDriveToken,
      signOutUser,
      clearAuthError,
    }),
    [
      authError,
      authReady,
      cancelDesktopSignIn,
      clearAuthError,
      clearDriveToken,
      desktopAuthPending,
      desktopAuthUrl,
      driveAccessToken,
      reopenDesktopAuthBrowser,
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
