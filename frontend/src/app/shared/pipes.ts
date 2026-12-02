import { Pipe, PipeTransform } from '@angular/core';

/** Parses 'YYYY-MM-DD HH:mm:ss' from the API safely (Safari-friendly). */
export function parseApiDate(v?: string | null): Date | null {
  if (!v) return null;
  const d = new Date(v.replace(' ', 'T'));
  return isNaN(d.getTime()) ? null : d;
}

/** {{ value | dt }} -> "02 Dec 2026, 14:30"   {{ value | dt:'date' }} -> "02 Dec 2026" */
@Pipe({ name: 'dt' })
export class DtPipe implements PipeTransform {
  transform(v?: string | null, mode: 'datetime' | 'date' | 'time' = 'datetime'): string {
    const d = parseApiDate(v);
    if (!d) return '—';
    if (mode === 'time') return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const date = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
    return mode === 'date' || v!.length <= 10 ? date : `${date}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  }
}

/** {{ value | ago }} -> "5 min ago", "in 2 h", "3 days ago" */
@Pipe({ name: 'ago' })
export class AgoPipe implements PipeTransform {
  transform(v?: string | null): string {
    const d = parseApiDate(v);
    if (!d) return '';
    const diff = (d.getTime() - Date.now()) / 1000;
    const abs = Math.abs(diff);
    const fmt = (n: number, u: string) => (diff < 0 ? `${n} ${u} ago` : `in ${n} ${u}`);
    if (abs < 60) return diff < 0 ? 'just now' : 'in a moment';
    if (abs < 3600) return fmt(Math.round(abs / 60), 'min');
    if (abs < 86400) return fmt(Math.round(abs / 3600), 'h');
    const days = Math.round(abs / 86400);
    return fmt(days, days === 1 ? 'day' : 'days');
  }
}

/** Initials for avatars: "Grace Wanjiru" -> "GW" */
@Pipe({ name: 'initials' })
export class InitialsPipe implements PipeTransform {
  transform(v?: string | null): string {
    return (v ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('');
  }
}
