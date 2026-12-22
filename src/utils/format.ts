export function formatINR(amount: number, includeSign = false): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = new Intl.NumberFormat('en-IN').format(abs);
  if (amount < 0) return `-₹${formatted}`;
  if (includeSign && amount > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatINRPlain(amount: number): string {
  return new Intl.NumberFormat('en-IN').format(Math.round(amount));
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatFestDateRange(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return '12 - 14 Mar';
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const start = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const month = start.toLocaleDateString('en-GB', { month: 'short' });
  const endMonth = end.toLocaleDateString('en-GB', { month: 'short' });
  if (month === endMonth) {
    return `${sd} - ${ed} ${month}`;
  }
  return `${sd} ${month} - ${ed} ${endMonth}`;
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = new Date(startIso + 'T00:00:00');
  const end = new Date(endIso + 'T00:00:00');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export const APP_TODAY_LABEL = new Date().toLocaleDateString('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function daysUntilFest(startIso: string): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(startIso + 'T00:00:00');
  if (Number.isNaN(start.getTime())) return 0;
  return Math.max(0, Math.round((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)));
}

export function levelLabel(value: number): string {
  if (value >= 4) return 'High';
  if (value === 3) return 'Medium';
  return 'Low';
}
