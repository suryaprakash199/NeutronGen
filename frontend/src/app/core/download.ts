import { HttpResponse } from '@angular/common/http';

/** Saves a blob response (e.g. .xlsx export) using the server-provided filename. */
export function saveBlob(res: HttpResponse<Blob>, fallbackName: string): void {
  const cd = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^"]+)"?/.exec(cd);
  const name = match?.[1] ?? fallbackName;
  const url = URL.createObjectURL(res.body as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 'YYYY-MM-DDTHH:mm' for <input type="datetime-local"> */
export function toLocalInput(value?: string | null): string {
  if (!value) return '';
  return value.replace(' ', 'T').slice(0, 16);
}

export function todayISO(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
