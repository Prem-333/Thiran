import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DoorOpen,
  FileUp,
  Minus,
  MousePointer2,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SetupStepper } from '../components/SetupStepper';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import type { BlueprintVenue, VenueType } from '../types/fest';
import { formatINRPlain } from '../utils/format';

type Tool = 'select' | 'draw' | 'exit';

export function CampusBlueprintPage() {
  const {
    state,
    setBlueprintFile,
    addSetupVenue,
    updateSetupVenue,
    deleteSetupVenue,
    loadSampleSetupVenues,
    showToast,
  } = useFest();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tool, setTool] = useState<Tool>('select');
  const [zoom, setZoom] = useState(100);
  const [gridStarted, setGridStarted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [draftName, setDraftName] = useState('');
  const [draftType, setDraftType] = useState<VenueType>('Outdoor');
  const [draftCapacity, setDraftCapacity] = useState(0);
  const [draftExits, setDraftExits] = useState(0);
  const [draftPower, setDraftPower] = useState(0);

  const totalCapacity = state.setupVenues.reduce((sum, v) => sum + v.capacity, 0);
  const showCanvas = Boolean(state.blueprintFileName) || gridStarted || state.setupVenues.length > 0;

  const selectVenue = (venue: BlueprintVenue) => {
    setSelectedId(venue.id);
    setDraftName(venue.name);
    setDraftType(venue.type);
    setDraftCapacity(venue.capacity);
    setDraftExits(venue.exits);
    setDraftPower(venue.powerPoints);
  };

  const resetDraft = () => {
    setSelectedId(null);
    setDraftName('');
    setDraftType('Outdoor');
    setDraftCapacity(0);
    setDraftExits(0);
    setDraftPower(0);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setBlueprintFile(file.name, url);
    setGridStarted(true);
    showToast(`Uploaded ${file.name}.`, 'green');
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (tool !== 'draw') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(4, Math.min(72, Math.round(((e.clientX - rect.left) / rect.width) * 100 - 10)));
    const yPct = Math.max(6, Math.min(70, Math.round(((e.clientY - rect.top) / rect.height) * 100 - 10)));
    const newIndex = state.setupVenues.length + 1;
    addSetupVenue({
      name: draftName.trim() || `Venue ${newIndex}`,
      type: draftType,
      capacity: draftCapacity || 250,
      exits: draftExits || 2,
      powerPoints: draftPower || 2,
      x: xPct,
      y: yPct,
      w: 22,
      h: 22,
    });
    setTool('select');
    showToast('Venue zone added to blueprint.', 'green');
  };

  const handleSaveVenue = () => {
    if (!draftName.trim()) {
      showToast('Enter a venue name first.', 'red');
      return;
    }
    if (selectedId) {
      updateSetupVenue(selectedId, {
        name: draftName.trim(),
        type: draftType,
        capacity: draftCapacity,
        exits: draftExits,
        powerPoints: draftPower,
      });
      showToast('Venue updated.', 'green');
    } else {
      const idx = state.setupVenues.length;
      addSetupVenue({
        name: draftName.trim(),
        type: draftType,
        capacity: draftCapacity,
        exits: draftExits,
        powerPoints: draftPower,
        x: 8 + (idx % 3) * 30,
        y: 12 + Math.floor(idx / 3) * 34,
        w: 26,
        h: 26,
      });
      setGridStarted(true);
      resetDraft();
      showToast('Venue saved.', 'green');
    }
  };

  return (
    <AppShell
      title="Fest setup"
      headerRight={<span className="text-[13px] text-[#6B7280] tabular-nums">Step 2 of 3</span>}
    >
      <div className="space-y-4">
        <SetupStepper currentStep={2} />

        <input
          ref={fileInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.pdf"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Workspace 66/34 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Blueprint Panel */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-3 py-2">
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'select' as Tool, label: 'Select', icon: MousePointer2 },
                  { id: 'draw' as Tool, label: 'Draw venue', icon: Square },
                  { id: 'exit' as Tool, label: 'Mark exit', icon: DoorOpen },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setTool(id);
                      if (id === 'draw') setGridStarted(true);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium ${
                      tool === id
                        ? 'bg-[#EEF2FF] text-[#1F4FD8]'
                        : 'text-[#374151] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{label}</span>
                  </button>
                ))}
                <span className="mx-1 h-4 w-px bg-[#E5E7EB]" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                >
                  <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Upload file</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[13px] text-[#4B5563] tabular-nums">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(75, z - 10))}
                  className="rounded-[6px] p-1 hover:bg-[#F3F4F6]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center">{zoom}%</span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(150, z + 10))}
                  className="rounded-[6px] p-1 hover:bg-[#F3F4F6]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`drafting-grid relative h-[360px] w-full overflow-hidden p-4 ${
                tool === 'draw' ? 'cursor-crosshair' : ''
              }`}
              onClick={handleCanvasClick}
            >
              {!showCanvas ? (
                <div className="flex h-full items-center justify-center">
                  <div className="w-full max-w-[420px] rounded-[6px] border border-dashed border-[#9CA3AF] bg-white p-8 text-center">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#E5E7EB] bg-[#F3F4F6] text-[#4B5563]">
                      <Upload className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <h2 className="mt-4 text-[15px] font-semibold text-[#111827]">
                      No blueprint uploaded
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-5 text-[#6B7280]">
                      Upload a PNG, JPG or PDF campus map, or use Draw venue to outline spaces
                      manually.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
                      >
                        Upload blueprint
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGridStarted(true);
                        }}
                        className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        Start blank grid
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="relative h-full w-full origin-top-left transition-transform"
                  style={{ transform: `scale(${zoom / 100})` }}
                >
                  {state.blueprintImageUrl && (
                    <img
                      src={state.blueprintImageUrl}
                      alt="Uploaded campus blueprint"
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-65"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-2 rounded-[6px] border border-dashed border-[#9CA3AF]" />
                  {state.setupVenues.map((v) => {
                    const isSelected = selectedId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          selectVenue(v);
                        }}
                        className={`absolute flex flex-col justify-between rounded-[6px] border p-2.5 text-left transition-colors ${
                          isSelected
                            ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]/90'
                            : 'border-[#9CA3AF] bg-white/95 hover:border-[#1F4FD8]'
                        }`}
                        style={{
                          left: `${v.x}%`,
                          top: `${v.y}%`,
                          width: `${v.w}%`,
                          height: `${v.h}%`,
                        }}
                      >
                        <span className="truncate text-[12px] font-semibold text-[#111827]">
                          {v.name}
                        </span>
                        <span className="text-[11px] text-[#4B5563] tabular-nums">
                          {formatINRPlain(v.capacity)} cap · {v.exits} exits
                        </span>
                      </button>
                    );
                  })}
                  {tool === 'draw' && (
                    <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-[6px] border border-[#1F4FD8] bg-[#EEF2FF] px-3 py-1 text-[12px] font-medium text-[#1F4FD8]">
                      Click anywhere on the grid to place a venue box
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Right Panel: Selected Venue */}
          <aside className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#111827]">Selected venue</h2>
              <span className="text-[12px] text-[#6B7280]">
                {selectedId ? 'Editing' : 'New draft'}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="venue-name" className="block text-[13px] font-medium text-[#111827]">
                  Venue name
                </label>
                <input
                  id="venue-name"
                  type="text"
                  placeholder="e.g. Main Ground"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-[13px] font-medium text-[#111827]">Type</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  {(['Indoor', 'Outdoor'] as VenueType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDraftType(t)}
                      className={`h-9 rounded-[6px] border text-[13px] font-medium ${
                        draftType === t
                          ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                          : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="venue-cap" className="block text-[13px] font-medium text-[#111827]">
                  Capacity
                </label>
                <div className="relative mt-1">
                  <input
                    id="venue-cap"
                    type="number"
                    min={0}
                    value={draftCapacity}
                    onChange={(e) => setDraftCapacity(Number(e.target.value) || 0)}
                    className="h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white pl-3 pr-16 text-[13px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-[#6B7280]">
                    people
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="venue-exits" className="block text-[13px] font-medium text-[#111827]">
                    Exits
                  </label>
                  <input
                    id="venue-exits"
                    type="number"
                    min={0}
                    value={draftExits}
                    onChange={(e) => setDraftExits(Number(e.target.value) || 0)}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="venue-power" className="block text-[13px] font-medium text-[#111827]">
                    Power points
                  </label>
                  <input
                    id="venue-power"
                    type="number"
                    min={0}
                    value={draftPower}
                    onChange={(e) => setDraftPower(Number(e.target.value) || 0)}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                  />
                </div>
              </div>

              <p className="text-[12px] leading-4 text-[#6B7280]">
                Select or draw a zone on the blueprint to link its coordinates.
              </p>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveVenue}
                  className={`h-9 flex-1 rounded-[6px] border text-[13px] font-medium ${
                    draftName.trim()
                      ? 'border-[#1F4FD8] bg-[#1F4FD8] text-white hover:bg-[#1A42B8]'
                      : 'border-[#D1D5DB] bg-white text-[#6B7280] hover:bg-[#F3F4F6]'
                  }`}
                >
                  Save venue
                </button>
                {selectedId && (
                  <button
                    type="button"
                    onClick={resetDraft}
                    className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                  >
                    New
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* Added Venues Panel */}
        <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
            <h2 className="text-[14px] font-semibold text-[#111827]">Added venues</h2>
            <span className="text-[12px] text-[#6B7280] tabular-nums">
              {state.setupVenues.length} venue{state.setupVenues.length === 1 ? '' : 's'} · Total
              capacity {formatINRPlain(totalCapacity)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                  <th className="px-4 py-2.5">Venue</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5 text-right">Capacity</th>
                  <th className="px-4 py-2.5 text-right">Exits</th>
                  <th className="px-4 py-2.5 text-right">Power points</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {state.setupVenues.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center">
                      <p className="text-[14px] font-semibold text-[#111827]">
                        No venues added yet.
                      </p>
                      <p className="mt-1 text-[13px] text-[#6B7280]">
                        Upload a blueprint or draw a venue box above to begin mapping{' '}
                        {state.festDetails.name}.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => document.getElementById('venue-name')?.focus()}
                          className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                        >
                          Add venue manually
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadSampleSetupVenues();
                            showToast('Loaded 5 campus venues.', 'green');
                          }}
                          className="h-9 rounded-[6px] px-3 text-[13px] font-medium text-[#1F4FD8] hover:bg-[#EEF2FF]"
                        >
                          Load sample venues
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  state.setupVenues.map((v) => (
                    <tr
                      key={v.id}
                      className={`border-b border-[#E5E7EB] last:border-b-0 ${
                        selectedId === v.id ? 'bg-[#EEF2FF]/60' : 'hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium text-[#111827]">{v.name}</td>
                      <td className="px-4 py-2.5 text-[#4B5563]">{v.type}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#111827]">
                        {formatINRPlain(v.capacity)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#111827]">
                        {v.exits}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-[#111827]">
                        {v.powerPoints}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge
                          label={v.powerPoints > 0 ? 'Mapped' : 'Needs power'}
                          tone={v.powerPoints > 0 ? 'green' : 'amber'}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectVenue(v)}
                            className="text-[13px] font-medium text-[#1F4FD8] hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${v.name}`}
                            onClick={() => {
                              deleteSetupVenue(v.id);
                              if (selectedId === v.id) resetDraft();
                            }}
                            className="rounded p-1 text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom Footer Row */}
        <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-4">
          <button
            type="button"
            onClick={() => navigate('/setup/details')}
            className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => navigate('/setup/review')}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Save and Continue
          </button>
        </div>
      </div>
    </AppShell>
  );
}
