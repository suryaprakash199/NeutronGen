import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Customer, GENERATOR_STATUSES, Generator } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

type Field = { key: keyof Generator; label: string; type?: 'text' | 'number' | 'date'; placeholder?: string; step?: string; unit?: string; required?: boolean };

/** Add / edit a customer generator (modal). */
@Component({
  selector: 'app-generator-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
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
    @media (max-width: 760px) { .three { grid-template-columns: 1fr 1fr; } }
    @media (max-width: 480px) { .three { grid-template-columns: 1fr; } }
    .picked { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #cfe5c9; background: var(--green-50); border-radius: 11px; color: var(--green-700); }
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

  protected sections: { title: string; fields: Field[] }[] = [
    { title: 'Generator', fields: [
      { key: 'generator_name', label: 'Generator name', required: true, placeholder: 'e.g. Main standby unit' },
      { key: 'brand', label: 'Brand', placeholder: 'Perkins, Cummins, CAT…' },
      { key: 'model', label: 'Model' },
      { key: 'kva_rating', label: 'Rating', type: 'number', step: '0.1', unit: 'kVA' },
      { key: 'serial_number', label: 'Serial number' },
      { key: 'engine_model', label: 'Engine model' },
    ] },
    { title: 'Filter part numbers', fields: [
      { key: 'air_filter_part_no', label: 'Air filter P/N', placeholder: 'e.g. CH11217' },
      { key: 'oil_filter_part_no', label: 'Oil filter P/N', placeholder: 'e.g. 2654407' },
      { key: 'fuel_filter_part_no', label: 'Fuel filter P/N', placeholder: 'e.g. 26560201' },
      { key: 'fuel_water_separator_part_no', label: 'Fuel/water separator P/N' },
    ] },
    { title: 'Capacities', fields: [
      { key: 'oil_capacity_litres', label: 'Oil capacity', type: 'number', step: '0.1', unit: 'litres' },
      { key: 'coolant_capacity_litres', label: 'Coolant capacity', type: 'number', step: '0.1', unit: 'litres' },
      { key: 'fuel_tank_capacity_litres', label: 'Fuel tank', type: 'number', step: '1', unit: 'litres' },
      { key: 'battery_spec', label: 'Battery', placeholder: 'e.g. 12V 100Ah' },
    ] },
    { title: 'Service & warranty', fields: [
      { key: 'site_location', label: 'Site / location' },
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
      this.selected.set({ customer_id: g.customer_id, customer_name: g.customer_name ?? '', phone_number: g.phone_number ?? '',
        company_name: g.company_name, created_at: '' });
    }
    if (this.customer()) { this.selected.set(this.customer()); this.lockCustomer.set(true); }
    this.search$.pipe(debounceTime(250), distinctUntilChanged(),
      switchMap(q => (q.trim().length >= 2 ? this.api.customers({ search: q, page_size: 8 }) : of({ data: [] as Customer[] }))),
    ).subscribe(r => this.results.set(r.data));
  }

  pick(c: Customer) { this.selected.set(c); this.results.set([]); this.customerSearch = ''; this.clear('customer_id'); }

  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  save() {
    const err: Record<string, string> = {};
    if (!this.selected()) err['customer_id'] = 'Select the customer who owns this generator';
    if (!String(this.model['generator_name'] ?? '').trim()) err['generator_name'] = 'Generator name is required';
    for (const k of ['kva_rating', 'oil_capacity_litres', 'coolant_capacity_litres', 'fuel_tank_capacity_litres', 'running_hours']) {
      const v = this.model[k];
      if (v !== null && v !== undefined && v !== '' && (isNaN(+v) || +v < 0)) err[k] = 'Enter a number (0 or more)';
    }
    if (this.model['last_service_date'] && this.model['next_service_date'] && this.model['next_service_date'] < this.model['last_service_date']) {
      err['next_service_date'] = 'Must be after the last service';
    }
    this.errors.set(err);
    if (Object.keys(err).length) { this.toast.error('Please correct the highlighted fields'); return; }

    const body: Record<string, any> = { customer_id: this.selected()!.customer_id };
    for (const sec of this.sections) for (const f of sec.fields) body[f.key] = this.model[f.key] === '' ? null : this.model[f.key] ?? null;
    body['status'] = this.model['status'] ?? 'Active';
    body['notes'] = this.model['notes'] ?? null;

    this.busy.set(true);
    const g = this.generator();
    (g ? this.api.updateGenerator(g.generator_id, body) : this.api.createGenerator(body)).subscribe({
      next: saved => { this.busy.set(false); this.toast.success(g ? 'Generator updated' : 'Generator added'); this.saved.emit(saved); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }
}
