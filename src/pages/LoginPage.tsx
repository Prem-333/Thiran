import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { ApiError } from '../data/apiClient';
import {
  confirmPasswordReset,
  requestPasswordReset,
  type FestMembership,
} from '../data/authApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';

type AuthMode = 'signin' | 'signup' | 'forgot';

interface LocationState {
  from?: { pathname?: string };
}

const DEMO_ACCOUNTS = [
  {
    id: 'organiser',
    buttonLabel: 'Sign in as Organiser',
    detail: 'Aarav Sharma · Tarang 2027 admin',
    email: 'aarav.sharma@college.edu',
    password: 'FestPilot2027!',
  },
  {
    id: 'volunteer',
    buttonLabel: 'Sign in as Volunteer',
    detail: 'Siddharth Rao · Mobile shifts view',
    email: 'siddharth.rao@college.edu',
    password: 'Volunteer2027!',
  },
] as const;

export function LoginPage() {
  const { status, user, memberships, activeRole, login, signup, logout } = useAuth();
  const { showToast } = useFest();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as LocationState | null)?.from?.pathname;

  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [resetRequested, setResetRequested] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetDone, setResetDone] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const destinationForMemberships = (list: FestMembership[]): string => {
    const primaryRole = list[0]?.role ?? 'organiser';
    if (primaryRole === 'volunteer') {
      return '/volunteer';
    }
    if (list.length === 0) {
      return '/setup/details';
    }
    if (fromPath && fromPath !== '/login' && fromPath !== '/volunteer') {
      return fromPath;
    }
    return '/';
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid college email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const nextMemberships = await login(email, password);
      showToast('Signed in to FestPilot.', 'green');
      navigate(destinationForMemberships(nextMemberships), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid college email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const nextMemberships = await signup(email, fullName, password);
      showToast('Organiser account created.', 'green');
      navigate(destinationForMemberships(nextMemberships), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to create account. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid college email address.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(email);
      setResetRequested(true);
      setResetDone(false);
      if (res.devResetToken) {
        setResetToken(res.devResetToken);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not send reset link.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetToken.trim()) {
      setError('Enter your reset token.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await confirmPasswordReset(resetToken, newPassword);
      setResetDone(true);
      setPassword('');
      setNewPassword('');
      showToast('Password updated. Sign in with your new password.', 'green');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not reset password.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoSignIn = async (demoEmail: string, demoPassword: string, label: string) => {
    if (submitting) return;
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setSubmitting(true);
    try {
      const nextMemberships = await login(demoEmail, demoPassword);
      showToast(`Signed in (${label}).`, 'green');
      navigate(destinationForMemberships(nextMemberships), { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in with demo account. Ensure API server and seed ran.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
        <div className="w-full max-w-[400px] rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <div className="flex items-center justify-center gap-2.5">
            <span className="h-5 w-5 rounded-[4px] bg-[#1F4FD8]" aria-hidden="true" />
            <span className="text-[18px] font-semibold tracking-[-0.01em] text-[#111827]">
              FestPilot
            </span>
          </div>
          <p className="mt-4 text-[13px] text-[#6B7280]">Checking session…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
      <div className="w-full max-w-[400px] rounded-[6px] border border-[#E5E7EB] bg-white p-8">
        <div className="flex items-center gap-2.5">
          <span className="h-5 w-5 rounded-[4px] bg-[#1F4FD8]" aria-hidden="true" />
          <span className="text-[18px] font-semibold tracking-[-0.01em] text-[#111827]">
            FestPilot
          </span>
        </div>

        {status === 'authenticated' && user ? (
          <div className="mt-5 space-y-4">
            <div>
              <h1 className="text-[20px] font-semibold leading-7 text-[#111827]">
                Signed in
              </h1>
              <p className="mt-1 text-[13px] text-[#4B5563]">
                Active account: <strong className="text-[#111827]">{user.fullName}</strong> (
                {user.email}) · Role:{' '}
                <span className="capitalize font-medium text-[#111827]">
                  {activeRole ?? 'organiser'}
                </span>
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => navigate(destinationForMemberships(memberships))}
                className="h-10 w-full rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8]"
              >
                Continue to FestPilot
              </button>
              <button
                type="button"
                onClick={() => {
                  void logout().then(() => {
                    setError(null);
                    setPassword('');
                    showToast('Signed out.', 'neutral');
                  });
                }}
                className="h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white text-[14px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Sign out / switch account
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 className="mt-5 text-[20px] font-semibold leading-7 text-[#111827]">
              {mode === 'forgot'
                ? 'Reset password'
                : mode === 'signup'
                ? 'Create organiser account'
                : 'Sign in'}
            </h1>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] font-medium text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            )}

            {mode === 'forgot' ? (
              <div className="mt-4 space-y-4">
                {resetDone ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-2 rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-[13px] text-[#166534]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>Password updated. You can sign in now.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setResetRequested(false);
                        setResetDone(false);
                        setError(null);
                      }}
                      className="h-10 w-full rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8]"
                    >
                      Back to sign in
                    </button>
                  </div>
                ) : !resetRequested ? (
                  <form onSubmit={handleResetRequest} className="space-y-4" noValidate>
                    <div>
                      <label htmlFor="reset-email" className="block text-[13px] font-medium text-[#111827]">
                        College email
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        placeholder="aarav.sharma@college.edu"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError(null);
                        }}
                        className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="h-10 flex-1 rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                      >
                        {submitting ? 'Sending…' : 'Send reset link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signin');
                          setError(null);
                        }}
                        className="h-10 flex-1 rounded-[6px] border border-[#D1D5DB] bg-white text-[14px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        Back
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleResetConfirm} className="space-y-4" noValidate>
                    <div className="rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-[13px] text-[#166534]">
                      Reset token generated for {email}.
                    </div>
                    <div>
                      <label htmlFor="reset-token" className="block text-[13px] font-medium text-[#111827]">
                        Reset token
                      </label>
                      <input
                        id="reset-token"
                        type="text"
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 font-mono text-[12px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-password" className="block text-[13px] font-medium text-[#111827]">
                        New password (min 8 chars)
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="h-10 flex-1 rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                      >
                        {submitting ? 'Updating…' : 'Set password'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signin');
                          setResetRequested(false);
                          setError(null);
                        }}
                        className="h-10 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[14px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : mode === 'signup' ? (
              <form onSubmit={handleSignUp} className="mt-4 space-y-4" noValidate>
                <div>
                  <label htmlFor="signup-name" className="block text-[13px] font-medium text-[#111827]">
                    Full name
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    placeholder="e.g. Aarav Sharma"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (error) setError(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="signup-email" className="block text-[13px] font-medium text-[#111827]">
                    College email
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@college.edu"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="signup-password" className="block text-[13px] font-medium text-[#111827]">
                    Password (min 8 chars)
                  </label>
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 w-full rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                >
                  {submitting ? 'Creating account…' : 'Create account'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignIn} className="mt-4 space-y-4" noValidate>
                <div>
                  <label htmlFor="email" className="block text-[13px] font-medium text-[#111827]">
                    College email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="aarav.sharma@college.edu"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="password" className="block text-[13px] font-medium text-[#111827]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                        setResetRequested(false);
                        setResetDone(false);
                      }}
                      className="text-[13px] font-medium text-[#1F4FD8] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      className={`h-10 w-full rounded-[6px] border bg-white pl-3 pr-10 text-[14px] text-[#111827] focus:outline-none ${
                        error ? 'border-[#DC2626] focus:border-[#DC2626]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#6B7280] hover:text-[#111827]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 w-full rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                >
                  {submitting ? 'Signing in…' : 'Sign in'}
                </button>

                <div className="border-t border-[#E5E7EB] pt-4">
                  <div className="text-[12px] font-medium text-[#4B5563]">
                    Quick demo sign-in
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          void handleDemoSignIn(acc.email, acc.password, acc.buttonLabel)
                        }
                        className="flex min-h-[44px] flex-col items-start justify-center rounded-[6px] border border-[#D1D5DB] bg-[#F7F8FA] px-3 py-2 text-left transition-colors hover:border-[#1F4FD8] hover:bg-[#EEF2FF] disabled:opacity-60"
                      >
                        <span className="text-[13px] font-medium text-[#111827]">
                          {acc.buttonLabel}
                        </span>
                        <span className="text-[11px] text-[#4B5563]">{acc.detail}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            )}

            <div className="mt-6 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-4 text-[12px]">
              <span className="text-[#6B7280]">
                {mode === 'signup' ? 'Already have an account?' : 'New organiser?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'signup' ? 'signin' : 'signup');
                  setError(null);
                }}
                className="font-medium text-[#1F4FD8] hover:underline"
              >
                {mode === 'signup' ? 'Sign in' : 'Create account'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
