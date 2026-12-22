import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { MemberRole } from '../data/authApi';
import { useAuth } from '../state/AuthContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, error, refreshSession } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
        <div className="w-full max-w-[360px] rounded-[6px] border border-[#E5E7EB] bg-white p-6 text-center">
          <div className="mx-auto flex items-center justify-center gap-2">
            <span className="h-4 w-4 rounded-[3px] bg-[#1F4FD8]" aria-hidden="true" />
            <span className="text-[16px] font-semibold text-[#111827]">FestPilot</span>
          </div>
          <p className="mt-3 text-[13px] text-[#6B7280]">Checking your session…</p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
        <div className="w-full max-w-[400px] rounded-[6px] border border-[#FECACA] bg-white p-6">
          <h1 className="text-[16px] font-semibold text-[#111827]">Connection issue</h1>
          <p className="mt-2 text-[13px] text-[#B91C1C]">
            {error || 'Unable to reach the FestPilot server.'}
          </p>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: MemberRole[];
  children: ReactNode;
}) {
  const { activeRole, user, logout } = useAuth();
  const navigate = useNavigate();

  if (!activeRole) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(activeRole)) {
    // Volunteers attempting to visit any organiser screen are routed strictly to /volunteer
    if (activeRole === 'volunteer') {
      return <Navigate to="/volunteer" replace />;
    }

    // Organiser opening /volunteer gets an explicit role notice instead of querying volunteer-only APIs
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
        <div className="w-full max-w-[420px] rounded-[6px] border border-[#E5E7EB] bg-white p-6">
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-[3px] bg-[#1F4FD8]" aria-hidden="true" />
            <span className="text-[16px] font-semibold text-[#111827]">FestPilot</span>
          </div>
          <h1 className="mt-4 text-[18px] font-semibold text-[#111827]">
            Volunteer account required
          </h1>
          <p className="mt-1.5 text-[13px] leading-5 text-[#4B5563]">
            You are signed in as <strong className="text-[#111827]">{user?.email}</strong>{' '}
            (organiser). The Volunteer mobile view only shows shifts assigned to a linked volunteer
            account.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-9 flex-1 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Back to dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                void logout().then(() => navigate('/login'));
              }}
              className="h-9 flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Switch account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

