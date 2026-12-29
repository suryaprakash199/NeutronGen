import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Customer, GENERATOR_STATUSES, Generator, Site } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { FilterEditorComponent, FilterRow } from '../../shared/filter-editor.component';

type Field = { key: keyof Generator; label: string; type?: 'text' | 'number' | 'date'; placeholder?: string; step?: string; unit?: string; required?: boolean };

/** Add / edit a customer generator (modal). */
@Component({
  selector: 'app-generator-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, FilterEditorComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <form class="modal wide" (click)="$event.stopPropagation()" (ngSubmit)="save()" novalidate role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3><app-icon name="generator" [size]="18" /> {{ generator() ? 'Edit generator' : 'Add generator' }}</h3>
          <button type="button" class="btn ghost icon" (click)="cancelled.emit()" aria-label="Close"><app-icon name="close" /></button>
        </div>
        <div class="modal-body">
          <!-- Customer -->
          <section>
            <h4>Customer</h4>
            @if (selected(); as c) {
              <div class="picked">
                <app-icon name="user" />
                <div class="grow"><b>{{ c.customer_name }}</b><div class="muted small">{{ c.phone_number }}{{ c.company_name ? ' · ' + c.company_name : '' }}</div></div>
                @if (!lockCustomer()) { <button type="button" class="btn sm" (click)="selected.set(null)">Change</button> }
              </div>
            } @else {
              <div class="field">
                <div class="search"><app-icon name="search" [size]="16" />
                  <input class="input" name="cs" [(ngModel)]="customerSearch" (ngModelChange)="search$.next($event)" autocomplete="off"
                    placeholder="Search customer by name or phone" [class.invalid]="errors()['customer_id']" /></div>
                @if (errors()['customer_id']) { <span class="error">{{ errors()['customer_id'] }}</span> }
              </div>
              @if (results().length) {
                <ul class="results">
                  @for (c of results(); track c.customer_id) {
                    <li><button type="button" (click)="pick(c)"><b>{{ c.customer_name }}</b><span>{{ c.phone_number }}</span>
                      <small>{{ c.company_name || '' }} {{ c.location ? '· ' + c.location : '' }}</small></button></li>
                  }
                </ul>
              }
            }
          </section>

          <!-- Site -->
          @if (selected()) {
            <section>
              <h4>Site <span class="req">*</span></h4>
              @if (lockSite() && siteId) {
                <div class="picked"><app-icon name="mapPin" /><div class="grow"><b>{{ siteName() }}</b></div></div>
              } @else {
                <div class="site-row">
                  <select class="input" name="site_id" [attr.name]="'site_id'" [(ngModel)]="siteId" (ngModelChange)="clear('site_id')" [class.invalid]="errors()['site_id']">
                    <option [ngValue]="null">— Select the site where it is installed —</option>
                    @for (st of sites(); track st.site_id) { <option [ngValue]="st.site_id">{{ st.site_name }}{{ st.town ? ' · ' + st.town : '' }}</option> }
                  </select>
                  <button type="button" class="btn sm" (click)="newSiteOpen.set(!newSiteOpen())"><app-icon name="plus" [size]="14" /> New site</button>
                </div>
                @if (newSiteOpen()) {
                  <div class="site-row new">
                    <input class="input" name="new_site_name" [attr.name]="'new_site_name'" [(ngModel)]="newSiteName" placeholder="New site name, e.g. Ruiru branch" />
                    <input class="input" name="new_site_town" [(ngModel)]="newSiteTown" placeholder="Town" />
                    <button type="button" class="btn sm primary" (click)="createSite()" [disabled]="!newSiteName.trim()">Add</button>
                  </div>
                }
                @if (errors()['site_id']) { <span class="error">{{ errors()['site_id'] }}</span> }
                @if (!sites().length && !newSiteOpen()) { <span class="hint small">This customer has no sites yet. Click "New site" to add one.</span> }
              }
            </section>
          }

          @for (sec of sections; track sec.title) {
            <section>
              <h4>{{ sec.title }}</h4>
              <div class="form-grid three">
                @for (f of sec.fields; track f.key) {
                  <div class="field">
                    <label [for]="'g-' + f.key">{{ f.label }} @if (f.required) { <span class="req">*</span> } @if (f.unit) { <span class="hint">({{ f.unit }})</span> }</label>
                    <input class="input" [id]="'g-' + f.key" [name]="f.key" [attr.name]="f.key" [type]="f.type ?? 'text'" [attr.step]="f.step ?? null" [attr.min]="f.type === 'number' ? 0 : null"
                      [(ngModel)]="model[f.key]" [placeholder]="f.placeholder ?? ''" [class.invalid]="errors()[f.key]" (input)="clear(f.key)" />
                    @if (errors()[f.key]) { <span class="error">{{ errors()[f.key] }}</span> }
                  </div>
                }
                @if (sec.title === 'Service & warranty') {
                  <div class="field"><label>Status</label>
                    <select class="input" name="status" [(ngModel)]="model['status']">
                      @for (s of statuses; track s) { <option>{{ s }}</option> }
                    </select></div>
                }
              </div>
            </section>
            @if (sec.title === 'Generator') {
              <section id="g-filters">
                <h4>Filters</h4>
                <p class="hint fhint">Add a row for each filter, with how many the generator takes. Add interchangeable numbers (other brands) as equivalents.</p>
                <app-filter-editor [(rows)]="filterRows" [errors]="errors()" />
              </section>
            }
          }
          <section>
            <h4>Other details</h4>
            <div class="field"><textarea class="input" name="notes" rows="3" [(ngModel)]="model['notes']"
              placeholder="Access instructions, special parts, belt sizes, contact on site…"></textarea></div>
          </section>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="busy()"><app-icon name="check" [size]="15" /> {{ busy() ? 'Saving…' : (generator() ? 'Save changes' : 'Add generator') }}</button>
        </div>
      </form>
    </div>`,
  styles: `
    .modal.wide { max-width: 860px; }
    section + section { border-top: 1px solid var(--border); padding-top: 14px; }
    h4 { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--green-700); margin: 0 0 10px; }
    .three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .fhint { margin: -4px 0 10px; }
    @media (max-width: 760px) { .three { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 480px) { .three { grid-template-columns: 1fr; } }
    .site-row { display: flex; gap: 8px; align-items: center; select, input { flex: 1; } }
    .site-row.new { margin-top: 8px; padding: 10px; border-radius: 10px; background: var(--green-50); }
    .picked { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #C9E5E2; background: var(--green-50); border-radius: 11px; color: var(--green-700); }
    .picked b { color: var(--text); } .grow { flex: 1; }
    .results { list-style: none; padding: 0; margin: 8px 0 0; border: 1px solid var(--border); border-radius: 11px; overflow: hidden; max-height: 220px; overflow-y: auto;
      button { width: 100%; display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; padding: 9px 12px; border: 0; border-top: 1px solid var(--border);
        background: #fff; text-align: left; font: inherit; cursor: pointer; &:hover { background: var(--green-50); } }
      li:first-child button { border-top: 0; } small { grid-column: 1 / -1; color: var(--muted); } span { color: var(--muted); } }`,
})
export class GeneratorFormComponent implements OnInit {
  readonly generator = input<Generator | null>(null);
  /** Pre-selected customer (e.g. when adding from the customer page) */
  readonly customer = input<Customer | null>(null);
  /** Pre-selected site (e.g. "Add generator at this site") */
  readonly site = input<Site | null>(null);
  readonly saved = output<Generator>();
  readonly cancelled = output<void>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected statuses = GENERATOR_STATUSES;
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected selected = signal<Customer | null>(null);
  protected lockCustomer = signal(false);
  protected results = signal<Customer[]>([]);
  protected customerSearch = '';
  protected search$ = new Subject<string>();
  protected model: Record<string, any> = { status: 'Active' };
  protected filterRows = signal<FilterRow[]>([]);
  protected sites = signal<Site[]>([]);
  protected siteId: number | null = null;
  protected lockSite = signal(false);
  protected newSiteOpen = signal(false);
  protected newSiteName = '';
  protected newSiteTown = '';
  protected siteName() { return this.site()?.site_name ?? this.sites().find(x => x.site_id === this.siteId)?.site_name ?? ''; }

  protected sections: { title: string; fields: Field[] }[] = [
    { title: 'Generator', fields: [
      { key: 'generator_name', label: 'Generator name', required: true, placeholder: 'e.g. Main standby unit' },
      { key: 'brand', label: 'Brand', placeholder: 'Perkins, Cummins, CAT…' },
      { key: 'model', label: 'Model' },
      { key: 'kva_rating', label: 'Rating', type: 'number', step: '0.1', unit: 'kVA' },
      { key: 'serial_number', label: 'Serial number' },
      { key: 'engine_model', label: 'Engine model' },
      { key: 'year_of_manufacture', label: 'Year of manufacture (YOM)', type: 'number', step: '1', placeholder: 'e.g. 2012' },
    ] },
    { title: 'Capacities', fields: [
      { key: 'oil_capacity_litres', label: 'Oil capacity', type: 'number', step: '0.1', unit: 'litres' },
      { key: 'coolant_capacity_litres', label: 'Coolant capacity', type: 'number', step: '0.1', unit: 'litres' },
      { key: 'fuel_tank_capacity_litres', label: 'Fuel tank', type: 'number', step: '1', unit: 'litres' },
      { key: 'battery_spec', label: 'Battery', placeholder: 'e.g. 12V 100Ah' },
    ] },
    { title: 'Service & warranty', fields: [
      { key: 'installation_date', label: 'Installation date', type: 'date' },
      { key: 'running_hours', label: 'Running hours', type: 'number', step: '1' },
      { key: 'last_service_date', label: 'Last service', type: 'date' },
      { key: 'next_service_date', label: 'Next service due', type: 'date' },
      { key: 'warranty_expiry', label: 'Warranty expiry', type: 'date' },
    ] },
  ];

  ngOnInit() {
    const g = this.generator();
    if (g) {
      this.model = { ...g };
      this.filterRows.set(FilterEditorComponent.toRows(g.filters));
      this.selected.set({ customer_id: g.customer_id, customer_name: g.customer_name ?? '', phone_number: g.phone_number ?? '',
        company_name: g.company_name, created_at: '' });
      this.siteId = g.site_id ?? null;
    }
    if (this.customer()) { this.selected.set(this.customer()); this.lockCustomer.set(true); }
    if (this.site()) { this.siteId = this.site()!.site_id; this.lockSite.set(true); }
    if (this.selected()) this.loadSites(this.selected()!.customer_id);
    this.search$.pipe(debounceTime(250), distinctUntilChanged(),
      switchMap(q => (q.trim().length >= 2 ? this.api.customers({ search: q, page_size: 8 }) : of({ data: [] as Customer[] }))),
    ).subscribe(r => this.results.set(r.data));
  }

  pick(c: Customer) {
    this.selected.set(c); this.results.set([]); this.customerSearch = ''; this.clear('customer_id');
    this.siteId = null; this.loadSites(c.customer_id);
  }

  private loadSites(customerId: number) {
    this.api.sites({ customer_id: customerId }).subscribe(list => {
      this.sites.set(list);
      if (!this.siteId && list.length === 1) this.siteId = list[0].site_id; // only one site: pick it
    });
  }

  createSite() {
    const c = this.selected();
    if (!c || !this.newSiteName.trim()) return;
    this.api.createSite({ customer_id: c.customer_id, site_name: this.newSiteName.trim(), town: this.newSiteTown.trim() || null }).subscribe({
      next: st => {
        this.sites.update(l => [...l, st]); this.siteId = st.site_id; this.clear('site_id');
        this.newSiteOpen.set(false); this.newSiteName = ''; this.newSiteTown = ''; this.toast.success(`Site "${st.site_name}" added`);
      },
      error: e => this.toast.fromError(e),
    });
  }

  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  save() {
    const err: Record<string, string> = {};
    if (!this.selected()) err['customer_id'] = 'Select the customer who owns this generator';
    else if (!this.siteId) err['site_id'] = 'Select the site where this generator is installed';
    if (!String(this.model['generator_name'] ?? '').trim()) err['generator_name'] = 'Generator name is required';
    for (const k of ['kva_rating', 'oil_capacity_litres', 'coolant_capacity_litres', 'fuel_tank_capacity_litres', 'running_hours', 'year_of_manufacture']) {
      const v = this.model[k];
      if (v !== null && v !== undefined && v !== '' && (isNaN(+v) || +v < 0)) err[k] = 'Enter a number (0 or more)';
    }
    if (this.model['last_service_date'] && this.model['next_service_date'] && this.model['next_service_date'] < this.model['last_service_date']) {
      err['next_service_date'] = 'Must be after the last service';
    }
    Object.assign(err, FilterEditorComponent.check(this.filterRows()));
    this.errors.set(err);
    if (Object.keys(err).length) {
      this.toast.error('Please correct the highlighted fields');
      if (Object.keys(err).every(k => k.startsWith('filters.'))) document.getElementById('g-filters')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const body: Record<string, any> = { customer_id: this.selected()!.customer_id, site_id: this.siteId };
    for (const sec of this.sections) for (const f of sec.fields) body[f.key] = this.model[f.key] === '' ? null : this.model[f.key] ?? null;
    body['status'] = this.model['status'] ?? 'Active';
    body['notes'] = this.model['notes'] ?? null;
    body['filters'] = FilterEditorComponent.toPayload(this.filterRows());

    this.busy.set(true);
    const g = this.generator();
    (g ? this.api.updateGenerator(g.generator_id, body) : this.api.createGenerator(body)).subscribe({
      next: saved => { this.busy.set(false); this.toast.success(g ? 'Generator updated' : 'Generator added'); this.saved.emit(saved); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }
}
