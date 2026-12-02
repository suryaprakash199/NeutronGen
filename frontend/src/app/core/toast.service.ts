import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';

export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string; }

/** Confirmation messages + error toasts shown at the top-right. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  success(text: string) { this.push('success', text); }
  info(text: string) { this.push('info', text); }
  error(text: string) { this.push('error', text, 6000); }

  /** Shows the API's message for a failed request and returns any field errors. */
  fromError(err: unknown, fallback = 'Something went wrong'): Record<string, string> {
    const e = err as HttpErrorResponse;
    const msg = e?.status === 0 ? 'Cannot reach the server. Is the API running?' : (e?.error?.message ?? fallback);
    this.error(msg);
    return (e?.error?.errors as Record<string, string>) ?? {};
  }

  dismiss(id: number) { this.toasts.update(t => t.filter(x => x.id !== id)); }

  private push(kind: Toast['kind'], text: string, ms = 3500) {
    const id = ++this.seq;
    this.toasts.update(t => [...t, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}
