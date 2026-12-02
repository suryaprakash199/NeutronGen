import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { AppNotification } from './models';
import { ToastService } from './toast.service';

/** Polls in-app notifications every 60s and raises a toast for new due/overdue alerts. */
@Injectable({ providedIn: 'root' })
export class NotificationCenter {
  private api = inject(ApiService);
  private toast = inject(ToastService);

  readonly items = signal<AppNotification[]>([]);
  readonly unread = signal(0);
  private timer?: ReturnType<typeof setInterval>;
  private lastSeenId = 0;

  start() {
    this.refresh(true);
    this.stop();
    this.timer = setInterval(() => this.refresh(), 60_000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  refresh(initial = false) {
    this.api.notifications({ limit: 30 }).subscribe({
      next: res => {
        const fresh = res.data.filter(n => n.notification_id > this.lastSeenId && !n.is_read);
        if (!initial) {
          fresh.slice(0, 3).forEach(n => this.toast.info(`${n.title}: ${n.message}`));
        }
        this.lastSeenId = Math.max(this.lastSeenId, ...res.data.map(n => n.notification_id), 0);
        this.items.set(res.data);
        this.unread.set(res.unread_count);
      },
      error: () => {},
    });
  }

  markRead(n: AppNotification) {
    if (n.is_read) return;
    this.api.markRead(n.notification_id).subscribe(() => {
      this.items.update(list => list.map(x => (x.notification_id === n.notification_id ? { ...x, is_read: 1 } : x)));
      this.unread.update(c => Math.max(0, c - 1));
    });
  }

  markAllRead() {
    this.api.markAllRead().subscribe(() => {
      this.items.update(list => list.map(x => ({ ...x, is_read: 1 })));
      this.unread.set(0);
    });
  }
}
