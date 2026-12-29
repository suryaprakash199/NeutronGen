import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { goBack } from '../../core/back';
import { Contract, ContractSummary, Customer, Employee, Generator } from '../../core/models';
import { money } from '../../core/money';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

type Mode = 'new' | 'edit' | 'renew';
interface GenOption { generator_id: number; generator_name: string; site_name?: string | null; detail: string; status: string; }

/** Same date maths as the server: add months, keeping the day but not past the month end. */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}
export function minusDay(date: string): string {
  const t = new Date(date + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10);
}
export function plusDay(date: string): string {
  const t = new Date(date + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10);
}
export function datesEvery(start: string, end: string, months: number): string[] {
  const out: string[] = [];
  if (!start || !end || !months) return out;
  for (let i = 0; i < 120; i++) { const d = addMonths(start, i * months); if (d > end) break; out.push(d); }
  return out;
}
const CYCLE: Record<string, number> = { Yearly: 12, 'Half-yearly': 6, Quarterly: 3, Monthly: 1 };

/** New contract, edit, or renew for the next year (prefilled from the old one). */
@Component({
  selector: 'app-contract-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe],
  template: `
    <div class="page-head">
      <div>
        <a href="/contracts" class="back" (click)="$event.preventDefault(); back()"><app-icon name="chevronLeft" [size]="14" /> Back</a>
        <h1>{{ mode === 'new' ? 'New contract' : mode === 'edit' ? 'Edit ' + (old()?.contract_no ?? '') : 'Renew ' + (old()?.contract_no ?? '') }}</h1>
        <p>{{ mode === 'renew' ? 'A new contract for the next period with the same number. Change the price or frequency if needed.'
          : 'GenTrack plans the service visits and the billing from these details. When a visit is done, the next ones follow that date.' }}</p>
      </div>
    </div>

    @if (mode === 'edit') {
      <div class="alert info"><app-icon name="alert" [size]="16" /> Changing the dates or frequency re-plans only the visits that have no job cards yet (from the last visit done); done visits and invoiced or paid instalments are kept.</div>
    }

    <form class="layout" (ngSubmit)="save()" novalidate>
      <div class="col">
        <section class="card">
          <div class="card-head"><h2><app-icon name="user" [size]="18" /> Customer</h2></div>
          <div class="field" id="err-customer_id">
            @if (customer(); as c) {
              <div class="picked"><app-icon name="building" /><div class="grow"><b>{{ c.company_name || c.customer_name }}</b>
                <div class="muted small">{{ c.customer_name }} · {{ c.phone_number }}</div></div>
                @if (mode === 'new') { <button type="button" class="btn sm" (click)="resetCustomer()">Change</button> }</div>
            } @else {
              <div class="search"><app-icon name="search" [size]="16" />
                <input class="input" name="cs" [(ngModel)]="customerSearch" (ngModelChange)="search$.next($event)" autocomplete="off"
                  placeholder="Search customer by name, company or phone" [class.invalid]="errors()['customer_id']" aria-label="Search customer" /></div>
              @if (results().length) {
                <ul class="results">
                  @for (c of results(); track c.customer_id) {
                    <li><button type="button" (click)="pickCustomer(c.customer_id)"><b>{{ c.company_name || c.customer_name }}</b><span>{{ c.phone_number }}</span></button></li>
                  }
                </ul>
              }
              @if (errors()['customer_id']) { <span class="error">{{ errors()['customer_id'] }}</span> }
            }
          </div>
        </section>

        <section class="card" id="err-generator_id">
          <div class="card-head"><h2><app-icon name="generator" [size]="18" /> Generator</h2>
            <span class="muted small">One generator per contract</span></div>
          @if (!customer()) { <p class="muted">Choose the customer first.</p> }
          @else if (!gens().length) { <p class="muted">This customer has no generators yet. <a [routerLink]="['/customers', customer()!.customer_id]">Add them on the customer page</a>, then come back.</p> }
          @else {
            <div class="gens" role="radiogroup" aria-label="Generator">
              @for (g of gens(); track g.generator_id) {
                <label class="gen" [class.on]="generatorId() === g.generator_id" [class.taken]="takenBy(g.generator_id)">
                  <input type="radio" name="gen" [checked]="generatorId() === g.generator_id" (change)="pickGen(g.generator_id)"
                    [disabled]="mode !== 'new' || !!takenBy(g.generator_id)" />
                  <div><b>{{ g.generator_name }}</b><span>{{ g.detail }}</span>
                    @if (takenBy(g.generator_id); as t) { <span class="tk">Has contract {{ t }}</span> }</div>
                  @if (g.status !== 'Active') { <em>{{ g.status }}</em> }
                </label>
              }
            </div>
            <p class="hint">@if (mode === 'new') { Each visit makes one job card for this generator. Use <b>Save and add another generator</b> for the customer’s other generators. } @else { The generator of a contract does not change; make a new contract for another generator. }</p>
          }
          @if (errors()['generator_id']) { <span class="error">{{ errors()['generator_id'] }}</span> }
        </section>

        <section class="card">
          <div class="card-head"><h2><app-icon name="calendar" [size]="18" /> Period and services</h2></div>
          <div class="form-grid">
            <div class="field full"><label for="ct-title">Title</label>
              <input id="ct-title" class="input" name="title" [(ngModel)]="f.title" placeholder="Annual maintenance contract" /></div>
            <div class="field" id="err-start_date"><label for="ct-start">Start date <span class="req">*</span></label>
              <input id="ct-start" class="input" type="date" name="start" [(ngModel)]="f.start_date" (ngModelChange)="startChanged()" [class.invalid]="errors()['start_date']" />
              @if (errors()['start_date']) { <span class="error">{{ errors()['start_date'] }}</span> }</div>
            <div class="field" id="err-end_date"><label for="ct-end">End date <span class="req">*</span></label>
              <input id="ct-end" class="input" type="date" name="end" [(ngModel)]="f.end_date" (ngModelChange)="endTouched = true; recalc()" [class.invalid]="errors()['end_date']" />
              @if (errors()['end_date']) { <span class="error">{{ errors()['end_date'] }}</span> } @else { <span class="hint">One year unless you change it</span> }</div>
            <div class="field" id="err-interval_months"><label for="ct-int">Service every <span class="req">*</span></label>
              <select id="ct-int" class="input" name="int" [(ngModel)]="f.interval_months" (ngModelChange)="recalc()">
                @for (n of intervals; track n) { <option [ngValue]="n">{{ n === 1 ? 'month' : n + ' months' }}</option> }
              </select></div>
            <div class="field"><label for="ct-lead">Create job cards</label>
              <select id="ct-lead" class="input" name="lead" [(ngModel)]="f.lead_days">
                @for (n of leads; track n) { <option [ngValue]="n">{{ n === 0 ? 'on the visit day' : n + ' days before the visit' }}</option> }
              </select></div>
            <div class="field full"><label for="ct-emp">Engineer for the visits <span class="muted small">(optional; you can change it on each job card)</span></label>
              <select id="ct-emp" class="input" name="emp" [(ngModel)]="f.default_employee_id">
                <option [ngValue]="null">Assign later</option>
                @for (e of employees(); track e.employee_id) { <option [ngValue]="e.employee_id">{{ e.full_name }} · {{ e.role }}</option> }
              </select></div>
          </div>
          @if (plan().length) {
            <div class="plan"><b>{{ plan().length }} visit{{ plan().length === 1 ? '' : 's' }}:</b>&nbsp;
              @for (d of plan(); track d; let last = $last) { <span [class.past]="d < today">{{ d | dt:'date' }}</span>@if (!last) { <i>·</i> } }
            </div>
            @if (lastService(); as ls) {
              <p class="hint">Visit 1 follows the last service of {{ old()?.contract_no }} ({{ ls.done ? 'done' : 'planned for' }} {{ ls.date | dt:'date' }}{{ ls.done ? '' : ', not done yet' }}){{ ls.done ? '.' : '. The dates move again when it is done.' }}</p>
            }
            @if (pastCount() > 0 && mode !== 'edit') { <p class="hint warnline">{{ pastCount() }} visit date{{ pastCount() === 1 ? ' is' : 's are' }} already past: they are listed as skipped, and you can mark them done if they were carried out.</p> }
          }
        </section>

      </div>

      <div class="col">
        <section class="card">
          <div class="card-head"><h2><app-icon name="report" [size]="18" /> Value and billing</h2></div>
          <div class="form-grid">
            <div class="field" id="err-contract_value"><label for="ct-val">Contract value (per year) <span class="req">*</span></label>
              <input id="ct-val" class="input" type="number" min="0" step="0.01" name="val" [(ngModel)]="f.contract_value" (ngModelChange)="recalc()" [class.invalid]="errors()['contract_value']" />
              @if (errors()['contract_value']) { <span class="error">{{ errors()['contract_value'] }}</span> }</div>
            <div class="field"><label for="ct-cur">Currency</label>
              <select id="ct-cur" class="input" name="cur" [(ngModel)]="f.currency"><option value="KES">KES (Kshs)</option><option value="USD">USD</option></select></div>
            <div class="field"><label for="ct-vat">VAT</label>
              <select id="ct-vat" class="input" name="vat" [(ngModel)]="f.vat_mode"><option value="Excluded">+VAT (value excludes VAT)</option><option value="Included">Value includes VAT</option></select></div>
            <div class="field"><label for="ct-bill">Billing</label>
              <select id="ct-bill" class="input" name="bill" [(ngModel)]="f.billing_cycle" (ngModelChange)="recalc()">
                <option>Yearly</option><option>Half-yearly</option><option>Quarterly</option><option>Monthly</option></select></div>
          </div>
          @if (bills().length && +f.contract_value > 0) {
            <p class="plan"><b>{{ bills().length }} invoice{{ bills().length === 1 ? '' : 's' }}</b> of about {{ f.currency === 'USD' ? 'USD' : 'Kshs' }} {{ money(+f.contract_value / bills().length) }}
              · first due {{ bills()[0] | dt:'date' }}</p>
          }
          <p class="hint">You get a reminder on each due date. Invoices are made in your accounts system; mark them invoiced and paid here.</p>
        </section>

        <section class="card">
          <div class="card-head"><h2><app-icon name="doc" [size]="18" /> Signed contract and notes</h2></div>
          <div class="field">
            @if (mode === 'edit' && old()?.has_document && !file) { <p class="small">Current file: <b>{{ old()?.document_name }}</b> (choose a new file to replace it)</p> }
            <label class="filepick"><app-icon name="download" [size]="16" /> {{ file ? file.name : 'Choose PDF or photo of the signed contract' }}
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" (change)="pickFile($event)" /></label>
            <span class="hint">Optional · PDF, JPG or PNG up to 10 MB</span>
          </div>
          <div class="gap"></div>
          <div class="field"><label for="ct-notes">Notes</label>
            <textarea id="ct-notes" class="input" rows="4" name="notes" [(ngModel)]="f.notes" placeholder="e.g. Includes oil and filters; parts above Kshs 20,000 quoted separately"></textarea></div>
        </section>

        <div class="foot">
          <button type="button" class="btn" (click)="back()">Cancel</button>
          @if (mode === 'new') { <button type="button" class="btn" (click)="save(true)" [disabled]="busy()">Save and add another generator</button> }
          <button class="btn primary" type="submit" [disabled]="busy()"><app-icon name="check" [size]="16" />
            {{ busy() ? 'Saving…' : mode === 'renew' ? 'Renew contract' : mode === 'edit' ? 'Save changes' : 'Create contract' }}</button>
        </div>
      </div>
    </form>`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .layout { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; align-items: start;
      @media (max-width: 1000px) { grid-template-columns: 1fr; } }
    .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    .card-head { display: flex; align-items: center; justify-content: space-between; }
    .picked { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #C9E5E2; background: var(--green-50); border-radius: 11px; color: var(--green-700); b { color: var(--text); } }
    .grow { flex: 1; }
    .results { list-style: none; padding: 0; margin: 6px 0 0; border: 1px solid var(--border); border-radius: 11px; overflow: hidden;
      button { width: 100%; display: flex; justify-content: space-between; padding: 10px 12px; border: 0; border-top: 1px solid var(--border); background: #fff; font: inherit; cursor: pointer;
        &:hover { background: var(--green-50); } span { color: var(--muted); } }
      li:first-child button { border-top: 0; } }
    .plan { margin: 14px 0 0; padding: 10px 12px; border-radius: 10px; background: var(--green-50); border: 1px solid #D3EBE8; font-size: 13px; line-height: 1.7;
      span.past { color: var(--faint); text-decoration: line-through; } i { color: var(--faint); font-style: normal; margin: 0 4px; } }
    .warnline { color: var(--amber); }
    .gens { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; }
    .gen.taken { opacity: .6; cursor: not-allowed; }
    .tk { color: var(--amber) !important; font-weight: 500; }
    .gen { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 11px; cursor: pointer; background: #fff;
      div { display: flex; flex-direction: column; min-width: 0; flex: 1; } span { font-size: 12px; color: var(--muted); }
      em { font-style: normal; font-size: 11px; color: var(--amber); }
      &.on { border-color: var(--green-500); background: var(--green-50); }
      input { width: 17px; height: 17px; accent-color: var(--green-600); } }
    .filepick { display: flex; align-items: center; gap: 8px; padding: 12px; border: 1px dashed var(--border-strong); border-radius: 11px; cursor: pointer; color: var(--green-700); font-weight: 500;
      input { display: none; } &:hover { background: var(--green-50); } }
    .gap { height: 12px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; }`,
})
export class ContractFormComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected mode: Mode = 'new';
  protected old = signal<Contract | null>(null);
  protected customer = signal<Customer | null>(null);
  protected gens = signal<GenOption[]>([]);
  protected generatorId = signal<number | null>(null);
  protected others = signal<ContractSummary[]>([]);
  protected employees = signal<Employee[]>([]);
  protected results = signal<Customer[]>([]);
  protected errors = signal<Record<string, string>>({});
  protected busy = signal(false);
  protected money = money;
  protected today = new Date().toISOString().slice(0, 10);
  protected intervals = [1, 2, 3, 4, 6, 12];
  protected leads = [0, 3, 5, 7, 10, 14, 21, 30];
  protected customerSearch = '';
  protected search$ = new Subject<string>();
  protected endTouched = false;
  protected file: File | null = null;
  protected f = {
    title: 'Annual maintenance contract', start_date: '', end_date: '', interval_months: 3, lead_days: 7,
    default_employee_id: null as number | null, contract_value: '' as number | string, currency: 'KES', vat_mode: 'Excluded',
    billing_cycle: 'Yearly', notes: '',
  };
  private tick = signal(0);
  /** Renewal: the previous contract's last service (done date, or planned date while still open) */
  protected lastService = computed(() => {
    const o = this.old();
    if (this.mode !== 'renew' || !o) return null;
    const v = [...o.visits].reverse().find(x => x.status !== 'Skipped');
    if (!v) return null;
    return v.status === 'Done' && v.done_date ? { date: v.done_date, done: true } : { date: v.planned_date, done: false };
  });
  protected plan = computed(() => {
    this.tick();
    const months = +this.f.interval_months;
    const base = datesEvery(this.f.start_date, this.f.end_date, months);
    const last = this.lastService();
    if (!last || !base.length) return base;
    const first = addMonths(last.date, months);
    if (first < this.f.start_date) return base;
    return base.map((_, i) => addMonths(last.date, (i + 1) * months));
  });
  protected pastCount = computed(() => this.plan().filter(d => d < this.today).length);
  protected bills = computed(() => { this.tick(); return datesEvery(this.f.start_date, this.f.end_date, CYCLE[this.f.billing_cycle] ?? 12); });

  ngOnInit() {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.mode = this.route.snapshot.data['mode'] ?? 'new';
    this.api.employees(true).subscribe(e => this.employees.set(e));
    this.search$.pipe(
      debounceTime(250),
      switchMap(q => (q.trim().length >= 2 ? this.api.customers({ search: q, page_size: 8 }) : of({ data: [] as Customer[] }))),
    ).subscribe(r => this.results.set(r.data));

    if (this.mode === 'new') {
      const start = new Date(); start.setDate(1); start.setMonth(start.getMonth() + 1);
      this.f.start_date = start.toISOString().slice(0, 10).replace(/-\d\d$/, '-01');
      this.f.end_date = minusDay(addMonths(this.f.start_date, 12));
      const cid = Number(this.route.snapshot.queryParamMap.get('customer_id'));
      if (cid) this.pickCustomer(cid);
      this.recalc();
      return;
    }
    this.api.contract(id).subscribe({
      next: c => {
        this.old.set(c);
        Object.assign(this.f, {
          title: c.title, interval_months: +c.interval_months, lead_days: +c.lead_days, default_employee_id: c.default_employee_id ?? null,
          contract_value: c.contract_value, currency: c.currency, vat_mode: c.vat_mode, billing_cycle: c.billing_cycle,
          notes: this.mode === 'renew' ? '' : (c.notes ?? ''),
        });
        if (this.mode === 'renew') {
          this.f.start_date = plusDay(c.end_date);
          this.f.end_date = minusDay(addMonths(this.f.start_date, 12));
        } else {
          this.f.start_date = c.start_date; this.f.end_date = c.end_date; this.endTouched = true;
        }
        this.generatorId.set(c.generator_id);
        this.pickCustomer(c.customer_id, true);
        this.recalc();
      },
      error: e => this.toast.fromError(e),
    });
  }

  back() { goBack(this.router, this.old() ? ['/contracts', this.old()!.contract_id] : ['/contracts']); }

  pickCustomer(customerId: number, keepCovered = false) {
    this.results.set([]); this.customerSearch = '';
    this.errors.update(e => { const { customer_id, ...rest } = e; return rest; });
    this.api.customer(customerId).subscribe(c => {
      this.customer.set(c);
      const sites = new Map((c.sites ?? []).map(s => [s.site_id, s.site_name]));
      const list: GenOption[] = (c.generators ?? []).map((g: Generator) => ({
        generator_id: g.generator_id, generator_name: g.generator_name, status: g.status ?? 'Active',
        site_name: g.site_id ? sites.get(g.site_id) : null,
        detail: [g.site_id ? sites.get(g.site_id) : null, g.kva_rating ? `${+g.kva_rating} kVA` : null, g.brand].filter(Boolean).join(' · '),
      }));
      this.gens.set(list);
      this.api.contracts({ customer_id: customerId, page_size: 100 }).subscribe(r => {
        this.others.set(r.data);
        if (!keepCovered) {
          const free = list.filter(g => g.status !== 'Decommissioned' && !this.takenBy(g.generator_id));
          this.generatorId.set(free.length === 1 ? free[0].generator_id : null);
        }
      });
    });
  }

  resetCustomer() { this.customer.set(null); this.gens.set([]); this.generatorId.set(null); this.others.set([]); }

  pickGen(id: number) {
    this.generatorId.set(id);
    this.errors.update(e => { const { generator_id, ...rest } = e; return rest; });
  }

  /** Contract number if this generator already has another contract overlapping the chosen period */
  takenBy(genId: number): string | null {
    this.tick();
    const mine = this.old()?.contract_id;
    const hit = this.others().find(c => c.generator_id === genId && c.status !== 'Cancelled' && c.contract_id !== mine
      && (this.mode !== 'renew' || c.contract_id !== mine)
      && c.start_date <= (this.f.end_date || '9999') && c.end_date >= (this.f.start_date || '0000'));
    return hit ? hit.contract_no : null;
  }

  startChanged() {
    if (!this.endTouched && this.f.start_date) this.f.end_date = minusDay(addMonths(this.f.start_date, 12));
    this.recalc();
  }
  recalc() { this.tick.update(n => n + 1); }

  pickFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (file && file.size > 10 * 1024 * 1024) { this.toast.error('The file must be 10 MB or smaller'); input.value = ''; return; }
    this.file = file;
  }

  save(another = false) {
    if (!this.customer()) { this.errors.set({ customer_id: 'Select a customer' }); return; }
    if (!this.generatorId()) {
      this.errors.set({ generator_id: 'Choose the generator for this contract' });
      document.getElementById('err-generator_id')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const body = { ...this.f, customer_id: this.customer()!.customer_id, generator_id: this.generatorId() };
    this.busy.set(true); this.errors.set({});
    const old = this.old();
    const req = this.mode === 'edit' ? this.api.saveContract(old!.contract_id, body)
      : this.mode === 'renew' ? this.api.renewContract(old!.contract_id, body) : this.api.createContract(body);
    req.subscribe({
      next: c => {
        const done = () => {
          this.busy.set(false);
          if (another) {
            this.toast.success(`Contract ${c.contract_no} created for ${c.generator_name}. Now choose the next generator.`);
            this.file = null; this.generatorId.set(null);
            this.pickCustomer(this.customer()!.customer_id, true);
            document.querySelector('.content, main')?.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          this.toast.success(this.mode === 'renew' ? `Renewed as ${c.contract_no}` : this.mode === 'edit' ? 'Contract saved' : `Contract ${c.contract_no} created`);
          this.router.navigate(['/contracts', c.contract_id], { replaceUrl: true });
        };
        if (this.file) {
          this.api.uploadContractDocument(c.contract_id, this.file).subscribe({ next: done, error: e => { this.toast.fromError(e); done(); } });
        } else done();
      },
      error: e => {
        this.busy.set(false);
        this.errors.set(e?.error?.errors ?? {});
        this.toast.fromError(e);
        const first = Object.keys(e?.error?.errors ?? {})[0];
        if (first) document.getElementById('err-' + first)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
    });
  }
}
