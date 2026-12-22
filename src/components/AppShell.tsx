import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  FlaskConical,
  LayoutGrid,
  Map,
  MessageSquare,
  RefreshCw,
  Settings,
  Smartphone,
  Store,
  User,
  Users,
  Wallet,
} from 'lucide-react';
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
  const { state, chatOpen, setChatOpen } = useFest();
  const location = useLocation();
  const isSetupActive = location.pathname.startsWith('/setup');

  const watchAlertCount =
    state.vendors.filter((v) => v.status === 'Overdue').length +
    state.tasks.filter((t) => t.status === 'Overdue').length +
    state.approvals.filter((a) => a.status === 'Overdue').length +
    state.incidents.filter((i) => i.status === 'Open').length;

  return (
    <div className="flex min-h-screen bg-[#F7F8FA] text-[#111827]">
      {/* Fixed Left Sidebar (240px) */}
      <aside className="sticky top-0 flex h-screen w-[240px] shrink-0 flex-col border-r border-[#E5E7EB] bg-white">
        {/* Brand */}
        <div className="flex h-[56px] items-center gap-2.5 px-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="h-[18px] w-[18px] rounded-[4px] bg-[#1F4FD8]" aria-hidden="true" />
            <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#111827]">
              FestPilot
            </span>
          </Link>
        </div>

        {/* Active Fest Card */}
        <div className="px-3 pb-3">
          <div className="rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2.5">
            <div className="truncate text-[14px] font-semibold text-[#111827]">
              {state.festDetails.name}
            </div>
            <div className="mt-0.5 truncate text-[12px] text-[#6B7280] tabular-nums">
              {formatFestDateRange(state.festDetails.startDate, state.festDetails.endDate)} ·{' '}
              {formatINRPlain(state.festDetails.expectedCrowd)} students
            </div>
          </div>
        </div>

        {/* Primary Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-1" aria-label="Main navigation">
          <ul className="space-y-0.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium transition-colors ${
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
                className={`flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium transition-colors ${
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
                className="flex items-center gap-2.5 rounded-[6px] px-3 py-2 text-[14px] font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                <Smartphone className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Volunteer view</span>
              </Link>
            </li>
          </ul>
        </nav>

        {/* Bottom User Row */}
        <div className="border-t border-[#E5E7EB] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <Link
              to="/login"
              className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-[#374151] hover:text-[#111827]"
              title="Sign out / switch account"
            >
              <User className="h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
              <span className="truncate">{state.userName}</span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[56px] shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-6">
          <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-[#111827]">
            {title}
          </h1>
          <div className="flex items-center gap-3">
            {headerRight}
            <button
              type="button"
              onClick={() => setChatOpen(!chatOpen)}
              className={`inline-flex h-9 items-center gap-2 rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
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

        <main className={fullBleed ? 'flex-1' : 'flex-1 p-6'}>{children}</main>
      </div>
      <AgentChatDrawer />
    </div>
  );
}
