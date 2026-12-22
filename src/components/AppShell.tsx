import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  FlaskConical,
  LayoutGrid,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  RefreshCw,
  Settings,
  Smartphone,
  Store,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import { formatFestDateRange, formatINRPlain } from '../utils/format';
import { AgentChatDrawer } from './AgentChatDrawer';

interface AppShellProps {
  title: string;
  headerRight?: ReactNode;
  children: ReactNode;
  fullBleed?: boolean;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutGrid, end: true },
  { to: '/budget', label: 'Budget', icon: Wallet },
  { to: '/campus-map', label: 'Campus map', icon: Map },
  { to: '/schedule', label: 'Schedule', icon: Calendar },
  { to: '/vendors', label: 'Vendors', icon: Store },
  { to: '/volunteers', label: 'Volunteers', icon: Users },
  { to: '/risks', label: 'Risks', icon: AlertTriangle },
  { to: '/what-if', label: 'What if', icon: FlaskConical },
  { to: '/agent', label: 'Re-plan', icon: RefreshCw },
];

export function AppShell({ title, headerRight, children, fullBleed = false }: AppShellProps) {
  const { user, activeFestId, logout } = useAuth();
  const { state, chatOpen, setChatOpen, showToast } = useFest();
  const location = useLocation();
  const navigate = useNavigate();
  const isSetupActive = location.pathname.startsWith('/setup');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const watchAlertCount =
    state.vendors.filter((v) => v.status === 'Overdue').length +
    state.tasks.filter((t) => t.status === 'Overdue').length +
    state.approvals.filter((a) => a.status === 'Overdue').length +
    state.incidents.filter((i) => i.status === 'Open').length +
    state.sponsors.filter((s) => s.status === 'Withdrawn').length;

  const sidebarContent = (
    <>
      <div className="flex h-[56px] items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="h-[18px] w-[18px] rounded-[4px] bg-[#1F4FD8]" aria-hidden="true" />
          <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#111827]">
            FestPilot
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="flex h-11 w-11 items-center justify-center rounded-[6px] text-[#4B5563] hover:bg-[#F3F4F6] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <div className="rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2.5">
          <div className="truncate text-[14px] font-semibold text-[#111827]">
            {activeFestId ? state.festDetails.name : 'No fest created yet'}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-[#4B5563] tabular-nums">
            {activeFestId ? (
              <>
                {formatFestDateRange(state.festDetails.startDate, state.festDetails.endDate)} ·{' '}
                {formatINRPlain(state.festDetails.expectedCrowd)} students
              </>
            ) : (
              'Complete Step 1 setup'
            )}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-1" aria-label="Main navigation">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium transition-colors lg:min-h-[38px] ${
                    isActive
                      ? 'bg-[#EEF2FF] text-[#1F4FD8]'
                      : 'text-[#374151] hover:bg-[#F3F4F6] hover:text-[#111827]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="my-3 h-px bg-[#E5E7EB]" />

        <ul className="space-y-0.5">
          <li>
            <Link
              to="/setup/details"
              className={`flex min-h-[44px] items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium transition-colors lg:min-h-[38px] ${
                isSetupActive
                  ? 'bg-[#EEF2FF] text-[#1F4FD8]'
                  : 'text-[#374151] hover:bg-[#F3F4F6] hover:text-[#111827]'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Setup</span>
            </Link>
          </li>
          <li>
            <Link
              to="/volunteer"
              className="flex min-h-[44px] items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] lg:min-h-[38px]"
            >
              <Smartphone className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Volunteer view</span>
            </Link>
          </li>
        </ul>
      </nav>

      <div className="border-t border-[#E5E7EB] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/login"
            className="flex min-w-0 min-h-[36px] flex-1 items-center gap-2 text-[13px] font-medium text-[#374151] hover:text-[#111827]"
            title="Account details"
          >
            <User className="h-4 w-4 shrink-0 text-[#4B5563]" strokeWidth={1.75} />
            <span className="truncate">{user?.fullName || state.userName}</span>
          </Link>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => {
              void logout().then(() => {
                showToast('Signed out.', 'neutral');
                navigate('/login');
              });
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FA] text-[#111827]">
      {/* Desktop Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 flex-col border-r border-[#E5E7EB] bg-white lg:flex">
        {sidebarContent}
      </aside>

      {/* Mobile Collapsible Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[264px] flex-col border-r border-[#E5E7EB] bg-white">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-[56px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-4 py-2 lg:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-11 w-11 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F3F4F6] lg:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={1.75} />
            </button>
            <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#111827] sm:text-[24px]">
              {title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {headerRight}
            <button
              type="button"
              onClick={() => setChatOpen(!chatOpen)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border px-3 text-[13px] font-medium transition-colors sm:min-h-[38px] ${
                chatOpen
                  ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                  : 'border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F3F4F6]'
              }`}
            >
              <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
              <span>Ask AI</span>
              {watchAlertCount > 0 && (
                <span className="rounded-[4px] bg-[#FEF2F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                  {watchAlertCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className={fullBleed ? 'flex-1' : 'flex-1 p-4 sm:p-6'}>{children}</main>
      </div>
      <AgentChatDrawer />
    </div>
  );
}
