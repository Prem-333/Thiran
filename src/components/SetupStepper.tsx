import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';

interface SetupStepperProps {
  currentStep: 1 | 2 | 3;
}

const STEPS = [
  { step: 1, title: 'Fest details', subtitle: 'Basic info', to: '/setup/details' },
  { step: 2, title: 'Campus blueprint', subtitle: 'Venues and exits', to: '/setup/blueprint' },
  { step: 3, title: 'Priorities and review', subtitle: 'Rank and confirm', to: '/setup/review' },
] as const;

export function SetupStepper({ currentStep }: SetupStepperProps) {
  return (
    <nav
      aria-label="Setup progress"
      className="flex items-center justify-between gap-4 rounded-[6px] border border-[#E5E7EB] bg-white px-6 py-4"
    >
      {STEPS.map((item, idx) => {
        const isDone = item.step < currentStep;
        const isActive = item.step === currentStep;
        return (
          <div key={item.step} className={`flex min-w-0 items-center gap-3 ${idx < 2 ? 'flex-1' : ''}`}>
            <Link to={item.to} className="flex shrink-0 items-center gap-3 focus:outline-none">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums ${
                  isDone
                    ? 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                    : isActive
                    ? 'bg-[#1F4FD8] text-white'
                    : 'border border-[#D1D5DB] bg-white text-[#6B7280]'
                }`}
              >
                {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : item.step}
              </span>
              <span className="flex flex-col leading-tight">
                <span
                  className={`whitespace-nowrap text-[13px] ${
                    isActive
                      ? 'font-semibold text-[#111827]'
                      : isDone
                      ? 'font-medium text-[#111827]'
                      : 'font-medium text-[#6B7280]'
                  }`}
                >
                  {item.title}
                </span>
                {isActive && (
                  <span className="mt-0.5 whitespace-nowrap text-[12px] text-[#6B7280]">
                    {item.subtitle}
                  </span>
                )}
                {!isActive && !isDone && (
                  <span className="mt-0.5 whitespace-nowrap text-[12px] text-[#9CA3AF]">
                    {item.subtitle}
                  </span>
                )}
              </span>
            </Link>
            {idx < 2 && <div className="mx-2 h-px flex-1 bg-[#E5E7EB]" />}
          </div>
        );
      })}
    </nav>
  );
}
