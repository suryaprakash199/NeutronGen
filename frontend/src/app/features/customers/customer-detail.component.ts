import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Customer, ContractSummary } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { CustomerFormComponent } from './customer-form.component';
import { GeneratorFormComponent } from '../generators/generator-form.component';
import { SiteFormComponent } from './site-form.component';
import { GeneratorViewComponent } from '../generators/generator-view.component';
import { Generator, Site } from '../../core/models';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-customer-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BadgeComponent, DtPipe, CustomerFormComponent, GeneratorFormComponent, GeneratorViewComponent, SiteFormComponent],
  template: `
    @if (c(); as c) {
      <div class="page-head">
        <div>
          <a routerLink="/customers" class="back"><app-icon name="chevronLeft" [size]="14" /> Customers</a>
          <h1>{{ c.customer_type === 'Company' ? (c.company_name || c.customer_name) : c.customer_name }}
            <span class="ctype" [class.co]="c.customer_type === 'Company'">{{ c.customer_type === 'Company' ? 'Type B · Company' : 'Type A · Private' }}</span></h1>
          <p>@if (c.customer_type === 'Company' && c.customer_name !== c.company_name) { Contact: {{ c.customer_name }} · }
            KRA PIN <b class="mono">{{ c.kra_pin || 'not set' }}</b> · customer since {{ c.created_at | dt:'date' }}</p>
        </div>
        <div class="actions">
          @if (auth.canEdit(c.created_by)) { <button class="btn" (click)="editing.set(true)"><app-icon name="edit" [size]="16" /> Edit</button> }
          @if (auth.canDelete()) { <button class="btn danger" (click)="deleteCustomer(c)" title="Delete customer"><app-icon name="trash" [size]="16" /></button> }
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
        <div class="card">
          <div class="card-head"><h2>Payment</h2></div>
          <dl class="dl">
            <dt>KRA PIN</dt><dd class="mono">{{ c.kra_pin || '—' }}</dd>
            <dt>Contact person</dt><dd>{{ c.payment_contact_name || '—' }}</dd>
            <dt>Phone</dt><dd>@if (c.payment_contact_phone) { <a [href]="'tel:' + c.payment_contact_phone">{{ c.payment_contact_phone }}</a> } @else { — }</dd>
            <dt>Collect at</dt><dd>{{ c.payment_location || '—' }}</dd>
          </dl>
        </div>
        <div class="card stats">
          <div><b>{{ c.enquiries?.length ?? 0 }}</b><span>Total enquiries</span></div>
          <div><b>{{ openCount() }}</b><span>Open</span></div>
          <div><b>{{ (c.enquiries?.length ?? 0) - openCount() }}</b><span>Completed / closed</span></div>
        </div>
      </div>

      <div class="card gens">
        <div class="card-head">
          <h2><app-icon name="mapPin" [size]="18" /> Sites &amp; generators
            <span class="muted small">({{ c.sites?.length ?? 0 }} sites · {{ c.generators?.length ?? 0 }} generators)</span></h2>
          <button class="btn sm primary" (click)="editSite.set(null); siteForm.set(true)"><app-icon name="plus" [size]="14" /> Add site</button>
        </div>
        <div class="sites">
          @for (s of c.sites; track s.site_id) {
            <section class="site">
              <div class="site-head">
                <div class="site-title">
                  <span class="pin"><app-icon name="mapPin" [size]="16" /></span>
                  <div>
                    <b>{{ s.site_name }}</b>
                    <div class="muted small">{{ siteAddress(s) }}
                      @if (s.contact_person || s.contact_phone) { · {{ s.contact_person }} @if (s.contact_phone) { <a [href]="'tel:' + s.contact_phone">{{ s.contact_phone }}</a> } }</div>
                    @if (s.payment_contact_name || s.payment_contact_phone || s.payment_location) {
                      <div class="pay small"><app-icon name="download" [size]="12" /> Payment for this site:
                        {{ s.payment_contact_name }}@if (s.payment_contact_phone) { · <a [href]="'tel:' + s.payment_contact_phone">{{ s.payment_contact_phone }}</a> }@if (s.payment_location) { · collect at {{ s.payment_location }} }</div>
                    }
                  </div>
                </div>
                <div class="site-actions">
                  @if (s.maps_url) { <a class="btn ghost sm" [href]="s.maps_url" target="_blank" rel="noopener"><app-icon name="mapPin" [size]="14" /> Map</a> }
                  @if (auth.canEdit(s.created_by)) { <button class="btn ghost sm" (click)="editSite.set(s); siteForm.set(true)"><app-icon name="edit" [size]="14" /> Edit</button> }
                  @if (auth.canDelete() && !s.generators?.length) {
                    <button class="btn ghost sm icon del" (click)="deleteSite(s)" [attr.aria-label]="'Delete site ' + s.site_name"><app-icon name="trash" [size]="14" /></button>
                  }
                </div>
              </div>
              <div class="gen-grid">
                @for (g of s.generators; track g.generator_id) {
                  <button class="gen" (click)="viewGen.set(withCustomer(g, c))">
                    <div class="gen-top"><b>{{ g.generator_name }}</b><span class="badge" [class]="'badge g-' + g.status.toLowerCase().replace(' ', '-')">{{ g.status }}</span></div>
                    <span class="muted small">{{ g.brand }} {{ g.model }}{{ g.kva_rating ? ' · ' + (+g.kva_rating) + ' kVA' : '' }}{{ g.year_of_manufacture ? ' · YOM ' + g.year_of_manufacture : '' }}</span>
                    <div class="pns">
                      <span>Air <b>{{ g.air_filter_part_no || '—' }}</b></span>
                      <span>Oil <b>{{ g.oil_filter_part_no || '—' }}</b></span>
                      <span>Fuel <b>{{ g.fuel_filter_part_no || '—' }}</b></span>
                    </div>
                    <span class="small muted">Oil {{ g.oil_capacity_litres ? +g.oil_capacity_litres + ' L' : '—' }} · Coolant {{ g.coolant_capacity_litres ? +g.coolant_capacity_litres + ' L' : '—' }} · Next service {{ g.next_service_date | dt:'date' }}</span>
                  </button>
                }
                <button class="gen add" (click)="addGenAt.set(s); editGen.set(null); genForm.set(true)">
                  <app-icon name="plus" [size]="18" /><span>Add generator at this site</span>
                </button>
              </div>
            </section>
          } @empty {
            <div class="empty"><app-icon name="mapPin" [size]="30" />No sites yet. Add the customer's first site, then its generators.</div>
          }
        </div>
      </div>

      @if (auth.isManager()) {
        <div class="card">
          <div class="card-head"><h2><app-icon name="repeat" [size]="18" /> Service contracts</h2>
            <a class="btn sm" routerLink="/contracts/new" [queryParams]="{ customer_id: c.customer_id }"><app-icon name="plus" [size]="14" /> New contract</a></div>
          @if (contracts().length) {
            <div class="table-wrap">
              <table class="table">
                <thead><tr><th>Contract</th><th>Generator</th><th>Period</th><th>Visits</th><th>Next visit</th><th>Status</th></tr></thead>
                <tbody>
                  @for (k of contracts(); track k.contract_id) {
                    <tr class="clickable" (click)="router.navigate(['/contracts', k.contract_id])">
                      <td class="nowrap"><b>{{ k.contract_no }}</b><div class="sub">{{ k.title }}</div></td>
                      <td>{{ k.generator_name }}<div class="sub">every {{ +k.interval_months === 1 ? 'month' : k.interval_months + ' months' }}</div></td>
                      <td class="nowrap">{{ k.start_date | dt:'date' }} – {{ k.end_date | dt:'date' }}</td>
                      <td class="nowrap">{{ k.visits_done }} / {{ k.visit_count }} done</td>
                      <td class="nowrap">@if (+k.overdue_visits > 0) { <span class="badge cv-overdue">{{ k.overdue_visits }} overdue</span> } @else { {{ k.next_visit ? (k.next_visit | dt:'date') : '–' }} }</td>
                      <td><span [class]="'badge ct-' + k.state.toLowerCase()">{{ k.state === 'Expiring' ? 'Ending soon' : k.state }}</span></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else { <p class="muted small">No annual service contract yet. Each generator gets its own contract.</p> }
        </div>
      }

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
      @if (viewGen(); as v) {
        <app-generator-view [generator]="v" (closed)="viewGen.set(null)" (editClicked)="editGen.set(v); viewGen.set(null); genForm.set(true)" (deleteClicked)="deleteGen(v)" />
      }
      @if (genForm()) {
        <app-generator-form [generator]="editGen()" [customer]="editGen() ? null : c" [site]="editGen() ? null : addGenAt()" (saved)="genForm.set(false); load()" (cancelled)="genForm.set(false)" />
      }
      @if (siteForm()) {
        <app-site-form [customerId]="c.customer_id" [customerName]="c.customer_name" [site]="editSite()" (saved)="siteForm.set(false); load()" (cancelled)="siteForm.set(false)" />
      }
    } @else { <div class="spinner"></div> }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .top { grid-template-columns: 1.2fr 1.2fr 1fr; margin-bottom: 16px; }
    @media (max-width: 1200px) { .top { grid-template-columns: 1fr 1fr; } .top .stats { grid-column: 1 / -1; } }
    @media (max-width: 860px) { .top { grid-template-columns: 1fr; } }
    .gens { margin-bottom: 16px; }
    .sites { display: flex; flex-direction: column; gap: 14px; }
    .site { border: 1px solid var(--border); border-radius: 14px; padding: 12px; background: #fbfdfa; }
    .site-head { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
    .site-title { display: flex; gap: 10px; align-items: flex-start; b { font-size: 15px; } }
    .pin { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: var(--green-100); color: var(--green-700); flex-shrink: 0; }
    .site-actions { display: flex; gap: 4px; align-items: center; }
    .del { color: var(--faint); } .del:hover { color: var(--red); background: var(--red-bg); }
    .gen.add { align-items: center; justify-content: center; flex-direction: row; color: var(--green-700); border-style: dashed; min-height: 70px; font-weight: 500; }
    .gen-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
    .gen { text-align: left; font-family: var(--font); background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; cursor: pointer;
      display: flex; flex-direction: column; gap: 6px; &:hover { border-color: var(--green-300); background: var(--green-50); } }
    .gen-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; b { font-size: 14.5px; } }
    .pns { display: flex; flex-wrap: wrap; gap: 6px; span { font-size: 11.5px; color: var(--muted); background: var(--green-50); border: 1px solid #D3EBE8; border-radius: 7px; padding: 2px 7px; }
      b { font-family: ui-monospace, Consolas, monospace; color: var(--green-900); font-weight: 600; } }
    .ctype { font-size: 12px; font-weight: 600; vertical-align: middle; margin-left: 8px; padding: 3px 10px; border-radius: 99px; background: var(--gray-bg); color: var(--gray); }
    .ctype.co { background: var(--green-100); color: var(--green-700); }
    .mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; letter-spacing: .03em; }
    .pay { margin-top: 3px; color: var(--green-700); display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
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

  protected auth = inject(AuthService);
  protected viewGen = signal<Generator | null>(null);
  protected editGen = signal<Generator | null>(null);
  protected genForm = signal(false);
  protected siteForm = signal(false);
  protected editSite = signal<Site | null>(null);
  protected addGenAt = signal<Site | null>(null);

  protected contracts = signal<ContractSummary[]>([]);

  ngOnInit() {
    this.load();
    if (this.auth.isManager()) this.api.contracts({ customer_id: this.id(), page_size: 50 }).subscribe({ next: r => this.contracts.set(r.data), error: () => {} });
  }

  protected withCustomer(g: Generator, c: Customer): Generator {
    return { ...g, customer_name: c.customer_name, phone_number: c.phone_number, company_name: c.company_name };
  }

  protected siteAddress(s: Site) { return [s.address, s.town].filter(Boolean).join(', ') || 'No address yet'; }

  protected deleteCustomer(c: Customer) {
    if (!confirm(`Delete customer "${c.customer_name}"? This can't be undone.`)) return;
    this.api.deleteCustomer(c.customer_id).subscribe({
      next: r => { this.toast.success(r.message); this.router.navigate(['/customers'], { replaceUrl: true }); },
      error: e => this.toast.fromError(e),
    });
  }

  protected deleteSite(s: Site) {
    if (!confirm(`Delete site "${s.site_name}"?`)) return;
    this.api.deleteSite(s.site_id).subscribe({ next: r => { this.toast.success(r.message); this.load(); }, error: e => this.toast.fromError(e) });
  }

  protected deleteGen(g: Generator) {
    if (!confirm(`Delete generator "${g.generator_name}"? This can't be undone.`)) return;
    this.api.deleteGenerator(g.generator_id).subscribe({
      next: r => { this.toast.success(r.message); this.viewGen.set(null); this.load(); },
      error: e => this.toast.fromError(e),
    });
  }
  load() { this.api.customer(Number(this.id())).subscribe({ next: c => this.c.set(c), error: e => this.toast.fromError(e) }); }
}
