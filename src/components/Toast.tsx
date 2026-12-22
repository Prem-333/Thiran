import { X } from 'lucide-react';
import { useFest } from '../state/FestContext';

const TONE_MAP = {
  green: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]',
  amber: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
  red: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
  neutral: 'border-[#D1D5DB] bg-white text-[#111827]',
};

export function Toast() {
  const { toast, dismissToast } = useFest();
  if (!toast) return null;

  return (
    <div className="fixed right-4 top-16 z-[60]">
      <div
        className={`flex items-center gap-3 rounded-[6px] border px-4 py-2.5 text-[13px] font-medium shadow-sm ${TONE_MAP[toast.tone]}`}
        role="status"
      >
        <span>{toast.message}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss message"
          className="rounded p-0.5 opacity-70 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
