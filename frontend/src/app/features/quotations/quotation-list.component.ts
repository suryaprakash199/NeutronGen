import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Employee, QuotationPage } from '../../core/models';
import { money } from '../../core/money';
import { QuotationSettingsComponent } from './quotation-settings.component';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-quotation-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe, QuotationSettingsComponent],
  template: `
    <div class="page-head">
      <div><h1>Quotations</h1><p>Quotations for enquiries on the NEK letterhead. Several per enquiry, with revisions (R1, R2).</p></div>
      <div class="actions">
        <button class="btn" (click)="settings.set(true)"><app-icon name="settings" [size]="16" /> Quotation settings</button>
        <a class="btn primary" routerLink="/quotations/new"><app-icon name="plus" [size]="16" /> New Quotation</a>
      </div>
    </div>

    <div class="tabs">
      @for (t of tabs; track t.key) {
        <button [class.on]="f.status === t.key" (click)="f.status = t.key; go(1)">{{ t.label }}
          @if (count(t.key) !== null) { <em [class.alert]="t.key === 'Sent' && count(t.key)! > 0">{{ count(t.key) }}</em> }
        </button>
      }
    </div>

    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Quotation no., customer, subject or enquiry" [(ngModel)]="f.search" (ngModelChange)="search$.next($event)" /></div>
        <input class="input" type="date" [(ngModel)]="f.from" (change)="go(1)" title="From" />
        <input class="input" type="date" [(ngModel)]="f.to" (change)="go(1)" title="To" />
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Quotation</th><th>Customer</th><th>Subject</th><th>Enquiry</th><th class="r">Total</th><th>Status</th></tr></thead>
          <tbody>
            @for (q of page()?.data ?? []; track q.quotation_id) {
              <tr class="clickable" (click)="router.navigate(['/quotations', q.quotation_id])">
                <td class="nowrap"><div class="primary-cell">{{ q.quote_no }}</div><div class="sub">{{ q.quote_date | dt:'date' }}</div></td>
                <td>{{ q.customer_type === 'Company' ? (q.company_name || q.customer_name) : q.customer_name }}</td>
                <td>{{ q.subject }}</td>
                <td class="nowrap">{{ q.enquiry_code }}<div class="sub">{{ q.enquiry_category }}</div></td>
                <td class="r nowrap"><b>{{ q.currency === 'USD' ? 'USD' : 'Kshs' }} {{ money(q.total) }}</b><div class="sub">{{ q.vat_mode === 'Added' ? 'incl. VAT' : '+VAT' }}</div></td>
                <td><span class="badge" [class]="'badge qs-' + q.status.toLowerCase()">{{ q.status }}</span></td>
              </tr>
            } @empty {
              <tr><td colspan="6"><div class="empty"><app-icon name="quote" [size]="32" />{{ loading() ? 'Loading…' : 'No quotations here yet.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ page()?.total ?? 0 }} quotations</span>
        <div class="actions">
          <button class="btn sm" [disabled]="pg <= 1" (click)="go(pg - 1)"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ pg }}</span>
          <button class="btn sm" [disabled]="pg * 20 >= (page()?.total ?? 0)" (click)="go(pg + 1)"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>
    @if (settings()) { <app-quotation-settings (closed)="settings.set(false)" /> }`,
  styles: `
    .r { text-align: right; }
    .tabs { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted);
        display: inline-flex; gap: 6px; align-items: center; }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); }
      em { font-style: normal; background: var(--gray-bg); color: var(--text); border-radius: 99px; padding: 0 7px; font-size: 11px; font-weight: 700; }
      em.alert { background: var(--amber); color: #fff; } }`,
})
export class QuotationListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);
  protected auth = inject(AuthService);

  protected tabs = [{ key: '', label: 'All' }, { key: 'Draft', label: 'Draft' }, { key: 'Sent', label: 'Sent (waiting)' },
    { key: 'Accepted', label: 'Accepted' }, { key: 'Rejected', label: 'Rejected' }];
  protected page = signal<QuotationPage | null>(null);
  protected settings = signal(false);
  protected money = money;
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
    this.api.quotations({ ...base, status: this.f.status, page: this.pg, page_size: 20 }).subscribe({
      next: r => { this.page.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
    // counts per status for the tabs (same filters, no status)
    this.api.quotations({ ...base, page_size: 5 }).subscribe(r =>
      this.all.set(Object.fromEntries(r.counts.map(c => [c.label, Number(c.value)]))));
  }
}
