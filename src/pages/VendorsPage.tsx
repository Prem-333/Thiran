import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  createVendorApi,
  fetchVendorsApi,
  sendVendorRequestApi,
  updateVendorDraftApi,
  updateVendorStatusApi,
} from '../data/vendorsRisksApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { StatusTone, VendorItem, VendorStatus } from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

const TEXT_SIZE_KEY = 'festpilot_vendors_large_text';

const STATUS_META: Record<VendorStatus, { label: string; tone: StatusTone; note: string }> = {
  Overdue: { label: 'Past deadline', tone: 'red', note: 'Needs follow-up right away' },
  Pending: { label: 'Waiting to ask', tone: 'amber', note: 'Not requested yet' },
  Quoted: { label: 'Quote received', tone: 'amber', note: 'Waiting for approval' },
  Partial: { label: 'Partly paid', tone: 'amber', note: 'Advance paid, balance left' },
  Confirmed: { label: 'Confirmed', tone: 'green', note: 'Booked and ready' },
  Paid: { label: 'Paid in full', tone: 'green', note: 'All settled' },
};

const ALL_STATUSES: VendorStatus[] = [
  'Overdue',
  'Pending',
  'Quoted',
  'Partial',
  'Confirmed',
  'Paid',
];

export function VendorsPage() {
  const { activeFestId } = useAuth();
  const { state, syncVendors, showToast } = useFest();

  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [largeText, setLargeText] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TEXT_SIZE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [query, setQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | VendorStatus>('all');
  const [drawerVendorId, setDrawerVendorId] = useState<string | null>(null);
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const [newVendor, setNewVendor] = useState({
    name: '',
    service: 'Logistics',
    quote: 50000,
    status: 'Pending' as VendorStatus,
    deadline: '15 Jan 2027',
    backupVendor: '',
    backupPhone: '+91 ',
    contactPerson: '',
    phone: '+91 ',
    email: '',
  });

  useEffect(() => {
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(largeText));
    } catch {
      // Ignore storage restrictions
    }
  }, [largeText]);

  const loadVendors = useCallback(
    async (festId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchVendorsApi(festId);
        setVendors(res.vendors);
        syncVendors(res.vendors);
        setDrawerVendorId((prev) =>
          prev && res.vendors.some((v) => v.id === prev) ? prev : res.vendors[0]?.id ?? null
        );
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load vendors.');
      } finally {
        setLoading(false);
      }
    },
    [syncVendors]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadVendors(activeFestId);
  }, [activeFestId, loadVendors]);

  const selected = vendors.find((v) => v.id === drawerVendorId) ?? null;

  useEffect(() => {
    if (selected) {
      setDraftSubject(selected.draftSubject);
      setDraftBody(selected.draftBody);
    }
  }, [selected?.id, selected?.draftSubject, selected?.draftBody]);

  // Comfortable typography scale (clear by default, extra large when toggled)
  const t = largeText
    ? {
        heading: 'text-[18px]',
        body: 'text-[16px] leading-6',
        sub: 'text-[14px] leading-5',
        kpiValue: 'text-[28px] leading-9',
        input: 'min-h-[44px] text-[15px]',
        btn: 'min-h-[42px] px-4 text-[14px]',
      }
    : {
        heading: 'text-[16px]',
        body: 'text-[15px] leading-6',
        sub: 'text-[13px] leading-5',
        kpiValue: 'text-[24px] leading-8',
        input: 'min-h-[40px] text-[14px]',
        btn: 'min-h-[38px] px-3.5 text-[13px]',
      };

  const services = useMemo(
    () => Array.from(new Set(vendors.map((v) => v.service))).sort(),
    [vendors]
  );

  const metrics = useMemo(() => {
    let confirmed = 0;
    let pending = 0;
    let overdue = 0;
    let totalQuoted = 0;
    let committedQuoted = 0;

    for (const v of vendors) {
      totalQuoted += v.quote;
      if (v.status === 'Confirmed' || v.status === 'Paid') {
        confirmed += 1;
        committedQuoted += v.quote;
      } else if (v.status === 'Overdue') {
        overdue += 1;
      } else {
        pending += 1;
      }
    }

    const overdueList = vendors.filter((v) => v.status === 'Overdue');
    const confirmedPct = vendors.length > 0 ? Math.round((confirmed / vendors.length) * 100) : 0;

    return {
      confirmed,
      pending,
      overdue,
      overdueList,
      totalQuoted,
      committedQuoted,
      confirmedPct,
    };
  }, [vendors]);

  const hasFilters =
    query.trim().length > 0 || serviceFilter !== 'all' || statusFilter !== 'all';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vendors.filter((v) => {
      if (serviceFilter !== 'all' && v.service !== serviceFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (
        q &&
        !v.name.toLowerCase().includes(q) &&
        !v.service.toLowerCase().includes(q) &&
        !v.contactPerson.toLowerCase().includes(q) &&
        !v.backupVendor.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [vendors, query, serviceFilter, statusFilter]);

  const clearFilters = () => {
    setQuery('');
    setServiceFilter('all');
    setStatusFilter('all');
  };

  const persistDraftIfDirty = async () => {
    if (!activeFestId || !selected) return;
    if (draftSubject === selected.draftSubject && draftBody === selected.draftBody) return;
    try {
      const res = await updateVendorDraftApi(activeFestId, selected.id, draftSubject, draftBody);
      setVendors(res.vendors);
      syncVendors(res.vendors);
    } catch {
      // Surface errors on explicit Send
    }
  };

  const handleCopyDraft = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${draftSubject}\n\n${draftBody}`);
      showToast('Message copied.', 'green');
    } catch {
      showToast('Message is ready to copy.', 'neutral');
    }
  };

  const handleCopyPhone = async (label: string, phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(label);
      showToast('Phone number copied.', 'green');
      window.setTimeout(() => setCopiedPhone(null), 2000);
    } catch {
      showToast(`Phone: ${phone}`, 'neutral');
    }
  };

  const handleStatusChange = async (id: string, status: VendorStatus) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const res = await updateVendorStatusApi(activeFestId, id, status);
      setVendors(res.vendors);
      syncVendors(res.vendors);
      showToast(
        `Vendor marked as "${STATUS_META[status].label}".`,
        status === 'Overdue' ? 'red' : 'green'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update vendor status.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleSendRequest = async () => {
    if (!activeFestId || !selected || busy) return;
    setBusy(true);
    try {
      if (draftSubject !== selected.draftSubject || draftBody !== selected.draftBody) {
        await updateVendorDraftApi(activeFestId, selected.id, draftSubject, draftBody);
      }
      const res = await sendVendorRequestApi(activeFestId, selected.id);
      setVendors(res.vendors);
      syncVendors(res.vendors);
      showToast('Quote request sent.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send request.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleAddVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newVendor.name.trim();
    if (!activeFestId || busy || !name) return;
    setBusy(true);
    try {
      const res = await createVendorApi(activeFestId, {
        name,
        service: newVendor.service.trim() || 'Logistics',
        quote: newVendor.quote,
        status: newVendor.status,
        deadline: newVendor.deadline.trim() || 'TBD',
        backupVendor: newVendor.backupVendor.trim() || 'TBD',
        backupPhone: newVendor.backupPhone.trim() || '+91 98200 00000',
        contactPerson: newVendor.contactPerson.trim() || 'Vendor Desk',
        phone: newVendor.phone.trim() || '+91 98200 00000',
        email: newVendor.email.trim() || 'contact@vendor.in',
        draftSubject: `Quote request: ${state.festDetails.name} ${newVendor.service.trim() || 'services'}`,
        draftBody: `Hi ${newVendor.contactPerson.trim() || 'team'}, please share an itemized quote for ${state.festDetails.name} within ${formatINR(newVendor.quote)} incl. GST.`,
      });
      setVendors(res.vendors);
      syncVendors(res.vendors);
      setAddOpen(false);
      setNewVendor({
        name: '',
        service: 'Logistics',
        quote: 50000,
        status: 'Pending',
        deadline: '15 Jan 2027',
        backupVendor: '',
        backupPhone: '+91 ',
        contactPerson: '',
        phone: '+91 ',
        email: '',
      });
      showToast('Vendor added.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add vendor.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title="Vendors"
      fullBleed
      headerRight={
        <>
          <span className="hidden text-[13px] text-[#4B5563] tabular-nums md:inline">
            Today: {APP_TODAY_LABEL}
          </span>
          <button
            type="button"
            onClick={() => setLargeText((prev) => !prev)}
            aria-pressed={largeText}
            className={`inline-flex min-h-[38px] items-center rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
              largeText
                ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
            }`}
          >
            {largeText ? 'Text size: Large' : 'Larger text'}
          </button>
          <button
            type="button"
            disabled={!activeFestId || loading}
            onClick={() => setAddOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-4 text-[14px] font-semibold text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2.25} />
            Add vendor
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="p-6">
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
            <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Complete Step 1 (Fest details) before adding vendors.
            </p>
            <Link
              to="/setup/details"
              className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Go to Fest Setup
            </Link>
          </div>
        </div>
      ) : loading ? (
        <div className="p-6">
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
            Loading vendors…
          </div>
        </div>
      ) : loadError ? (
        <div className="p-6">
          <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
            <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadVendors(activeFestId)}
              className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Retry
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-h-[calc(100vh-56px)] flex-col xl:flex-row">
          {/* Main list pane */}
          <div className="min-w-0 flex-1 space-y-5 p-6">
            <p className={`${t.sub} text-[#374151]`}>
              Here are all the suppliers for your event. Select any vendor to see phone numbers,
              backup options, or send a message.
            </p>

            {/* 4 Clear Summary Cards */}
            <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[8px] border border-[#D1D5DB] bg-white p-4">
                <div className={`flex items-center gap-1.5 font-medium text-[#374151] ${t.sub}`}>
                  <Wallet className="h-4 w-4 text-[#1F4FD8]" />
                  Total quoted cost
                </div>
                <div className={`mt-1.5 font-semibold text-[#111827] tabular-nums ${t.kpiValue}`}>
                  {formatINR(metrics.totalQuoted)}
                </div>
                <div className={`mt-1 text-[#4B5563] tabular-nums ${t.sub}`}>
                  Across {vendors.length} vendors
                </div>
              </div>

              <div className="rounded-[8px] border border-[#D1D5DB] bg-white p-4">
                <div className={`flex items-center gap-1.5 font-medium text-[#374151] ${t.sub}`}>
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                  Confirmed or paid
                </div>
                <div className={`mt-1.5 font-semibold text-[#111827] tabular-nums ${t.kpiValue}`}>
                  {metrics.confirmed} of {vendors.length}
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full rounded-full bg-[#16A34A] transition-all"
                    style={{ width: `${metrics.confirmedPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-[8px] border border-[#D1D5DB] bg-white p-4">
                <div className={`flex items-center gap-1.5 font-medium text-[#374151] ${t.sub}`}>
                  <Clock className="h-4 w-4 text-[#D97706]" />
                  Waiting or in progress
                </div>
                <div className={`mt-1.5 font-semibold text-[#111827] tabular-nums ${t.kpiValue}`}>
                  {metrics.pending}
                </div>
                <div className={`mt-1 text-[#4B5563] ${t.sub}`}>
                  Waiting for quotes or balance
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter(statusFilter === 'Overdue' ? 'all' : 'Overdue')
                }
                className={`rounded-[8px] border p-4 text-left transition-colors ${
                  metrics.overdue > 0
                    ? 'border-[#FCA5A5] bg-[#FEF2F2] hover:border-[#DC2626]'
                    : 'border-[#BBF7D0] bg-[#F0FDF4] hover:border-[#16A34A]'
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 font-medium ${t.sub} ${
                    metrics.overdue > 0 ? 'text-[#991B1B]' : 'text-[#166534]'
                  }`}
                >
                  <AlertCircle className="h-4 w-4" />
                  Needs attention
                </div>
                <div
                  className={`mt-1.5 font-semibold tabular-nums ${t.kpiValue} ${
                    metrics.overdue > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                  }`}
                >
                  {metrics.overdue} past deadline
                </div>
                <div
                  className={`mt-1 font-medium ${t.sub} ${
                    metrics.overdue > 0 ? 'text-[#991B1B]' : 'text-[#166534]'
                  }`}
                >
                  {metrics.overdue > 0
                    ? statusFilter === 'Overdue'
                      ? 'Showing overdue vendors'
                      : 'Click to view only overdue'
                    : 'All deadlines on track'}
                </div>
              </button>
            </section>

            {/* Plain-English Overdue Warning Banner */}
            {metrics.overdueList.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#FCA5A5] border-l-4 border-l-[#DC2626] bg-[#FEF2F2] px-4 py-3.5">
                <div className={`flex items-start gap-3 ${t.sub}`}>
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
                  <div>
                    <div className="font-semibold text-[#991B1B]">
                      {metrics.overdueList[0].name} missed their reply deadline (
                      {metrics.overdueList[0].deadline})
                    </div>
                    <p className="mt-0.5 text-[#7F1D1D]">
                      Service: {metrics.overdueList[0].service}. Backup option:{' '}
                      <strong>{metrics.overdueList[0].backupVendor}</strong> (
                      {metrics.overdueList[0].backupPhone}).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerVendorId(metrics.overdueList[0].id)}
                  className={`shrink-0 rounded-[6px] bg-[#DC2626] font-semibold text-white hover:bg-[#B91C1C] ${t.btn}`}
                >
                  Open vendor details
                </button>
              </div>
            )}

            {/* Simple Filter Bar */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-[8px] border border-[#D1D5DB] bg-white px-4 py-3">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="search"
                  placeholder="Search by vendor, service, or person..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search vendors"
                  className={`w-full rounded-[6px] border border-[#D1D5DB] bg-[#F9FAFB] pl-9 pr-3 text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:bg-white focus:outline-none ${t.input}`}
                />
              </div>

              <select
                aria-label="Filter by service"
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value)}
                className={`min-w-[165px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[#111827] ${t.input}`}
              >
                <option value="all">All services</option>
                {services.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | VendorStatus)}
                className={`min-w-[165px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[#111827] ${t.input}`}
              >
                <option value="all">All statuses</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`inline-flex items-center gap-1 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#374151] hover:bg-[#F3F4F6] ${t.btn}`}
                >
                  <X className="h-4 w-4" />
                  Clear
                </button>
              )}
            </div>

            {/* Spacious, Easy-to-Read Vendor Cards */}
            {filtered.length === 0 ? (
              <div className="rounded-[8px] border border-[#D1D5DB] bg-white px-5 py-12 text-center">
                <Store className="mx-auto h-8 w-8 text-[#9CA3AF]" />
                <p className={`mt-2 font-medium text-[#111827] ${t.body}`}>
                  {vendors.length === 0
                    ? 'No vendors added yet.'
                    : 'No vendors match your search.'}
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className={`mt-3 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#1F4FD8] hover:bg-[#F3F4F6] ${t.btn}`}
                  >
                    Show all vendors
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-3">
                {filtered.map((vendor) => {
                  const isSelected = selected?.id === vendor.id;
                  const statusInfo = STATUS_META[vendor.status];
                  return (
                    <li
                      key={vendor.id}
                      className={`rounded-[8px] border p-4 transition-colors ${
                        isSelected
                          ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]/50'
                          : vendor.status === 'Overdue'
                            ? 'border-[#FCA5A5] bg-[#FEF2F2]/40 hover:border-[#DC2626]'
                            : 'border-[#D1D5DB] bg-white hover:border-[#9CA3AF]'
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className={`font-semibold text-[#111827] ${t.heading}`}>
                              {vendor.name}
                            </h3>
                            <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                          </div>

                          <div className={`grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 ${t.sub}`}>
                            <div className="text-[#374151]">
                              <span className="text-[#6B7280]">Service: </span>
                              <strong className="font-medium text-[#111827]">{vendor.service}</strong>
                            </div>
                            <div className="text-[#374151] tabular-nums">
                              <span className="text-[#6B7280]">Quote: </span>
                              <strong className="font-semibold text-[#111827]">
                                {formatINR(vendor.quote)}
                              </strong>
                            </div>
                            <div className="text-[#374151]">
                              <span className="text-[#6B7280]">Contact: </span>
                              <strong className="font-medium text-[#111827]">
                                {vendor.contactPerson}
                              </strong>{' '}
                              <span className="tabular-nums text-[#4B5563]">({vendor.phone})</span>
                            </div>
                            <div
                              className={`tabular-nums ${
                                vendor.status === 'Overdue'
                                  ? 'font-semibold text-[#B91C1C]'
                                  : 'text-[#374151]'
                              }`}
                            >
                              <span className="font-normal text-[#6B7280]">Reply by: </span>
                              {vendor.deadline}
                            </div>
                          </div>

                          <div className={`text-[#4B5563] ${t.sub}`}>
                            <span className="text-[#6B7280]">Backup vendor: </span>
                            <span className="font-medium text-[#111827]">{vendor.backupVendor}</span>{' '}
                            <span className="tabular-nums">({vendor.backupPhone})</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                          <button
                            type="button"
                            onClick={() => setDrawerVendorId(vendor.id)}
                            className={`rounded-[6px] font-semibold transition-colors ${t.btn} ${
                              isSelected
                                ? 'bg-[#1F4FD8] text-white'
                                : 'border border-[#D1D5DB] bg-white text-[#111827] hover:border-[#1F4FD8] hover:text-[#1F4FD8]'
                            }`}
                          >
                            {isSelected ? 'Selected' : 'View & message'}
                          </button>
                          <a
                            href={`tel:${vendor.phone}`}
                            className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#1F4FD8] hover:bg-[#F3F4F6] ${t.btn}`}
                          >
                            <Phone className="h-4 w-4" />
                            Call
                          </a>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className={`${t.sub} text-[#4B5563] tabular-nums`}>
              Total confirmed/paid so far:{' '}
              <strong className="font-semibold text-[#111827]">
                {formatINR(metrics.committedQuoted)}
              </strong>{' '}
              across {metrics.confirmed} vendors.
            </p>
          </div>

          {/* Docked Right Side Panel */}
          {selected ? (
            <aside className="flex w-full shrink-0 flex-col border-t border-[#D1D5DB] bg-white xl:w-[430px] xl:border-l xl:border-t-0">
              <div className="flex-1 space-y-5 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className={`font-semibold text-[#111827] ${t.heading}`}>{selected.name}</h2>
                    <p className={`mt-0.5 text-[#4B5563] ${t.sub}`}>{selected.service}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerVendorId(null)}
                    aria-label="Close vendor details"
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] border border-[#D1D5DB] px-2.5 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                  >
                    <X className="h-4 w-4" />
                    Close
                  </button>
                </div>

                {/* Quote & Clear Status Selector */}
                <div className="space-y-3 rounded-[8px] border border-[#D1D5DB] bg-[#F9FAFB] p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`font-medium text-[#4B5563] ${t.sub}`}>Estimated quote</span>
                    <span className={`font-bold text-[#111827] tabular-nums ${t.kpiValue}`}>
                      {formatINR(selected.quote)}
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="drawer-vendor-status"
                      className={`block font-medium text-[#374151] ${t.sub}`}
                    >
                      Current status:
                    </label>
                    <select
                      id="drawer-vendor-status"
                      disabled={busy}
                      value={selected.status}
                      onChange={(e) =>
                        void handleStatusChange(selected.id, e.target.value as VendorStatus)
                      }
                      className={`mt-1.5 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 font-medium text-[#111827] focus:border-[#1F4FD8] focus:outline-none disabled:opacity-60 ${t.input}`}
                    >
                      {ALL_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label} — {STATUS_META[s].note}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selected.lastSentAt && (
                    <p className={`text-[#166534] tabular-nums ${t.sub}`}>
                      Last message sent at {selected.lastSentAt}
                    </p>
                  )}
                </div>

                {/* Overdue Backup Helper */}
                {selected.status === 'Overdue' && (
                  <div className="rounded-[8px] border border-[#FCA5A5] bg-[#FEF2F2] p-3.5">
                    <div className={`flex items-center gap-1.5 font-semibold text-[#B91C1C] ${t.sub}`}>
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      Deadline passed ({selected.deadline})
                    </div>
                    <p className={`mt-1 text-[#7F1D1D] ${t.sub}`}>
                      Send the reminder message below, or call your backup vendor{' '}
                      <strong>{selected.backupVendor}</strong>.
                    </p>
                  </div>
                )}

                {/* Big, Clear Contact Cards */}
                <div className="space-y-3">
                  <h3 className={`font-semibold text-[#111827] ${t.sub}`}>Who to contact</h3>

                  {/* Primary Contact */}
                  <div className="rounded-[8px] border border-[#E5E7EB] bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold text-[#111827] ${t.body}`}
                      >
                        <User className="h-4 w-4 text-[#6B7280]" />
                        {selected.contactPerson}
                      </span>
                      <span className="text-[12px] text-[#6B7280]">Main contact</span>
                    </div>
                    <div className={`mt-1 text-[#4B5563] tabular-nums ${t.sub}`}>
                      Phone: {selected.phone}
                    </div>
                    <div className={`truncate text-[#4B5563] ${t.sub}`}>
                      Email: {selected.email}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a
                        href={`tel:${selected.phone}`}
                        className={`inline-flex items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] font-semibold text-white hover:bg-[#1A42B8] ${t.btn}`}
                      >
                        <Phone className="h-4 w-4" />
                        Call now
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyPhone('primary', selected.phone)}
                        className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#111827] hover:bg-[#F3F4F6] ${t.btn}`}
                      >
                        {copiedPhone === 'primary' ? (
                          <Check className="h-4 w-4 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedPhone === 'primary' ? 'Copied' : 'Copy number'}
                      </button>
                    </div>
                  </div>

                  {/* Backup Contact */}
                  <div className="rounded-[8px] border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold text-[#111827] ${t.sub}`}>
                        Backup: {selected.backupVendor}
                      </span>
                      <span className="text-[12px] text-[#6B7280]">In case main cancels</span>
                    </div>
                    <div className={`mt-1 text-[#4B5563] tabular-nums ${t.sub}`}>
                      Phone: {selected.backupPhone}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <a
                        href={`tel:${selected.backupPhone}`}
                        className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#1F4FD8] hover:bg-[#EEF2FF] ${t.btn}`}
                      >
                        <Phone className="h-4 w-4" />
                        Call backup
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyPhone('backup', selected.backupPhone)}
                        className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#374151] hover:bg-[#F3F4F6] ${t.btn}`}
                      >
                        {copiedPhone === 'backup' ? (
                          <Check className="h-4 w-4 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedPhone === 'backup' ? 'Copied' : 'Copy number'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Message Draft */}
                <div className="border-t border-[#E5E7EB] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className={`font-semibold text-[#111827] ${t.sub}`}>Message to vendor</h3>
                    <a
                      href={`mailto:${selected.email}?subject=${encodeURIComponent(draftSubject)}&body=${encodeURIComponent(draftBody)}`}
                      className={`inline-flex items-center gap-1.5 font-medium text-[#1F4FD8] hover:underline ${t.sub}`}
                    >
                      <Mail className="h-4 w-4" />
                      Open in email app
                    </a>
                  </div>

                  <label
                    htmlFor="draft-subject"
                    className={`mt-3 block font-medium text-[#374151] ${t.sub}`}
                  >
                    Subject line
                  </label>
                  <textarea
                    id="draft-subject"
                    rows={2}
                    value={draftSubject}
                    onChange={(e) => setDraftSubject(e.target.value)}
                    onBlur={() => void persistDraftIfDirty()}
                    className={`mt-1 w-full resize-none rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2 text-[#111827] focus:border-[#1F4FD8] focus:outline-none ${t.sub}`}
                  />

                  <label
                    htmlFor="draft-body"
                    className={`mt-3 block font-medium text-[#374151] ${t.sub}`}
                  >
                    Message text
                  </label>
                  <textarea
                    id="draft-body"
                    rows={5}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    onBlur={() => void persistDraftIfDirty()}
                    className={`mt-1 w-full resize-y rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2.5 text-[#111827] focus:border-[#1F4FD8] focus:outline-none ${t.sub}`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#D1D5DB] bg-[#F7F8FA] px-5 py-3.5">
                <button
                  type="button"
                  onClick={() => void handleCopyDraft()}
                  className={`inline-flex items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#111827] hover:bg-[#F3F4F6] ${t.btn}`}
                >
                  <Copy className="h-4 w-4" />
                  Copy message
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendRequest()}
                  className={`inline-flex items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] font-semibold text-white hover:bg-[#1A42B8] disabled:opacity-60 ${t.btn}`}
                >
                  <Send className="h-4 w-4" />
                  {busy ? 'Sending…' : 'Send request'}
                </button>
              </div>
            </aside>
          ) : (
            <aside className="hidden w-[430px] shrink-0 flex-col items-center justify-center border-l border-[#E5E7EB] bg-white p-8 text-center xl:flex">
              <Store className="h-8 w-8 text-[#9CA3AF]" />
              <p className={`mt-2 font-semibold text-[#111827] ${t.body}`}>Select a vendor</p>
              <p className={`mt-1 text-[#4B5563] ${t.sub}`}>
                Click &ldquo;View &amp; message&rdquo; on any vendor card to see phone numbers,
                backup contacts, and send a quote request.
              </p>
            </aside>
          )}
        </div>
      )}

      {/* Add Vendor Modal */}
      <Modal
        open={addOpen}
        title="Add a new vendor"
        onClose={() => setAddOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className={`rounded-[6px] border border-[#D1D5DB] bg-white font-medium text-[#111827] hover:bg-[#F3F4F6] ${t.btn}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-vendor-form"
              disabled={busy}
              className={`rounded-[6px] bg-[#1F4FD8] font-semibold text-white hover:bg-[#1A42B8] disabled:opacity-60 ${t.btn}`}
            >
              {busy ? 'Saving…' : 'Save vendor'}
            </button>
          </>
        }
      >
        <form id="add-vendor-form" onSubmit={(e) => void handleAddVendor(e)} className="space-y-3.5">
          <div>
            <label htmlFor="v-name" className={`block font-medium text-[#111827] ${t.sub}`}>
              Company or vendor name
            </label>
            <input
              id="v-name"
              autoFocus
              required
              placeholder="Example: Apex Stage Rigging"
              value={newVendor.name}
              onChange={(e) => setNewVendor({ ...newVendor, name: e.target.value })}
              className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 focus:border-[#1F4FD8] focus:outline-none ${t.input}`}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="v-service" className={`block font-medium text-[#111827] ${t.sub}`}>
                What do they provide?
              </label>
              <input
                id="v-service"
                value={newVendor.service}
                onChange={(e) => setNewVendor({ ...newVendor, service: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 ${t.input}`}
              />
            </div>
            <div>
              <label htmlFor="v-quote" className={`block font-medium text-[#111827] ${t.sub}`}>
                Estimated cost (₹)
              </label>
              <input
                id="v-quote"
                type="number"
                min={0}
                step={1000}
                value={newVendor.quote}
                onChange={(e) => setNewVendor({ ...newVendor, quote: Number(e.target.value) || 0 })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 tabular-nums ${t.input}`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="v-status" className={`block font-medium text-[#111827] ${t.sub}`}>
                Current status
              </label>
              <select
                id="v-status"
                value={newVendor.status}
                onChange={(e) =>
                  setNewVendor({ ...newVendor, status: e.target.value as VendorStatus })
                }
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 ${t.input}`}
              >
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="v-deadline" className={`block font-medium text-[#111827] ${t.sub}`}>
                Reply needed by
              </label>
              <input
                id="v-deadline"
                value={newVendor.deadline}
                onChange={(e) => setNewVendor({ ...newVendor, deadline: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 ${t.input}`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="v-contact" className={`block font-medium text-[#111827] ${t.sub}`}>
                Person to contact
              </label>
              <input
                id="v-contact"
                value={newVendor.contactPerson}
                onChange={(e) => setNewVendor({ ...newVendor, contactPerson: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 ${t.input}`}
              />
            </div>
            <div>
              <label htmlFor="v-phone" className={`block font-medium text-[#111827] ${t.sub}`}>
                Phone number
              </label>
              <input
                id="v-phone"
                value={newVendor.phone}
                onChange={(e) => setNewVendor({ ...newVendor, phone: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 tabular-nums ${t.input}`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="v-email" className={`block font-medium text-[#111827] ${t.sub}`}>
                Email address
              </label>
              <input
                id="v-email"
                type="email"
                value={newVendor.email}
                onChange={(e) => setNewVendor({ ...newVendor, email: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 ${t.input}`}
              />
            </div>
            <div>
              <label htmlFor="v-backup" className={`block font-medium text-[#111827] ${t.sub}`}>
                Backup vendor (optional)
              </label>
              <input
                id="v-backup"
                value={newVendor.backupVendor}
                onChange={(e) => setNewVendor({ ...newVendor, backupVendor: e.target.value })}
                className={`mt-1 w-full rounded-[6px] border border-[#D1D5DB] px-3 ${t.input}`}
              />
            </div>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
