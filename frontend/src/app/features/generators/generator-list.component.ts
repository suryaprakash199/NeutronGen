import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { saveBlob } from '../../core/download';
import { GENERATOR_STATUSES, Generator, GeneratorPage, GeneratorFilter } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { GeneratorFormComponent } from './generator-form.component';
import { GeneratorViewComponent } from './generator-view.component';

@Component({
  selector: 'app-generator-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe, GeneratorFormComponent, GeneratorViewComponent],
  template: `
    <div class="page-head">
      <div><h1>Generators</h1><p>Every customer generator with its filter part numbers, capacities and service dates.</p></div>
      <div class="actions">
        <button class="btn" (click)="export()" [disabled]="exporting()"><app-icon name="download" [size]="16" /> Export to Excel</button>
        @if (!auth.isEmployee()) { <button class="btn primary" (click)="openForm(null)"><app-icon name="plus" [size]="16" /> Add Generator</button> }
      </div>
    </div>

    @if (page(); as p) {
      <div class="mini-stats">
        <button [class.on]="!f.service && !f.status" (click)="quick('', '')"><b>{{ p.stats.total }}</b><span>Total units</span></button>
        <button [class.on]="f.status === 'Active'" (click)="quick('', 'Active')"><b>{{ p.stats.active }}</b><span>Active</span></button>
        <button [class.on]="f.status === 'Under Repair'" (click)="quick('', 'Under Repair')" class="amber"><b>{{ p.stats.under_repair }}</b><span>Under repair</span></button>
        <button [class.on]="f.service === 'due30'" (click)="quick('due30', '')" class="blue"><b>{{ p.stats.service_due_30 }}</b><span>Service due in 30 days</span></button>
        <button [class.on]="f.service === 'overdue'" (click)="quick('overdue', '')" class="red"><b>{{ p.stats.service_overdue }}</b><span>Service overdue</span></button>
      </div>
    }

    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Search generator, customer, serial or filter part number" [(ngModel)]="f.search" (ngModelChange)="search$.next($event)" /></div>
        <select class="input" [(ngModel)]="f.brand" (change)="go(1)"><option value="">All brands</option>
          @for (b of page()?.brands ?? []; track b) { <option>{{ b }}</option> }</select>
        <select class="input" [(ngModel)]="f.status" (change)="go(1)"><option value="">All statuses</option>
          @for (s of statuses; track s) { <option>{{ s }}</option> }</select>
        <select class="input" [(ngModel)]="f.service" (change)="go(1)"><option value="">Any service date</option>
          <option value="due30">Due in 30 days</option><option value="overdue">Overdue</option></select>
        @if (f.customer_id) { <span class="chip">Customer filter <button (click)="f.customer_id = ''; go(1)" aria-label="Clear customer filter">×</button></span> }
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th>Generator</th><th>Customer / Site</th><th>Filters</th>
            <th>Oil / Coolant</th><th>Next service</th><th>Status</th><th></th>
          </tr></thead>
          <tbody>
            @for (g of page()?.data ?? []; track g.generator_id) {
              <tr class="clickable" [class.overdue]="+(g.service_overdue ?? 0)" (click)="viewing.set(g)">
                <td class="gcol"><div class="primary-cell">{{ g.generator_name }}</div><div class="sub">{{ g.brand }} {{ g.model }}{{ g.kva_rating ? ' · ' + (+g.kva_rating) + ' kVA' : '' }}</div>
                  @if (g.serial_number) { <div class="sub mono">S/N {{ g.serial_number }}</div> }</td>
                <td class="ccol">@if (auth.isEmployee()) { <b>{{ g.customer_name }}</b> } @else { <a [routerLink]="['/customers', g.customer_id]" (click)="$event.stopPropagation()">{{ g.customer_name }}</a> }<div class="sub">📍 {{ g.site_name || g.site_location || '—' }}{{ g.site_town ? ', ' + g.site_town : '' }}</div></td>
                <td class="fcol">
                  @for (f of g.filters ?? []; track $index) {
                    <span class="fchip" [title]="f.label + ': ' + f.part_no + (f.equivalents.length ? ' = ' + f.equivalents.join(', ') : '') + ' × ' + f.quantity">{{ short(f) }} ×{{ f.quantity }}</span>
                  } @empty { <span class="muted">—</span> }
                </td>
                <td class="mono nowrap">{{ num(g.oil_capacity_litres) }} / {{ num(g.coolant_capacity_litres) }} <span class="sub-inline">L</span></td>
                <td class="nowrap" [class.red]="+(g.service_overdue ?? 0)" [class.amberText]="+(g.service_due_soon ?? 0)">{{ g.next_service_date | dt:'date' }}
                  @if (+(g.service_overdue ?? 0)) { <div class="sub red">Overdue</div> } @else if (+(g.service_due_soon ?? 0)) { <div class="sub amberText">Due soon</div> }</td>
                <td><span class="badge" [class]="'badge g-' + g.status.toLowerCase().replace(' ', '-')">{{ g.status }}</span></td>
                <td class="nowrap">
                  @if (auth.canEdit(g.created_by)) {
                    <button class="btn ghost sm icon" title="Edit" (click)="openForm(g); $event.stopPropagation()" [attr.aria-label]="'Edit ' + g.generator_name"><app-icon name="edit" [size]="15" /></button>
                  }
                  @if (auth.canDelete()) {
                    <button class="btn ghost sm icon del" title="Delete" (click)="confirmDelete(g); $event.stopPropagation()" [attr.aria-label]="'Delete ' + g.generator_name"><app-icon name="trash" [size]="15" /></button>
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="9"><div class="empty"><app-icon name="generator" [size]="32" />{{ loading() ? 'Loading…' : 'No generators found.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ page()?.total ?? 0 }} generators</span>
        <div class="actions">
          <button class="btn sm" [disabled]="pg <= 1" (click)="go(pg - 1)"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ pg }}</span>
          <button class="btn sm" [disabled]="pg * 20 >= (page()?.total ?? 0)" (click)="go(pg + 1)"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>

    @if (viewing(); as v) {
      <app-generator-view [generator]="v" (closed)="viewing.set(null)" (editClicked)="viewing.set(null); openForm(v)" (deleteClicked)="confirmDelete(v)" />
    }
    @if (formOpen()) {
      <app-generator-form [generator]="editing()" (saved)="formOpen.set(false); load()" (cancelled)="formOpen.set(false)" />
    }`,
  styles: `
    .fcol { max-width: 260px; }
    .fchip { display: inline-block; background: var(--green-50); color: var(--green-800); border: 1px solid #D3EBE8; border-radius: 6px; padding: 1px 7px; margin: 0 4px 4px 0; font-size: 11.5px; white-space: nowrap; cursor: help; }
    .mini-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px;
      button { text-align: left; padding: 12px 14px; border-radius: 14px; border: 1px solid #E3ECEB; background: #fff; cursor: pointer; font-family: var(--font);
        display: flex; flex-direction: column; gap: 2px; transition: border-color .15s, box-shadow .15s;
        &:hover { border-color: var(--green-300); } &.on { border-color: var(--green-600); box-shadow: 0 0 0 3px rgba(18,124,122,.15); } }
      b { font-size: 24px; font-weight: 600; color: var(--green-800); } span { font-size: 12.5px; color: var(--muted); }
      .amber b { color: var(--amber); } .blue b { color: var(--blue); } .red b { color: var(--red); } }
    @media (max-width: 900px) { .mini-stats { grid-template-columns: repeat(2, 1fr); } }
    td.gcol { min-width: 180px; } td.ccol { min-width: 130px; }
    table.table th, table.table td { padding-left: 9px; padding-right: 9px; }
    table.table th:first-child, table.table td:first-child { padding-left: 18px; }
    table.table th { font-size: 11px; }
    .sub-inline { color: var(--faint); font-size: 11px; }
    .pn { font-family: ui-monospace, 'SF Mono', Consolas, monospace; font-size: 12px; white-space: nowrap; }
    .red { color: var(--red); } .amberText { color: var(--amber); }
    .del { color: var(--faint); } .del:hover { color: var(--red); background: var(--red-bg); }
    .chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 99px; background: var(--green-100); color: var(--green-800); font-size: 12.5px;
      button { border: 0; background: none; cursor: pointer; font-size: 15px; color: var(--green-800); } }`,
})
export class GeneratorListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);
  protected auth = inject(AuthService);

  protected statuses = GENERATOR_STATUSES;
  protected page = signal<GeneratorPage | null>(null);
  protected loading = signal(false);
  protected exporting = signal(false);
  protected viewing = signal<Generator | null>(null);
  protected editing = signal<Generator | null>(null);
  protected formOpen = signal(false);
  protected f = { search: '', brand: '', status: '', service: '', customer_id: '' };
  protected pg = 1;
  protected search$ = new Subject<string>();

  ngOnInit() {
    const q = this.route.snapshot.queryParamMap;
    this.f.customer_id = q.get('customer_id') ?? '';
    this.f.service = q.get('service') ?? '';
    this.search$.pipe(debounceTime(300)).subscribe(() => this.go(1));
    this.load();
  }

  quick(service: string, status: string) { this.f.service = service; this.f.status = status; this.go(1); }
  go(p: number) { this.pg = p; this.load(); }

  load() {
    this.loading.set(true);
    this.api.generators({ ...this.f, page: this.pg, page_size: 20 }).subscribe({
      next: r => { this.page.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }

  openForm(g: Generator | null) { this.editing.set(g); this.formOpen.set(true); }

  confirmDelete(g: Generator) {
    if (!confirm(`Delete generator "${g.generator_name}" (${g.customer_name})? This can't be undone.`)) return;
    this.api.deleteGenerator(g.generator_id).subscribe({
      next: r => { this.toast.success(r.message); this.viewing.set(null); this.load(); },
      error: e => this.toast.fromError(e),
    });
  }

  protected num(v?: number | string | null) { return v === null || v === undefined || v === '' ? '—' : +v; }

  export() {
    this.exporting.set(true);
    this.api.download('generators/export', this.f, 'generators.xlsx').subscribe({
      next: res => { saveBlob(res, 'generators.xlsx'); this.exporting.set(false); this.toast.success('Excel file downloaded'); },
      error: e => { this.exporting.set(false); this.toast.fromError(e, 'Export failed'); },
    });
  }

  /** "Air", "Oil", "Fuel/water", "Hydraulic" (+ position initial) for the compact chips */
  short(f: GeneratorFilter): string {
    const t = f.filter_type === 'Other' ? (f.other_name || 'Other') : f.filter_type === 'Fuel/water separator' ? 'Fuel/water' : f.filter_type === 'Crankcase breather' ? 'Breather' : f.filter_type;
    return f.position ? `${t} (${f.position})` : t;
  }
}
