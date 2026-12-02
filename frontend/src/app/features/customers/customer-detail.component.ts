import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Customer } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { CustomerFormComponent } from './customer-form.component';

@Component({
  selector: 'app-customer-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BadgeComponent, DtPipe, CustomerFormComponent],
  template: `
    @if (c(); as c) {
      <div class="page-head">
        <div>
          <a routerLink="/customers" class="back"><app-icon name="chevronLeft" [size]="14" /> Customers</a>
          <h1>{{ c.customer_name }}</h1>
          <p>{{ c.company_name || 'Individual customer' }} · customer since {{ c.created_at | dt:'date' }}</p>
        </div>
        <div class="actions">
          <button class="btn" (click)="editing.set(true)"><app-icon name="edit" [size]="16" /> Edit</button>
          <a class="btn primary" routerLink="/enquiries/new" [queryParams]="{ customer: c.customer_id }"><app-icon name="phone" [size]="16" /> New enquiry</a>
        </div>
      </div>

      <div class="grid top">
        <div class="card">
          <div class="card-head"><h2>Contact</h2></div>
          <dl class="dl">
            <dt>Phone</dt><dd><a [href]="'tel:' + c.phone_number">{{ c.phone_number }}</a></dd>
            <dt>Email</dt><dd>@if (c.email) { <a [href]="'mailto:' + c.email">{{ c.email }}</a> } @else { — }</dd>
            <dt>Location</dt><dd>{{ c.location || '—' }}</dd>
            <dt>Address</dt><dd>{{ c.address || '—' }}</dd>
          </dl>
        </div>
        <div class="card stats">
          <div><b>{{ c.enquiries?.length ?? 0 }}</b><span>Total enquiries</span></div>
          <div><b>{{ openCount() }}</b><span>Open</span></div>
          <div><b>{{ (c.enquiries?.length ?? 0) - openCount() }}</b><span>Completed / closed</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2><app-icon name="history" [size]="18" /> Enquiry history</h2></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Enquiry</th><th>Category</th><th>Reason</th><th>Priority</th><th>Status</th><th>Assigned</th><th>Completed</th></tr></thead>
            <tbody>
              @for (e of c.enquiries; track e.enquiry_id) {
                <tr class="clickable" (click)="router.navigate(['/enquiries', e.enquiry_id])">
                  <td><div class="primary-cell">{{ e.enquiry_code }}</div><div class="sub">{{ e.call_datetime | dt }}</div></td>
                  <td>{{ e.category }}</td><td>{{ e.reason_for_call }}</td>
                  <td><app-badge kind="priority" [value]="e.priority" /></td>
                  <td><app-badge [value]="e.status" /></td>
                  <td>{{ e.assigned_employee ?? '—' }}</td>
                  <td class="nowrap">{{ e.actual_completion_date | dt:'date' }}</td>
                </tr>
              } @empty { <tr><td colspan="7"><div class="empty">No enquiries yet for this customer.</div></td></tr> }
            </tbody>
          </table>
        </div>
      </div>
      @if (editing()) { <app-customer-form [customer]="c" (saved)="editing.set(false); load()" (cancelled)="editing.set(false)" /> }
    } @else { <div class="spinner"></div> }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .top { grid-template-columns: 1.4fr 1fr; margin-bottom: 16px; }
    @media (max-width: 860px) { .top { grid-template-columns: 1fr; } }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; align-items: center;
      b { display: block; font-size: 30px; font-weight: 600; color: var(--green-800); } span { font-size: 12px; color: var(--muted); } }`,
})
export class CustomerDetailComponent implements OnInit {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected router = inject(Router);
  protected c = signal<Customer | null>(null);
  protected editing = signal(false);
  protected openCount = computed(() => (this.c()?.enquiries ?? []).filter(e => !['Completed', 'Closed'].includes(e.status)).length);

  ngOnInit() { this.load(); }
  load() { this.api.customer(Number(this.id())).subscribe({ next: c => this.c.set(c), error: e => this.toast.fromError(e) }); }
}
