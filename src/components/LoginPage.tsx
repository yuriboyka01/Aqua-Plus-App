import { AquaMark } from './AquaMark';
import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface LoginPageProps {
  currentUser: { email?: string | null; displayName?: string | null } | null;
  isAllowlisted?: boolean;
  isEmailUnverified?: boolean;
  authLoading: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSignInWithEmail: (email: string, password: string) => Promise<void>;
  onSignInWithGoogle: () => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<boolean>;
  onSendVerificationEmail?: () => Promise<boolean>;
  onRefreshAuthUser?: () => Promise<boolean>;
  onLogOut: () => Promise<void>;
}

const OWNER_ACCOUNTS = [
  { label: 'Nisanth', email: 'nisanth.t9c@gmail.com', role: 'Operations' },
  { label: 'Aqua Plus', email: 'aquaplusrosales@gmail.com', role: 'Sales Desk' },
  { label: 'Vishaal', email: 'vishaalchinnan@gmail.com', role: 'Field Lead' },
];

export const LoginPage: React.FC<LoginPageProps> = ({
  currentUser,
  isAllowlisted = false,
  isEmailUnverified = false,
  authLoading,
  authError,
  onClearAuthError,
  onSignInWithEmail,
  onSignInWithGoogle,
  onSendPasswordReset,
  onSendVerificationEmail,
  onRefreshAuthUser,
  onLogOut,
}) => {
  const [loginEmail, setLoginEmail] = useState(OWNER_ACCOUNTS[0].email);
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [submittingPassword, setSubmittingPassword] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [verificationPendingNote, setVerificationPendingNote] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    try {
      setSubmittingPassword(true);
      await onSignInWithEmail(loginEmail.trim(), loginPassword);
    } catch {
      // AuthContext handles error display
    } finally {
      setSubmittingPassword(false);
    }
  };

  const handleSendReset = async () => {
    if (!loginEmail.trim()) return;
    onClearAuthError();
    const success = await onSendPasswordReset(loginEmail.trim());
    if (success) {
      setResetSent(true);
    }
  };

  const handleSendVerification = async () => {
    if (!onSendVerificationEmail) return;
    onClearAuthError();
    setVerificationPendingNote(false);
    setSendingVerification(true);
    try {
      const sent = await onSendVerificationEmail();
      if (sent) setVerificationSent(true);
    } finally {
      setSendingVerification(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!onRefreshAuthUser) return;
    onClearAuthError();
    setVerificationPendingNote(false);
    setCheckingVerification(true);
    try {
      const verified = await onRefreshAuthUser();
      if (!verified) setVerificationPendingNote(true);
    } finally {
      setCheckingVerification(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex flex-col justify-center px-4 py-8">
      <main className="w-full max-w-[420px] mx-auto grid gap-6">
        <header className="flex items-center gap-3 pb-4 border-b border-[var(--color-rule)]">
          <AquaMark className="size-10 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-[24px] font-bold leading-[1.15] tracking-[-0.02em] text-[var(--color-ink)]">
              Aqua Plus RO Tech
            </h1>
            <p className="text-[13px] text-[var(--color-ink-muted)] mt-0.5">
              RO Purifier Sales &amp; Services · Madurai
            </p>
          </div>
        </header>

        <section className="grid gap-4">
          <div className="grid gap-1">
            <h2 className="text-[17px] font-bold text-[var(--color-ink)]">
              {currentUser
                ? isEmailUnverified
                  ? 'Verify your business email'
                  : 'Account not authorized'
                : 'Sign in'}
            </h2>
            <p className="text-[13px] text-[var(--color-ink-muted)] leading-relaxed">
              {currentUser
                ? isEmailUnverified
                  ? 'Firebase requires email verification before accessing customer records and backend APIs.'
                  : 'This account is not on the Aqua Plus business allowlist.'
                : 'Authorized owner accounts only.'}
            </p>
          </div>

          {authError && (
            <p role="alert" className="field-error">
              {authError}
            </p>
          )}

          {resetSent && (
            <p role="status" className="text-[13px] font-semibold text-[var(--color-ink)]">
              Password setup link sent to {loginEmail}. Check your inbox.
            </p>
          )}

          {currentUser ? (
            <div className="grid gap-4">
              <div className="sheet-kv">
                <div className="sheet-kv-row">
                  <span>Signed in as</span>
                  <strong>{currentUser.email || 'Unknown user'}</strong>
                </div>
                {isAllowlisted && isEmailUnverified && (
                  <div className="sheet-kv-row">
                    <span>Status</span>
                    <strong className="text-[var(--color-stamp-red)]">Email not verified</strong>
                  </div>
                )}
              </div>

              {isEmailUnverified && (
                <div className="grid gap-2.5">
                  {verificationSent && (
                    <p role="status" className="text-[13px] text-[var(--color-ink)]">
                      Verification email sent to <strong>{currentUser.email}</strong>. Open the link in your inbox, then tap I&apos;ve Verified — Continue.
                    </p>
                  )}

                  {verificationPendingNote && (
                    <p role="status" className="field-error">
                      Email is still unverified. Open the link in your inbox first, or sign in with Google.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleSendVerification}
                    disabled={sendingVerification || authLoading}
                    className="action action-primary w-full"
                  >
                    {sendingVerification ? 'Sending verification link...' : 'Send verification email'}
                  </button>

                  <button
                    type="button"
                    onClick={handleRefreshVerification}
                    disabled={checkingVerification || authLoading}
                    className="action w-full"
                  >
                    {checkingVerification ? 'Checking verification...' : "I've verified — continue"}
                  </button>

                  <button
                    type="button"
                    onClick={onSignInWithGoogle}
                    disabled={authLoading}
                    className="action w-full"
                  >
                    Sign in with Google instead
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onLogOut}
                disabled={authLoading}
                className="action action-danger-solid w-full"
              >
                Sign out &amp; switch account
              </button>
            </div>
          ) : (
            <div className="grid gap-5">
              <div className="grid gap-1.5">
                <span className="field-label">Owner account</span>
                <ul
                  className="register-list"
                  style={{ borderTop: '1px solid var(--color-rule)', borderBottom: '1px solid var(--color-rule)' }}
                >
                  {OWNER_ACCOUNTS.map((acct) => {
                    const active = loginEmail.toLowerCase() === acct.email.toLowerCase();
                    return (
                      <li key={acct.email}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setLoginEmail(acct.email);
                            setResetSent(false);
                            onClearAuthError();
                          }}
                          className="w-full min-h-11 py-2 flex items-center justify-between gap-2 text-left text-[13px]"
                        >
                          <span className={active ? 'font-bold text-[var(--color-accent)]' : 'font-semibold text-[var(--color-ink)]'}>
                            {acct.label}
                          </span>
                          <span className="text-[var(--color-ink-muted)]">{acct.role}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <form onSubmit={handlePasswordSubmit} className="grid gap-3.5">
                <label className="field">
                  <span className="field-label">Business email</span>
                  <input
                    id="login-email"
                    type="email"
                    value={loginEmail}
                    onChange={(e) => {
                      setLoginEmail(e.target.value);
                      setResetSent(false);
                      onClearAuthError();
                    }}
                    placeholder="owner@aquaplus.com"
                    required
                    autoComplete="email"
                  />
                </label>

                <div className="field">
                  <div className="field-label">
                    <label htmlFor="login-password">Password</label>
                    <button
                      type="button"
                      onClick={handleSendReset}
                      className="text-[12px] font-semibold text-[var(--color-accent)] hover:underline"
                    >
                      Reset password
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        onClearAuthError();
                      }}
                      placeholder="Enter account password"
                      required
                      autoComplete="current-password"
                      style={{ paddingRight: 44 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-0 min-w-11 min-h-11 grid place-items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
                    >
                      {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingPassword || authLoading || !loginPassword}
                  className="action action-primary w-full"
                >
                  {submittingPassword ? 'Signing in...' : 'Sign in'}
                </button>
              </form>

              <div className="flex items-center gap-3 text-[12px] text-[var(--color-ink-muted)]">
                <div className="flex-1 border-t border-[var(--color-rule)]" />
                <span>or</span>
                <div className="flex-1 border-t border-[var(--color-rule)]" />
              </div>

              <button
                type="button"
                onClick={onSignInWithGoogle}
                disabled={authLoading}
                className="action w-full"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4 3.1c.94-2.84 3.59-4.95 6.71-4.95z"
                  />
                </svg>
                <span>{authLoading ? 'Verifying...' : 'Sign in with Google'}</span>
              </button>
            </div>
          )}
        </section>

        <footer className="pt-4 border-t border-[var(--color-rule)] text-[12px] text-[var(--color-ink-muted)]">
          Thirunagar 3rd Stop, near BATA showroom, Madurai
        </footer>
      </main>
    </div>
  );
};
