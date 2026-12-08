import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Employee, JobCardPage } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-job-card-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe],
  template: `
    <div class="page-head">
      <div><h1>Job Cards</h1><p>Field service reports and technical checklists filled on site, with photo proof.</p></div>
      <a class="btn primary" routerLink="/job-cards/new"><app-icon name="plus" [size]="16" /> New Job Card</a>
    </div>

    <div class="tabs">
      @for (t of tabs; track t.key) {
        <button [class.on]="f.status === t.key" (click)="f.status = t.key; go(1)">{{ t.label }}
          @if (count(t.key) !== null) { <em [class.alert]="t.key === 'Completed' && auth.isManager() && count(t.key)! > 0">{{ count(t.key) }}</em> }
        </button>
      }
    </div>

    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Job no., customer, site, generator or serial" [(ngModel)]="f.search" (ngModelChange)="search$.next($event)" /></div>
        @if (auth.isManager()) {
          <select class="input" [(ngModel)]="f.employee_id" (change)="go(1)"><option value="">All technicians</option>
            @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }</select>
        }
        <input class="input" type="date" [(ngModel)]="f.from" (change)="go(1)" title="From" />
        <input class="input" type="date" [(ngModel)]="f.to" (change)="go(1)" title="To" />
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Job card</th><th>Customer / Site</th><th>Generator</th><th>Visit</th><th>Technician</th><th>Photos</th><th>Status</th></tr></thead>
          <tbody>
            @for (j of page()?.data ?? []; track j.job_card_id) {
              <tr class="clickable" (click)="router.navigate(['/job-cards', j.job_card_id])">
                <td><div class="primary-cell">{{ j.job_no }}</div><div class="sub">{{ j.job_date | dt:'date' }}</div></td>
                <td><div>{{ j.customer_name }}</div><div class="sub">📍 {{ j.site_name || '—' }}</div></td>
                <td><div>{{ j.generator_name }}</div><div class="sub">{{ j.brand }} {{ j.kva_rating ? (+j.kva_rating) + ' kVA' : '' }}</div></td>
                <td class="nowrap">{{ j.visit_type }}@if (j.enquiry_code) {<div class="sub">{{ j.enquiry_code }}</div>}</td>
                <td class="nowrap">{{ j.assigned_employee || '—' }}</td>
                <td class="mono">{{ j.photo_count }}</td>
                <td><span class="badge" [class]="'badge jc-' + j.status.toLowerCase().replace(' ', '-')">{{ j.status }}</span></td>
              </tr>
            } @empty {
              <tr><td colspan="7"><div class="empty"><app-icon name="doc" [size]="32" />{{ loading() ? 'Loading…' : 'No job cards here yet.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ page()?.total ?? 0 }} job cards</span>
        <div class="actions">
          <button class="btn sm" [disabled]="pg <= 1" (click)="go(pg - 1)"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ pg }}</span>
          <button class="btn sm" [disabled]="pg * 20 >= (page()?.total ?? 0)" (click)="go(pg + 1)"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>`,
  styles: `
    .tabs { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted);
        display: inline-flex; gap: 6px; align-items: center; }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); }
      em { font-style: normal; background: var(--gray-bg); color: var(--text); border-radius: 99px; padding: 0 7px; font-size: 11px; font-weight: 700; }
      em.alert { background: var(--amber); color: #fff; } }`,
})
export class JobCardListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);
  protected auth = inject(AuthService);

  protected tabs = [
    { key: '', label: 'All' }, { key: 'Open', label: 'Open' }, { key: 'In Progress', label: 'In Progress' },
    { key: 'Completed', label: 'Awaiting approval' }, { key: 'Approved', label: 'Approved' },
  ];
  protected page = signal<JobCardPage | null>(null);
  protected all = signal<Record<string, number>>({});
  protected employees = signal<Employee[]>([]);
  protected loading = signal(false);
  protected f = { status: '', search: '', employee_id: '', from: '', to: '' };
  protected pg = 1;
  protected search$ = new Subject<string>();

  ngOnInit() {
    const q = this.route.snapshot.queryParamMap;
    this.f.status = q.get('status') ?? '';
    this.f.employee_id = q.get('employee_id') ?? '';
    if (this.auth.isManager()) this.api.employees(true).subscribe(e => this.employees.set(e));
    this.search$.pipe(debounceTime(300)).subscribe(() => this.go(1));
    this.load();
  }

  count(key: string): number | null {
    const c = this.all();
    if (!key) return Object.values(c).reduce((a, b) => a + b, 0);
    return c[key] ?? 0;
  }

  go(p: number) { this.pg = p; this.load(); }

  load() {
    this.loading.set(true);
    const base = { search: this.f.search, employee_id: this.f.employee_id, from: this.f.from, to: this.f.to };
    this.api.jobCards({ ...base, status: this.f.status, page: this.pg, page_size: 20 }).subscribe({
      next: r => { this.page.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
    // counts per status for the tabs (same filters, no status)
    this.api.jobCards({ ...base, page_size: 5 }).subscribe(r =>
      this.all.set(Object.fromEntries(r.counts.map(c => [c.label, Number(c.value)]))));
  }
}
