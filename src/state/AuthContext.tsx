import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { ApiError } from '../data/apiClient';
import {
  fetchCurrentSession,
  loginWithEmail,
  logoutSession,
  signupOrganiser,
  type AuthUser,
  type FestMembership,
  type MemberRole,
} from '../data/authApi';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

interface AuthContextValue {
  status: AuthStatus;
  error: string | null;
  user: AuthUser | null;
  memberships: FestMembership[];
  activeFestId: string | null;
  activeRole: MemberRole | null;
  setActiveFestId: (festId: string) => void;
  refreshSession: () => Promise<void>;
  login: (email: string, password: string) => Promise<FestMembership[]>;
  signup: (email: string, fullName: string, password: string) => Promise<FestMembership[]>;
  logout: () => Promise<void>;
}

const ACTIVE_FEST_STORAGE_KEY = 'festpilot_active_fest_id';

const AuthContext = createContext<AuthContextValue | null>(null);

function pickActiveMembership(
  memberships: FestMembership[],
  preferredFestId: string | null
): FestMembership | null {
  if (memberships.length === 0) return null;
  if (preferredFestId) {
    const found = memberships.find((m) => m.festId === preferredFestId);
    if (found) return found;
  }
  return memberships[0];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<FestMembership[]>([]);
  const [preferredFestId, setPreferredFestId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ACTIVE_FEST_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const applySession = useCallback(
    (nextUser: AuthUser, nextMemberships: FestMembership[]) => {
      setUser(nextUser);
      setMemberships(nextMemberships);
      setError(null);
      setStatus('authenticated');
      const active = pickActiveMembership(nextMemberships, preferredFestId);
      if (active) {
        setPreferredFestId(active.festId);
        try {
          sessionStorage.setItem(ACTIVE_FEST_STORAGE_KEY, active.festId);
        } catch {
          // ignore
        }
      }
    },
    [preferredFestId]
  );

  const refreshSession = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const session = await fetchCurrentSession();
      applySession(session.user, session.memberships);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setMemberships([]);
        setStatus('unauthenticated');
        return;
      }
      setUser(null);
      setMemberships([]);
      setError(
        err instanceof Error ? err.message : 'Could not verify your sign-in session.'
      );
      setStatus('error');
    }
  }, [applySession]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const setActiveFestId = useCallback((festId: string) => {
    setPreferredFestId(festId);
    try {
      sessionStorage.setItem(ACTIVE_FEST_STORAGE_KEY, festId);
    } catch {
      // ignore
    }
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await loginWithEmail(email, password);
      applySession(session.user, session.memberships);
      return session.memberships;
    },
    [applySession]
  );

  const signup = useCallback(
    async (email: string, fullName: string, password: string) => {
      const session = await signupOrganiser(email, fullName, password);
      applySession(session.user, session.memberships);
      return session.memberships;
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      setUser(null);
      setMemberships([]);
      setPreferredFestId(null);
      setError(null);
      setStatus('unauthenticated');
      try {
        sessionStorage.removeItem(ACTIVE_FEST_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  }, []);

  const activeMembership = pickActiveMembership(memberships, preferredFestId);
  // A freshly signed-up user with 0 fest memberships yet is onboarding as an organiser
  const activeRole: MemberRole | null =
    status === 'authenticated'
      ? activeMembership?.role ?? 'organiser'
      : null;

  return (
    <AuthContext.Provider
      value={{
        status,
        error,
        user,
        memberships,
        activeFestId: activeMembership?.festId ?? null,
        activeRole,
        setActiveFestId,
        refreshSession,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

