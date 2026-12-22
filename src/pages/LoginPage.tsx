import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useFest } from '../state/FestContext';

export function LoginPage() {
  const { state, signIn, showToast } = useFest();
  const navigate = useNavigate();

  const [email, setEmail] = useState(state.userEmail || 'aarav.sharma@college.edu');
  const [password, setPassword] = useState('••••••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>('Error: Incorrect email or password. Try again.');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setError('Error: Enter a valid college email address.');
      return;
    }
    if (!password.trim() || password === 'wrong' || password.length < 4) {
      setError('Error: Incorrect email or password. Try again.');
      return;
    }
    setError(null);
    signIn(email);
    showToast('Signed in to FestPilot.', 'green');
    navigate('/');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
      <div className="w-full max-w-[400px] rounded-[6px] border border-[#E5E7EB] bg-white p-8">
        {/* Product name only, no banner */}
        <div className="flex items-center gap-2.5">
          <span className="h-5 w-5 rounded-[4px] bg-[#1F4FD8]" aria-hidden="true" />
          <span className="text-[18px] font-semibold tracking-[-0.01em] text-[#111827]">
            FestPilot
          </span>
        </div>

        <h1 className="mt-5 text-[20px] font-semibold leading-7 text-[#111827]">
          {forgotOpen ? 'Reset password' : 'Sign in'}
        </h1>

        {forgotOpen ? (
          <div className="mt-4 space-y-4">
            {resetSent ? (
              <div className="rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-[13px] text-[#166534]">
                Sent: Reset link sent to {email}.
              </div>
            ) : (
              <div>
                <label htmlFor="reset-email" className="block text-[13px] font-medium text-[#111827]">
                  College email
                </label>
                <input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                />
              </div>
            )}
            <div className="flex gap-2">
              {!resetSent && (
                <button
                  type="button"
                  onClick={() => setResetSent(true)}
                  className="h-10 flex-1 rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8]"
                >
                  Send reset link
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setForgotOpen(false);
                  setResetSent(false);
                }}
                className="h-10 flex-1 rounded-[6px] border border-[#D1D5DB] bg-white text-[14px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Back to sign in
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] font-medium text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-[13px] font-medium text-[#111827]">
                College email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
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
                  onClick={() => setForgotOpen(true)}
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
              className="h-10 w-full rounded-[6px] bg-[#1F4FD8] text-[14px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Sign in
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-[#E5E7EB] pt-4">
          <p className="text-[12px] text-[#6B7280]">Use your college account to continue.</p>
        </div>
      </div>
    </div>
  );
}
