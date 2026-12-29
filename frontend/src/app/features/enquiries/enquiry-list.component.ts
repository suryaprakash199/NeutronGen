import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { saveBlob } from '../../core/download';
import { CATEGORIES, ENQUIRY_STATUSES, Employee, Enquiry, PRIORITIES } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { DeleteEnquiryDialogComponent } from './delete-enquiry-dialog.component';

@Component({
  selector: 'app-enquiry-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DtPipe, DeleteEnquiryDialogComponent],
  template: `
    <div class="page-head">
      <div><h1>Enquiries</h1><p>All customer calls and their progress.</p></div>
      <div class="actions">
        <button class="btn" (click)="export()" [disabled]="exporting()"><app-icon name="download" [size]="16" /> Export to Excel</button>
        <a class="btn primary" routerLink="/enquiries/new"><app-icon name="plus" [size]="16" /> New Enquiry</a>
      </div>
    </div>

    @if (auth.isManager()) {
      <div class="qtabs">
        <button [class.on]="f.status !== 'Awaiting Approval' && f.status !== 'Declined'" (click)="quick('')">All</button>
        <button [class.on]="f.status === 'Awaiting Approval'" (click)="quick('Awaiting Approval')">Awaiting approval <em [class.alert]="waitingCount() > 0">{{ waitingCount() }}</em></button>
        <button [class.on]="f.status === 'Declined'" (click)="quick('Declined')">Declined <em>{{ declinedCount() }}</em></button>
      </div>
    }
    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Customer, phone or enquiry ID" [(ngModel)]="f.search" (keyup.enter)="apply()" /></div>
        <select class="input" [(ngModel)]="f.category" (change)="apply()"><option value="">All categories</option>
          @for (c of categories; track c) { <option>{{ c }}</option> }</select>
        <select class="input" [(ngModel)]="f.status" (change)="apply()"><option value="">All statuses</option>
          @for (s of statuses; track s) { <option>{{ s }}</option> }</select>
        <select class="input" [(ngModel)]="f.priority" (change)="apply()"><option value="">All priorities</option>
          @for (p of priorities; track p) { <option>{{ p }}</option> }</select>
        <select class="input" [(ngModel)]="f.employee_id" (change)="apply()"><option value="">All employees</option>
          @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }</select>
        <input class="input" type="date" [(ngModel)]="f.from" (change)="apply()" title="From date" />
        <input class="input" type="date" [(ngModel)]="f.to" (change)="apply()" title="To date" />
        <label class="check small"><input type="checkbox" [(ngModel)]="f.open" (change)="apply()" /> Open only</label>
        <button class="btn ghost sm" (click)="reset()">Clear</button>
      </div>

      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>Enquiry</th><th>Customer</th><th>Category</th><th>Priority</th><th>Status</th><th>Assigned</th><th>Tasks</th><th>Expected</th><th>Follow-up</th>@if (auth.canDelete()) {<th></th>}
          </tr></thead>
          <tbody>
            @for (e of rows(); track e.enquiry_id) {
              <tr class="clickable" [class.overdue]="+(e.tasks_overdue ?? 0) > 0" (click)="open(e)">
                <td><div class="primary-cell">{{ e.enquiry_code }}</div><div class="sub">{{ e.call_datetime | dt }}</div></td>
                <td><div class="primary-cell">{{ e.customer_name }}</div><div class="sub">{{ e.phone_number }}{{ e.company_name ? ' · ' + e.company_name : '' }}</div></td>
                <td><div>{{ e.category }}</div><div class="sub ellipsis">{{ e.reason_for_call }}</div></td>
                <td><app-badge kind="priority" [value]="e.priority" /></td>
                <td><app-badge [value]="e.status" /></td>
                <td class="nowrap">{{ e.assigned_employee ?? '—' }}</td>
                <td class="nowrap mono">{{ e.tasks_completed }}/{{ e.task_count }}
                  @if (+(e.tasks_overdue ?? 0) > 0) { <span class="badge s-overdue plain">{{ e.tasks_overdue }} overdue</span> }</td>
                <td class="nowrap">{{ e.expected_completion_date | dt:'date' }}</td>
                <td class="nowrap">{{ e.follow_up_date | dt }}</td>
                @if (auth.canDelete()) {
                  <td><button class="btn ghost sm icon del" (click)="toDelete.set(e); $event.stopPropagation()" [title]="'Delete ' + e.enquiry_code"
                    [attr.aria-label]="'Delete ' + e.enquiry_code"><app-icon name="trash" [size]="15" /></button></td>
                }
              </tr>
            } @empty {
              <tr><td [attr.colspan]="auth.canDelete() ? 10 : 9"><div class="empty"><app-icon name="inbox" [size]="32" />{{ loading() ? 'Loading…' : 'No enquiries match these filters.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ total() }} enquiries</span>
        <div class="actions">
          <button class="btn sm" [disabled]="page() <= 1" (click)="go(page() - 1)"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ page() }} of {{ pages() }}</span>
          <button class="btn sm" [disabled]="page() >= pages()" (click)="go(page() + 1)"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>
    @if (toDelete(); as d) {
      <app-delete-enquiry-dialog [enquiry]="d" (deleted)="toDelete.set(null); load()" (cancelled)="toDelete.set(null)" />
    }`,
  styles: `.qtabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted); display: inline-flex; gap: 6px; align-items: center; }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); }
      em { font-style: normal; background: var(--gray-bg); color: var(--text); border-radius: 99px; padding: 0 7px; font-size: 11px; font-weight: 700; }
      em.alert { background: var(--amber); color: #fff; } }
    .del { color: var(--faint); } .del:hover { color: var(--red); background: var(--red-bg); } .ellipsis { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .badge { margin-left: 6px; }`,
})
export class EnquiryListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  protected auth = inject(AuthService);
  protected toDelete = signal<Enquiry | null>(null);

  protected categories = CATEGORIES;
  protected statuses = ENQUIRY_STATUSES;
  protected priorities = PRIORITIES;
  protected employees = signal<Employee[]>([]);
  protected rows = signal<Enquiry[]>([]);
  protected total = signal(0);
  protected page = signal(1);
  protected pages = signal(1);
  protected loading = signal(false);
  protected exporting = signal(false);
  protected waitingCount = signal(0);
  protected declinedCount = signal(0);
  protected f = this.blank();

  ngOnInit() {
    this.api.employees(true).subscribe(e => this.employees.set(e));
    this.route.queryParamMap.subscribe(q => {
      this.f = { ...this.blank(), ...Object.fromEntries(q.keys.map(k => [k, q.get(k) ?? ''])), open: q.get('open') === '1' };
      this.page.set(Number(q.get('page') ?? 1));
      this.load();
    });
  }

  private blank() {
    return { search: '', category: '', status: '', priority: '', employee_id: '', from: '', to: '', open: false as boolean };
  }

  private query() {
    return { ...this.f, open: this.f.open ? 1 : '' };
  }

  load() {
    this.loading.set(true);
    this.api.enquiries({ ...this.query(), page: this.page(), page_size: 15 }).subscribe({
      next: r => {
        this.rows.set(r.data); this.total.set(r.total);
        const x = r as unknown as { awaiting_approval?: number; declined?: number };
        this.waitingCount.set(x.awaiting_approval ?? 0); this.declinedCount.set(x.declined ?? 0);
        this.pages.set(Math.max(1, Math.ceil(r.total / r.page_size)));
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }

  apply() { this.navigate(1); }
  quick(status: string) { this.f = { ...this.f, status, open: false }; this.navigate(1); }
  go(p: number) { this.navigate(p); }
  reset() { this.f = this.blank(); this.navigate(1); }

  private navigate(page: number) {
    const qp: Record<string, string | number> = {};
    Object.entries(this.query()).forEach(([k, v]) => { if (v) qp[k] = v as string; });
    if (page > 1) qp['page'] = page;
    this.router.navigate([], { queryParams: qp });
  }

  open(e: Enquiry) { this.router.navigate(['/enquiries', e.enquiry_id]); }

  export() {
    this.exporting.set(true);
    this.api.download('enquiries/export', this.query(), 'enquiries.xlsx').subscribe({
      next: res => { saveBlob(res, 'enquiries.xlsx'); this.exporting.set(false); this.toast.success('Excel file downloaded'); },
      error: e => { this.exporting.set(false); this.toast.fromError(e, 'Export failed'); },
    });
  }
}
