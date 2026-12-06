import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  getRedirectResult,
  signOut,
} from 'firebase/auth';
import { SocialLogin } from '@capgo/capacitor-social-login';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../lib/firebaseAuth';
import { AUTHORIZED_OWNER_EMAILS, isAllowlistedOwnerEmail } from '../lib/constants';
import { isNativeShell } from '../utils/apiUtils';

export { AUTHORIZED_OWNER_EMAILS, isAllowlistedOwnerEmail };

let socialLoginInitPromise: Promise<void> | null = null;

async function ensureSocialLoginInitialized(): Promise<void> {
  if (!isNativeShell()) return;
  if (!socialLoginInitPromise) {
    const webClientId = firebaseConfig.oAuthClientId;
    if (!webClientId) {
      throw new Error('Google OAuth Web Client ID (oAuthClientId) is missing in firebase-applet-config.json.');
    }
    socialLoginInitPromise = SocialLogin.initialize({
      google: {
        webClientId,
        mode: 'online',
      },
    }).catch((err: unknown) => {
      socialLoginInitPromise = null;
      throw err;
    });
  }
  await socialLoginInitPromise;
}

function getErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const { code } = err as { code?: unknown };
    if (typeof code === 'string') return code;
    if (typeof code === 'number') return String(code);
  }
  return '';
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const { message } = err as { message?: unknown };
    if (typeof message === 'string') return message;
  }
  return '';
}

function getUnauthorizedDomainMessage(): string {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  return `Domain "${hostname}" is not authorized. Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
}

interface AuthContextType {
  currentUser: User | null;
  loading: boolean;
  isOwner: boolean;
  isAllowlisted: boolean;
  isEmailUnverified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  sendVerificationEmail: () => Promise<boolean>;
  refreshAuthUser: () => Promise<boolean>;
  logOut: () => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!isNativeShell()) {
      // Check if coming back from a redirect sign-in (web popup-blocked fallback)
      getRedirectResult(auth).catch((err: unknown) => {
        console.error('Redirect sign-in error:', err);
        if (getErrorCode(err) === 'auth/unauthorized-domain') {
          setAuthError(getUnauthorizedDomainMessage());
        } else {
          setAuthError(getErrorMessage(err) || 'Failed to complete sign in');
        }
      });
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setLoading(false);
      setAuthError(null);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    const nativeShell = isNativeShell();
    try {
      setAuthError(null);

      if (nativeShell) {
        await ensureSocialLoginInitialized();
        const res = await SocialLogin.login({
          provider: 'google',
          options: {},
        });

        const result = res?.result;
        if (result?.responseType !== 'online' || !result.idToken) {
          throw new Error('Google sign-in did not return an ID token.');
        }

        await signInWithCredential(auth, GoogleAuthProvider.credential(result.idToken));
        return;
      }

      // Web / PWA: always start from the user gesture with a popup so cross-origin
      // storage partitioning on modern mobile browsers does not break redirect state.
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      console.error('Google sign in error:', err);
      const code = getErrorCode(err);
      const message = getErrorMessage(err);

      if (nativeShell) {
        const isCancelled =
          code === 'USER_CANCELLED' ||
          /\bcancel/i.test(message) ||
          message.includes('USER_CANCELLED');
        if (isCancelled) {
          setAuthError(null);
          return;
        }

        const detail = `${code} ${message}`;
        if (
          /DEVELOPER_ERROR|NoCredential|no credentials available|matching credential|play services|GetCredentialProviderConfigurationException/i.test(
            detail
          )
        ) {
          setAuthError(
            'Native Google Sign-In failed. Ensure Google Play Services is available with a signed-in Google account and that the Android OAuth SHA-1 fingerprint is configured in Firebase.'
          );
          return;
        }

        setAuthError(message || 'Failed to sign in with Google');
        return;
      }

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
        return;
      }

      if (code === 'auth/unauthorized-domain') {
        setAuthError(getUnauthorizedDomainMessage());
        return;
      }

      if (code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
        } catch (redirectErr: unknown) {
          console.error('Google redirect fallback error:', redirectErr);
          if (getErrorCode(redirectErr) === 'auth/unauthorized-domain') {
            setAuthError(getUnauthorizedDomainMessage());
          } else {
            setAuthError(getErrorMessage(redirectErr) || 'Failed to sign in with Google');
          }
        }
        return;
      }

      setAuthError(message || 'Failed to sign in with Google');
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    try {
      setAuthError(null);
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: any) {
      console.error('Email sign in error:', err);
      if (
        err?.code === 'auth/invalid-credential' ||
        err?.code === 'auth/wrong-password' ||
        err?.code === 'auth/user-not-found'
      ) {
        setAuthError('Incorrect email or password. Please verify your credentials.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setAuthError('Email/Password provider is not enabled in Firebase Console -> Authentication -> Sign-in method.');
      } else {
        setAuthError(err?.message || 'Failed to sign in with email/password');
      }
      throw err;
    }
  };

  const sendPasswordReset = async (email: string): Promise<boolean> => {
    try {
      setAuthError(null);
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err: any) {
      console.error('Password reset error:', err);
      setAuthError(err?.message || 'Failed to send password reset email');
      return false;
    }
  };

  const sendVerificationEmail = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      setAuthError(null);
      await sendEmailVerification(auth.currentUser);
      return true;
    } catch (err: any) {
      console.error('Send verification email error:', err);
      setAuthError(err?.message || 'Failed to send verification email');
      return false;
    }
  };

  const refreshAuthUser = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      setAuthError(null);
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      setCurrentUser(auth.currentUser);
      setRefreshTick((tick) => tick + 1);
      return !!auth.currentUser.emailVerified;
    } catch (err: any) {
      console.error('Refresh auth user error:', err);
      setAuthError(err?.message || 'Failed to refresh account verification status');
      return false;
    }
  };

  const logOut = async () => {
    if (isNativeShell()) {
      try {
        await ensureSocialLoginInitialized();
        await SocialLogin.logout({ provider: 'google' });
      } catch (err: unknown) {
        console.error('Native social logout error:', err);
      }
    }
    try {
      await signOut(auth);
    } catch (err: unknown) {
      console.error('Sign out error:', err);
    }
  };

  const clearAuthError = () => setAuthError(null);

  // Allowlist check for Aqua Plus authorized owner accounts.
  const isAllowlisted = !!currentUser && isAllowlistedOwnerEmail(currentUser.email);
  const isEmailUnverified = isAllowlisted && !currentUser?.emailVerified;
  const isOwner = isAllowlisted && !!currentUser?.emailVerified;
  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        isOwner,
        isAllowlisted,
        isEmailUnverified,
        signInWithGoogle,
        signInWithEmail,
        sendPasswordReset,
        sendVerificationEmail,
        refreshAuthUser,
        logOut,
        authError,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
