import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Reminder } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-reminder-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DtPipe, AgoPipe],
  template: `
    <div class="page-head">
      <div><h1>Reminders</h1><p>Follow-up and due-date reminders. Sent reminders are kept as history.</p></div>
      <div class="actions">
        <label class="check small"><input type="checkbox" [(ngModel)]="mine" (change)="load()" /> Only mine</label>
        @if (auth.isManager()) {
          <button class="btn" (click)="run()"><app-icon name="zap" [size]="16" /> Run reminder check now</button>
        }
      </div>
    </div>
    <div class="seg">
      @for (s of scopes; track s.key) { <button [class.on]="scope() === s.key" (click)="scope.set(s.key); load()">{{ s.label }}</button> }
    </div>
    <div class="card">
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>When</th><th>Type</th><th>Message</th><th>Enquiry</th><th>For</th><th>Status</th><th></th></tr></thead>
          <tbody>
            @for (r of rows(); track r.reminder_id) {
              <tr>
                <td class="nowrap"><div class="primary-cell">{{ r.remind_at | dt }}</div><div class="sub">{{ r.remind_at | ago }}</div></td>
                <td class="nowrap">{{ r.reminder_type }}</td>
                <td>{{ r.message }}</td>
                <td class="nowrap">@if (r.enquiry_id) { <a [routerLink]="['/enquiries', r.enquiry_id]">{{ r.enquiry_code }}</a><div class="sub">{{ r.customer_name }}</div> } @else { — }</td>
                <td class="nowrap">{{ r.employee_name }}</td>
                <td><app-badge [value]="r.status" />@if (r.sent_at) {<div class="sub">{{ r.sent_at | dt }}</div>}</td>
                <td>@if (r.status === 'Scheduled') { <button class="btn ghost sm" (click)="dismiss(r)">Dismiss</button> }</td>
              </tr>
            } @empty { <tr><td colspan="7"><div class="empty"><app-icon name="alarm" [size]="32" />No reminders.</div></td></tr> }
          </tbody>
        </table>
      </div>
    </div>`,
  styles: `.seg { display: inline-flex; padding: 3px; background: #fff; border: 1px solid var(--border); border-radius: 11px; margin-bottom: 14px;
    button { border: 0; background: transparent; padding: 7px 14px; border-radius: 8px; font: 500 13px var(--font); cursor: pointer; color: var(--muted); }
    button.on { background: var(--green-800); color: #fff; } }`,
})
export class ReminderListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected scopes = [{ key: 'upcoming', label: 'Upcoming' }, { key: 'today', label: 'Today' }, { key: 'history', label: 'History' }];
  protected scope = signal('upcoming');
  protected rows = signal<Reminder[]>([]);
  protected mine = false;

  ngOnInit() { this.load(); }

  load() {
    this.api.reminders({ scope: this.scope(), mine: this.mine ? 1 : '' }).subscribe({ next: r => this.rows.set(r), error: e => this.toast.fromError(e) });
  }

  dismiss(r: Reminder) {
    this.api.dismissReminder(r.reminder_id).subscribe({ next: () => { this.toast.success('Reminder dismissed'); this.load(); }, error: e => this.toast.fromError(e) });
  }

  run() {
    this.api.runReminderEngine().subscribe({
      next: r => { this.toast.success(`Sent ${r['reminders_sent']} reminders, ${r['due_soon_alerts']} due alerts, flagged ${r['tasks_marked_overdue']} overdue`); this.load(); },
      error: e => this.toast.fromError(e),
    });
  }
}
