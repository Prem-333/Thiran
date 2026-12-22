import type { StatusTone } from '../types/fest';

const TONE_CLASSES: Record<StatusTone, string> = {
  green: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  amber: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  red: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  neutral: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]',
};

interface StatusBadgeProps {
  label: string;
  tone: StatusTone;
  className?: string;
}

export function StatusBadge({ label, tone, className = '' }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-[6px] border px-2 py-0.5 text-[12px] font-medium leading-[16px] ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  );
}
