import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { NotificationCenter } from '../../core/notification-center.service';
import { AppNotification } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-notification-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, DtPipe, AgoPipe],
  template: `
    <div class="page-head">
      <div><h1>Notifications</h1><p>Assignments, reminders, due-date and overdue alerts.</p></div>
      <div class="actions">
        <button class="btn" (click)="nc.refresh()"><app-icon name="refresh" [size]="16" /> Refresh</button>
        <button class="btn primary" (click)="nc.markAllRead()" [disabled]="!nc.unread()"><app-icon name="check" [size]="16" /> Mark all as read</button>
      </div>
    </div>
    <div class="seg">
      <button [class.on]="!unreadOnly()" (click)="unreadOnly.set(false)">All</button>
      <button [class.on]="unreadOnly()" (click)="unreadOnly.set(true)">Unread ({{ nc.unread() }})</button>
    </div>
    <div class="card list">
      @for (n of shown(); track n.notification_id) {
        <button class="item" [class.unread]="!n.is_read" (click)="open(n)">
          <span class="ico" [class]="'ico t-' + n.type.toLowerCase()">
            <app-icon [name]="n.type === 'Overdue' ? 'alert' : n.type === 'Assignment' ? 'inbox' : n.type === 'System' ? 'zap' : 'clock'" [size]="16" /></span>
          <span class="body">
            <span class="top"><b>{{ n.title }}</b><span class="type">{{ n.type }}</span></span>
            <span class="msg">{{ n.message }}</span>
            <small>{{ n.created_at | dt }} · {{ n.created_at | ago }}</small>
          </span>
          <span class="state">{{ n.is_read ? 'Read' : 'Unread' }}</span>
        </button>
      } @empty { <div class="empty"><app-icon name="bell" [size]="32" />Nothing here.</div> }
    </div>`,
  styles: `
    .seg { display: inline-flex; padding: 3px; background: #fff; border: 1px solid var(--border); border-radius: 11px; margin-bottom: 14px;
      button { border: 0; background: transparent; padding: 7px 14px; border-radius: 8px; font: 500 13px var(--font); cursor: pointer; color: var(--muted); }
      button.on { background: var(--green-800); color: #fff; } }
    .list { padding: 6px; }
    .item { display: flex; gap: 12px; width: 100%; text-align: left; padding: 14px; border: 0; border-radius: 10px; background: #fff; font: inherit; cursor: pointer;
      &:hover { background: var(--green-50); } & + .item { border-top: 1px solid var(--border); border-radius: 0; }
      &.unread { background: #EFF8F6; .state { color: var(--green-700); font-weight: 600; } } }
    .ico { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; flex-shrink: 0; color: var(--blue); background: var(--blue-bg);
      &.t-overdue { color: var(--red); background: var(--red-bg); } &.t-assignment { color: var(--violet); background: var(--violet-bg); }
      &.t-system, &.t-status { color: var(--green-700); background: var(--green-100); } &.t-due { color: var(--orange); background: var(--orange-bg); } }
    .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .top { display: flex; gap: 8px; align-items: center; }
    .type { font-size: 11px; color: var(--muted); background: var(--gray-bg); padding: 1px 7px; border-radius: 6px; }
    .msg { color: #3E5A60; font-size: 13px; } small { color: var(--faint); font-size: 12px; }
    .state { font-size: 12px; color: var(--faint); white-space: nowrap; }`,
})
export class NotificationListComponent implements OnInit {
  protected nc = inject(NotificationCenter);
  private router = inject(Router);
  private auth = inject(AuthService);
  protected unreadOnly = signal(false);
  protected shown = computed(() => this.nc.items().filter(n => !this.unreadOnly() || !n.is_read));

  ngOnInit() { this.nc.refresh(); }

  open(n: AppNotification) {
    this.nc.markRead(n);
    if (n.link) this.router.navigateByUrl(n.link);
    else if (n.enquiry_id && this.auth.isEmployee()) this.router.navigate(['/employees', this.auth.user()?.employee_id], { queryParams: { tab: 'tasks' } });
    else if (n.enquiry_id) this.router.navigate(['/enquiries', n.enquiry_id]);
  }
}
