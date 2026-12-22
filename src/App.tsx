import { lazy, Suspense, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/LoginPage';
import { isNativeShell } from './utils/apiUtils';
import { checkAndDownloadOtaUpdate, notifyOtaAppReady } from './services/otaService';

const OperationsWorkspace = lazy(() => import('./OperationsWorkspace'));

function AuthenticatedApp() {
  const {
    currentUser,
    loading: authLoading,
    signInWithGoogle,
    signInWithEmail,
    sendPasswordReset,
    logOut,
    isOwner,
    isAllowlisted,
    isEmailUnverified,
    sendVerificationEmail,
    refreshAuthUser,
    authError,
    clearAuthError,
  } = useAuth();

  if (!currentUser || !isOwner) {
    return (
      <LoginPage
        currentUser={currentUser}
        isAllowlisted={isAllowlisted}
        isEmailUnverified={isEmailUnverified}
        authLoading={authLoading}
        authError={authError}
        onClearAuthError={clearAuthError}
        onSignInWithEmail={signInWithEmail}
        onSignInWithGoogle={signInWithGoogle}
        onSendPasswordReset={sendPasswordReset}
        onSendVerificationEmail={sendVerificationEmail}
        onRefreshAuthUser={refreshAuthUser}
        onLogOut={logOut}
      />
    );
  }

  return (
    <Suspense fallback={<main className="workspace-main"><div role="status" className="workspace-skeleton" aria-label="Loading workspace"><span /><span /><span /></div></main>}>
      <OperationsWorkspace />
    </Suspense>
  );
}

export default function App() {
  useEffect(() => {
    if (!isNativeShell()) return;
    void notifyOtaAppReady();
    void checkAndDownloadOtaUpdate({ applyImmediately: false }).catch(() => undefined);
  }, []);

  return <AuthProvider><AuthenticatedApp /></AuthProvider>;
}
