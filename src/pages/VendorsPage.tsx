import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Search, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  createVendorApi,
  fetchVendorsApi,
  sendVendorRequestApi,
  updateVendorDraftApi,
} from '../data/vendorsRisksApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { VendorItem, VendorStatus } from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

function vendorTone(status: VendorStatus) {
  if (status === 'Confirmed' || status === 'Paid') return 'green';
  if (status === 'Overdue') return 'red';
  return 'amber';
}

export function VendorsPage() {
  const { activeFestId } = useAuth();
  const { syncVendors, showToast } = useFest();

  const [vendors, setVendors] = useState<VendorItem[]>([]);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | VendorStatus>('all');
  const [drawerVendorId, setDrawerVendorId] = useState<string | null>(null);
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const [newVendor, setNewVendor] = useState({
    name: '',
    service: 'Logistics',
    quote: 50000,
    status: 'Pending' as VendorStatus,
    deadline: '15 Jan 2027',
    backupVendor: '',
    contactPerson: '',
    phone: '+91 ',
    email: '',
  });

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
  }, [selected?.id]);

  const services = Array.from(new Set(vendors.map((v) => v.service)));
  const filtered = vendors.filter((v) => {
    const matchQuery =
      !query.trim() ||
      v.name.toLowerCase().includes(query.toLowerCase()) ||
      v.service.toLowerCase().includes(query.toLowerCase()) ||
      v.backupVendor.toLowerCase().includes(query.toLowerCase());
    const matchService = serviceFilter === 'all' || v.service === serviceFilter;
    const matchStatus = statusFilter === 'all' || v.status === statusFilter;
    return matchQuery && matchService && matchStatus;
  });

  const confirmedCount = vendors.filter((v) => v.status === 'Confirmed' || v.status === 'Paid').length;
  const pendingCount = vendors.filter(
    (v) => v.status === 'Pending' || v.status === 'Quoted' || v.status === 'Partial'
  ).length;
  const overdueCount = vendors.filter((v) => v.status === 'Overdue').length;
  const totalQuoted = vendors.reduce((sum, v) => sum + v.quote, 0);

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

  const handleCopy = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${draftSubject}\n\n${draftBody}`);
      showToast('Quote request draft copied.', 'green');
    } catch {
      showToast('Draft ready to copy.', 'neutral');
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
    if (!activeFestId || busy || !newVendor.name.trim()) return;
    setBusy(true);
    try {
      const res = await createVendorApi(activeFestId, {
        ...newVendor,
        backupPhone: '+91 98200 00000',
        draftSubject: `Quote request: ${newVendor.service}`,
        draftBody: `Hi ${
          newVendor.contactPerson || 'team'
        }, please share an itemized quote covering ${newVendor.service} within ${formatINR(
          newVendor.quote
        )} incl. GST.`,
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
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!activeFestId || loading}
            onClick={() => setAddOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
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
        <div className="flex min-h-[calc(100vh-56px)] flex-col lg:flex-row">
          {/* Main list pane */}
          <div className="min-w-0 flex-1 space-y-4 p-6">
            {/* Filter bar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1 max-w-[320px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type="text"
                  placeholder="Search vendor or service..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white pl-9 pr-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter by service"
                value={serviceFilter}
                onChange={(e) => setServiceFilter(e.target.value)}
                className="h-9 min-w-[156px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
              >
                <option value="all">Service: All</option>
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
                className="h-9 min-w-[140px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
              >
                <option value="all">Status: All</option>
                {(
                  ['Pending', 'Quoted', 'Confirmed', 'Overdue', 'Paid', 'Partial'] as VendorStatus[]
                ).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <span className="ml-auto text-[12px] text-[#6B7280] tabular-nums">
                {filtered.length} vendor{filtered.length === 1 ? '' : 's'}
              </span>
            </div>

            {/* Vendor table */}
            <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                      <th className="px-4 py-2.5">Vendor</th>
                      <th className="px-3 py-2.5">Service</th>
                      <th className="px-3 py-2.5 text-right">Quote</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Deadline</th>
                      <th className="px-4 py-2.5">Backup vendor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {filtered.map((vendor) => {
                      const isSelected = selected?.id === vendor.id;
                      return (
                        <tr
                          key={vendor.id}
                          onClick={() => setDrawerVendorId(vendor.id)}
                          className={`cursor-pointer ${
                            isSelected ? 'bg-[#EEF2FF]' : 'hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <td className="px-4 py-3 font-semibold text-[#111827]">{vendor.name}</td>
                          <td className="px-3 py-3 text-[#4B5563]">{vendor.service}</td>
                          <td className="px-3 py-3 text-right font-medium text-[#111827] tabular-nums">
                            {formatINR(vendor.quote)}
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge label={vendor.status} tone={vendorTone(vendor.status)} />
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                            {vendor.deadline}
                          </td>
                          <td className="px-4 py-3 text-[#4B5563]">{vendor.backupVendor}</td>
                        </tr>
                      );
                    })}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-[#6B7280]">
                          {vendors.length === 0
                            ? 'No vendors added yet.'
                            : 'No vendors match your filters.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="text-[12px] text-[#6B7280] tabular-nums">
              {confirmedCount} confirmed/paid · {pendingCount} pending/partial · {overdueCount}{' '}
              overdue. Total quoted: {formatINR(totalQuoted)} (excl. ₹80,000 reserve).
            </p>
          </div>

          {/* Docked Right Side Drawer */}
          {selected && (
            <aside className="flex w-full shrink-0 flex-col border-t border-[#E5E7EB] bg-white lg:w-[380px] lg:border-l lg:border-t-0">
              <div className="flex-1 space-y-5 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-semibold text-[#111827]">{selected.name}</h2>
                    <p className="mt-0.5 text-[13px] text-[#6B7280]">{selected.service}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerVendorId(null)}
                    aria-label="Close side drawer"
                    className="rounded-[6px] p-1 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <StatusBadge label={selected.status} tone={vendorTone(selected.status)} />
                  <span className="text-[16px] font-semibold text-[#111827] tabular-nums">
                    {formatINR(selected.quote)}
                  </span>
                  {selected.lastSentAt && (
                    <span className="ml-auto text-[11px] text-[#6B7280] tabular-nums">
                      Sent {selected.lastSentAt}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Contact details
                  </h3>
                  <dl className="mt-2 divide-y divide-[#E5E7EB] text-[13px]">
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-[#6B7280]">Contact person</dt>
                      <dd className="font-medium text-[#111827]">{selected.contactPerson}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-[#6B7280]">Phone</dt>
                      <dd className="font-medium text-[#111827] tabular-nums">{selected.phone}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-[#6B7280]">Email</dt>
                      <dd className="font-medium text-[#111827]">{selected.email}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="text-[#6B7280]">Quote deadline</dt>
                      <dd className="font-medium text-[#111827] tabular-nums">{selected.deadline}</dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="shrink-0 text-[#6B7280]">Backup vendor</dt>
                      <dd className="text-right font-medium text-[#111827] tabular-nums">
                        {selected.backupVendor} ({selected.backupPhone})
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="border-t border-[#E5E7EB] pt-5">
                  <h3 className="text-[13px] font-semibold text-[#111827]">Quote request draft</h3>
                  <p className="mt-1 text-[12px] text-[#6B7280]">To: {selected.email}</p>

                  <label htmlFor="draft-subject" className="sr-only">
                    Subject
                  </label>
                  <textarea
                    id="draft-subject"
                    rows={2}
                    value={draftSubject}
                    onChange={(e) => setDraftSubject(e.target.value)}
                    onBlur={() => void persistDraftIfDirty()}
                    className="mt-2.5 w-full resize-none rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2 text-[13px] leading-snug text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />

                  <label htmlFor="draft-body" className="sr-only">
                    Message
                  </label>
                  <textarea
                    id="draft-body"
                    rows={6}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    onBlur={() => void persistDraftIfDirty()}
                    className="mt-2.5 w-full resize-y rounded-[6px] border border-[#D1D5DB] bg-white px-3 py-2.5 text-[13px] leading-5 text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F7F8FA] px-5 py-3">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Copy draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendRequest()}
                  className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                >
                  {busy ? 'Sending…' : 'Send request'}
                </button>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Add Vendor Modal */}
      <Modal
        open={addOpen}
        title="Add vendor"
        onClose={() => setAddOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-vendor-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Adding…' : 'Add vendor'}
            </button>
          </>
        }
      >
        <form id="add-vendor-form" onSubmit={(e) => void handleAddVendor(e)} className="space-y-3">
          <div>
            <label htmlFor="v-name" className="block text-[13px] font-medium text-[#111827]">
              Vendor name
            </label>
            <input
              id="v-name"
              required
              value={newVendor.name}
              onChange={(e) => setNewVendor({ ...newVendor, name: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="v-service" className="block text-[13px] font-medium text-[#111827]">
                Service
              </label>
              <input
                id="v-service"
                value={newVendor.service}
                onChange={(e) => setNewVendor({ ...newVendor, service: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="v-quote" className="block text-[13px] font-medium text-[#111827]">
                Quote (₹)
              </label>
              <input
                id="v-quote"
                type="number"
                min={0}
                value={newVendor.quote}
                onChange={(e) => setNewVendor({ ...newVendor, quote: Number(e.target.value) || 0 })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="v-backup" className="block text-[13px] font-medium text-[#111827]">
                Backup vendor
              </label>
              <input
                id="v-backup"
                value={newVendor.backupVendor}
                onChange={(e) => setNewVendor({ ...newVendor, backupVendor: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="v-deadline" className="block text-[13px] font-medium text-[#111827]">
                Deadline
              </label>
              <input
                id="v-deadline"
                value={newVendor.deadline}
                onChange={(e) => setNewVendor({ ...newVendor, deadline: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="v-contact" className="block text-[13px] font-medium text-[#111827]">
                Contact person
              </label>
              <input
                id="v-contact"
                value={newVendor.contactPerson}
                onChange={(e) => setNewVendor({ ...newVendor, contactPerson: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="v-email" className="block text-[13px] font-medium text-[#111827]">
                Email
              </label>
              <input
                id="v-email"
                type="email"
                value={newVendor.email}
                onChange={(e) => setNewVendor({ ...newVendor, email: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
