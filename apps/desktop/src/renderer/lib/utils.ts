/** Letter for an option index: 0 -> A, 1 -> B, ... */
export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Format seconds as mm:ss. */
export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Format a unix-seconds timestamp as a locale date+time string. */
export function formatDateTs(ts: number | null | undefined): string {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Full Tailwind text-color class for a score percentage (JIT-safe literals). */
export function scoreTextClass(pct: number): string {
  if (pct >= 70) return 'text-success-600';
  if (pct >= 50) return 'text-warning-600';
  return 'text-error-600';
}

/** Full Tailwind bg-color class for a score percentage (JIT-safe literals). */
export function scoreBgClass(pct: number): string {
  if (pct >= 70) return 'bg-success-500';
  if (pct >= 50) return 'bg-warning-500';
  return 'bg-error-500';
}

/** Full Tailwind border-color class for a score percentage (JIT-safe literals). */
export function scoreBorderClass(pct: number): string {
  if (pct >= 70) return 'border-success-500';
  if (pct >= 50) return 'border-warning-500';
  return 'border-error-500';
}
