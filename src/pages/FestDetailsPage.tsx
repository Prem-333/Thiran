import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SetupStepper } from '../components/SetupStepper';
import { ApiError } from '../data/apiClient';
import {
  createFestApi,
  fetchFestSetup,
  updateFestDetailsApi,
  type CreateFestInput,
} from '../data/setupApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import { diffDaysInclusive, formatINR, formatINRPlain } from '../utils/format';

const FEST_TYPES = [
  'Cultural and tech fest',
  'Cultural fest',
  'Technical fest',
  'Sports fest',
  'Annual day',
];

const NEW_FEST_DEFAULTS: CreateFestInput = {
  name: '',
  type: 'Cultural and tech fest',
  startDate: '2027-03-12',
  endDate: '2027-03-14',
  expectedCrowd: 1000,
  totalBudget: 500000,
  backupReserveTarget: 50000,
};

export function FestDetailsPage() {
  const { activeFestId, setActiveFestId, refreshSession } = useAuth();
  const { syncSetupBundle, showToast } = useFest();
  const navigate = useNavigate();

  const [form, setForm] = useState<CreateFestInput>(NEW_FEST_DEFAULTS);
  const [savedAtLabel, setSavedAtLabel] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);

  const loadDetails = async (festId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const bundle = await fetchFestSetup(festId);
      setForm({
        name: bundle.festDetails.name,
        type: bundle.festDetails.type,
        startDate: bundle.festDetails.startDate,
        endDate: bundle.festDetails.endDate,
        expectedCrowd: bundle.festDetails.expectedCrowd,
        totalBudget: bundle.festDetails.totalBudget,
        backupReserveTarget: bundle.festDetails.backupReserveTarget,
      });
      setSavedAtLabel(bundle.setupDraftSavedAt);
      syncSetupBundle(bundle);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to load fest details.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeFestId) {
      setForm(NEW_FEST_DEFAULTS);
      setSavedAtLabel(null);
      setLoading(false);
      setLoadError(null);
      return;
    }
    void loadDetails(activeFestId);
  }, [activeFestId]);

  const days = diffDaysInclusive(form.startDate, form.endDate);
  const minReserve = Math.round(form.totalBudget * 0.1);
  const dateError =
    !form.startDate || !form.endDate
      ? 'Error: Select both start and end dates.'
      : days <= 0
      ? 'Error: End date must be on or after start date.'
      : null;
  const reserveWarning =
    form.backupReserveTarget < minReserve
      ? `Warning: Reserve is below ${formatINR(minReserve)} (10% of total budget).`
      : null;
  const crowdError = form.expectedCrowd <= 0 ? 'Error: Enter expected crowd above 0.' : null;
  const budgetError = form.totalBudget <= 0 ? 'Error: Enter total budget above ₹0.' : null;
  const nameError = nameTouched && !form.name.trim() ? 'Error: Fest name is required.' : null;

  const persistForm = async (andContinue: boolean) => {
    setNameTouched(true);
    setSubmitError(null);
    if (!form.name.trim() || dateError || crowdError || budgetError) {
      return;
    }

    setSaving(true);
    try {
      if (activeFestId) {
        const updated = await updateFestDetailsApi(activeFestId, form);
        setSavedAtLabel(updated.setupDraftSavedAt);
        syncSetupBundle(updated);
      } else {
        const created = await createFestApi(form);
        setActiveFestId(created.festDetails.id);
        setSavedAtLabel(created.setupDraftSavedAt);
        syncSetupBundle(created);
        await refreshSession();
      }
      showToast(andContinue ? 'Fest details saved.' : 'Draft saved.', 'green');
      if (andContinue) {
        navigate('/setup/blueprint');
      }
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : 'Unable to save fest details.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleContinue = (e: FormEvent) => {
    e.preventDefault();
    void persistForm(true);
  };

  return (
    <AppShell
      title="Fest setup"
      headerRight={<span className="text-[13px] text-[#6B7280] tabular-nums">Step 1 of 3</span>}
    >
      <div className="mx-auto max-w-[840px] space-y-4">
        <SetupStepper currentStep={1} />

        {loading ? (
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
            Loading fest details…
          </div>
        ) : loadError ? (
          <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
            <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            {activeFestId && (
              <button
                type="button"
                onClick={() => void loadDetails(activeFestId)}
                className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
              >
                Retry
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleContinue}
            className="rounded-[6px] border border-[#E5E7EB] bg-white p-6"
            noValidate
          >
            <div>
              <h2 className="text-[16px] font-semibold text-[#111827]">
                {activeFestId ? 'Fest details' : 'Create your fest'}
              </h2>
              <p className="mt-1 text-[13px] text-[#6B7280]">
                Enter core details for {form.name || 'your fest'}. You can edit these later.
              </p>
            </div>

            {submitError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] font-medium text-[#B91C1C]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label htmlFor="fest-name" className="block text-[13px] font-medium text-[#111827]">
                  Fest name
                </label>
                <input
                  id="fest-name"
                  type="text"
                  placeholder="e.g. Tarang 2027"
                  value={form.name}
                  onBlur={() => setNameTouched(true)}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={`mt-1.5 h-10 w-full rounded-[6px] border bg-white px-3 text-[14px] text-[#111827] focus:outline-none ${
                    nameError ? 'border-[#DC2626]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                  }`}
                />
                {nameError && (
                  <p className="mt-1.5 text-[12px] font-medium text-[#B91C1C]">{nameError}</p>
                )}
              </div>

              <div>
                <label htmlFor="fest-type" className="block text-[13px] font-medium text-[#111827]">
                  Fest type
                </label>
                <select
                  id="fest-type"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
                >
                  {FEST_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="expected-crowd"
                  className="block text-[13px] font-medium text-[#111827]"
                >
                  Expected crowd
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="expected-crowd"
                    type="number"
                    min={1}
                    value={form.expectedCrowd}
                    onChange={(e) =>
                      setForm({ ...form, expectedCrowd: Number(e.target.value) || 0 })
                    }
                    className={`h-10 w-full rounded-[6px] border bg-white pl-3 pr-20 text-[14px] text-[#111827] tabular-nums focus:outline-none ${
                      crowdError ? 'border-[#DC2626]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                    }`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-[#6B7280]">
                    students
                  </span>
                </div>
                {crowdError && (
                  <p className="mt-1.5 text-[12px] font-medium text-[#B91C1C]">{crowdError}</p>
                )}
              </div>

              <div>
                <label htmlFor="start-date" className="block text-[13px] font-medium text-[#111827]">
                  Start date
                </label>
                <input
                  id="start-date"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="mt-1.5 h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="end-date" className="block text-[13px] font-medium text-[#111827]">
                  End date
                </label>
                <input
                  id="end-date"
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className={`mt-1.5 h-10 w-full rounded-[6px] border bg-white px-3 text-[14px] text-[#111827] tabular-nums focus:outline-none ${
                    dateError ? 'border-[#DC2626]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                  }`}
                />
                {dateError ? (
                  <p className="mt-1.5 text-[12px] font-medium text-[#B91C1C]">{dateError}</p>
                ) : (
                  <p className="mt-1.5 text-[12px] font-medium text-[#166534]">
                    Valid: {days}-day schedule
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="total-budget" className="block text-[13px] font-medium text-[#111827]">
                  Total budget
                </label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-[#6B7280]">
                    ₹
                  </span>
                  <input
                    id="total-budget"
                    type="number"
                    min={0}
                    step={1000}
                    value={form.totalBudget}
                    onChange={(e) => setForm({ ...form, totalBudget: Number(e.target.value) || 0 })}
                    className={`h-10 w-full rounded-[6px] border bg-white pl-7 pr-3 text-[14px] text-[#111827] tabular-nums focus:outline-none ${
                      budgetError ? 'border-[#DC2626]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                    }`}
                  />
                </div>
                <p className="mt-1 text-[12px] text-[#6B7280] tabular-nums">
                  Formatted: ₹{formatINRPlain(form.totalBudget)}
                </p>
                {budgetError && (
                  <p className="mt-1 text-[12px] font-medium text-[#B91C1C]">{budgetError}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="backup-reserve"
                  className="block text-[13px] font-medium text-[#111827]"
                >
                  Backup reserve target (₹)
                </label>
                <input
                  id="backup-reserve"
                  type="number"
                  min={0}
                  step={1000}
                  value={form.backupReserveTarget}
                  onChange={(e) =>
                    setForm({ ...form, backupReserveTarget: Number(e.target.value) || 0 })
                  }
                  className={`mt-1.5 h-10 w-full rounded-[6px] border bg-white px-3 text-[14px] text-[#111827] tabular-nums focus:outline-none ${
                    reserveWarning ? 'border-[#D97706]' : 'border-[#D1D5DB] focus:border-[#1F4FD8]'
                  }`}
                />
                {reserveWarning ? (
                  <p className="mt-1.5 text-[12px] font-medium text-[#92400E]">{reserveWarning}</p>
                ) : (
                  <p className="mt-1.5 text-[12px] font-medium text-[#166534]">
                    Valid: Meets 10% emergency floor
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-5">
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {savedAtLabel ? `Saved at ${savedAtLabel}` : 'Not saved yet'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void persistForm(false)}
                  className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save draft'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save and Continue'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
