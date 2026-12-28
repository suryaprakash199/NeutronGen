import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { ContractPage, ContractSummary } from '../../core/models';
import { money } from '../../core/money';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

/** Annual service contracts: list with state tabs (Active, Ending soon, Expired …). */
@Component({
  selector: 'app-contract-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe],
  template: `
    <div class="page-head">
      <div><h1>Contracts</h1><p>Annual service contracts. GenTrack plans the visits, creates the job cards a week before each one, moves the next visit to follow each completed service and reminds you about invoices and renewals.</p></div>
      <div class="actions"><a class="btn primary" routerLink="/contracts/new"><app-icon name="plus" [size]="16" /> New Contract</a></div>
    </div>

    <div class="tabs">
      @for (t of tabs; track t.key) {
        <button [class.on]="f.state === t.key" (click)="f.state = t.key; go(1)">{{ t.label }}
          @if (count(t.key) !== null) { <em [class.alert]="(t.key === 'Expiring' || t.key === 'Expired') && count(t.key)! > 0">{{ count(t.key) }}</em> }
        </button>
      }
    </div>

    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Contract no., customer or generator" [(ngModel)]="f.search" (ngModelChange)="search$.next($event)" /></div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Contract</th><th>Customer</th><th>Generator</th><th>Period</th><th>Visits</th><th>Next visit</th><th class="r">Value</th><th>Status</th></tr></thead>
          <tbody>
            @for (c of page()?.data ?? []; track c.contract_id) {
              <tr class="clickable" (click)="router.navigate(['/contracts', c.contract_id])">
                <td class="nowrap"><div class="primary-cell">{{ c.contract_no }}</div><div class="sub">{{ c.title }}</div></td>
                <td>{{ c.customer }}</td>
                <td>{{ c.generator_name }}<div class="sub">{{ c.site_name }}{{ c.kva_rating ? ' · ' + (+c.kva_rating) + ' kVA' : '' }}</div></td>
                <td class="nowrap">{{ c.start_date | dt:'date' }}<div class="sub">to {{ c.end_date | dt:'date' }}</div></td>
                <td class="nowrap">{{ c.visits_done }} / {{ c.visit_count }} done<div class="sub">every {{ every(c) }}</div></td>
                <td class="nowrap">
                  @if (+c.overdue_visits > 0) { <span class="badge cv-overdue">{{ c.overdue_visits }} overdue</span> }
                  @else if (c.next_visit && c.status !== 'Cancelled') { {{ c.next_visit | dt:'date' }} }
                  @else { <span class="muted">–</span> }
                </td>
                <td class="r nowrap"><b>{{ c.currency === 'USD' ? 'USD' : 'Kshs' }} {{ money(c.contract_value) }}</b><div class="sub">{{ c.billing_cycle }}{{ c.vat_mode === 'Excluded' ? ' · +VAT' : '' }}</div></td>
                <td><span [class]="'badge ct-' + c.state.toLowerCase()">{{ stateLabel(c.state) }}</span></td>
              </tr>
            } @empty {
              <tr><td colspan="8"><div class="empty"><app-icon name="repeat" [size]="32" />{{ loading() ? 'Loading…' : 'No contracts here yet.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ page()?.total ?? 0 }} contracts</span>
        <div class="actions">
          <button class="btn sm" [disabled]="pg <= 1" (click)="go(pg - 1)" aria-label="Previous page"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ pg }}</span>
          <button class="btn sm" [disabled]="pg * 20 >= (page()?.total ?? 0)" (click)="go(pg + 1)" aria-label="Next page"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>`,
  styles: `
    .r { text-align: right; }
    .tabs { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted);
        display: inline-flex; gap: 6px; align-items: center; }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); }
      em { font-style: normal; background: var(--gray-bg); color: var(--text); border-radius: 99px; padding: 0 7px; font-size: 11px; font-weight: 700; }
      em.alert { background: var(--amber); color: #fff; } }`,
})
export class ContractListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);

  protected tabs = [{ key: 'Current', label: 'Current' }, { key: 'Expiring', label: 'Ending soon' }, { key: 'Upcoming', label: 'Starting later' },
    { key: 'Expired', label: 'Expired' }, { key: 'Renewed', label: 'Renewed' }, { key: 'Cancelled', label: 'Cancelled' }, { key: '', label: 'All' }];
  protected page = signal<ContractPage | null>(null);
  protected all = signal<Record<string, number>>({});
  protected loading = signal(false);
  protected money = money;
  protected f = { state: 'Current', search: '' };
  protected pg = 1;
  protected search$ = new Subject<string>();

  ngOnInit() {
    this.f.state = this.route.snapshot.queryParamMap.get('state') ?? 'Current';
    this.search$.pipe(debounceTime(300)).subscribe(() => this.go(1));
    this.load();
  }

  count(key: string): number | null {
    const c = this.all();
    if (!key) return Object.values(c).reduce((a, b) => a + b, 0);
    if (key === 'Current') return (c['Active'] ?? 0) + (c['Expiring'] ?? 0) + (c['Upcoming'] ?? 0);
    return c[key] ?? 0;
  }

  every(c: ContractSummary) { return c.interval_months == 1 ? 'month' : c.interval_months + ' months'; }
  stateLabel(s: string) { return s === 'Expiring' ? 'Ending soon' : s; }

  go(p: number) { this.pg = p; this.load(); }

  load() {
    this.loading.set(true);
    const state = this.f.state === 'Current' ? 'Current' : this.f.state;
    this.api.contracts({ search: this.f.search, state, page: this.pg, page_size: 20 }).subscribe({
      next: r => {
        this.page.set(r); this.loading.set(false);
        this.all.set(Object.fromEntries(r.counts.map(c => [c.label, Number(c.value)])));
      },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }
}
