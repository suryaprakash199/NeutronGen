import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { todayISO } from '../../core/download';
import { Customer, Employee, Generator, Site } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { GeneratorFormComponent } from '../generators/generator-form.component';
import { SiteFormComponent } from '../customers/site-form.component';

/** Step 1 of a job card: choose customer → site → generator, visit type, technician. */
@Component({
  selector: 'app-job-card-new',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, GeneratorFormComponent, SiteFormComponent],
  template: `
    <div class="page-head">
      <div>
        <a routerLink="/job-cards" class="back"><app-icon name="chevronLeft" [size]="14" /> Job Cards</a>
        <h1>New Job Card</h1>
        <p>Choose the generator being attended. Its details fill in automatically.</p>
      </div>
    </div>

    <form class="card form" (ngSubmit)="create()" novalidate>
      <!-- Customer -->
      <div class="field">
        <label>Customer <span class="req">*</span></label>
        @if (customer(); as c) {
          <div class="picked"><app-icon name="user" /><div class="grow"><b>{{ c.customer_name }}</b>
            <div class="muted small">{{ c.phone_number }}{{ c.company_name ? ' · ' + c.company_name : '' }}</div></div>
            @if (!locked()) { <button type="button" class="btn sm" (click)="resetCustomer()">Change</button> }</div>
        } @else {
          <div class="search"><app-icon name="search" [size]="16" />
            <input class="input" name="cs" [(ngModel)]="customerSearch" (ngModelChange)="search$.next($event)" autocomplete="off"
              placeholder="Search customer by name or phone" [class.invalid]="errors()['generator_id'] && !customer()" /></div>
          @if (results().length) {
            <ul class="results">
              @for (c of results(); track c.customer_id) {
                <li><button type="button" (click)="pickCustomer(c.customer_id)"><b>{{ c.customer_name }}</b><span>{{ c.phone_number }}</span></button></li>
              }
            </ul>
          }
        }
      </div>

      @if (customer()) {
        <div class="form-grid">
          <div class="field">
            <div class="lbl-row"><label for="jc-site">Site{{ enquirySite() ? ' (from the enquiry)' : '' }}</label>
              @if (!enquirySite() && !fromGenerator()) { <button type="button" class="linkbtn" (click)="addingSite.set(true)"><app-icon name="plus" [size]="13" /> Add site</button> }</div>
            @if (enquirySite(); as es) {
              <div class="locked-site"><app-icon name="mapPin" [size]="16" /><span><b>{{ es.site_name }}</b>{{ es.town ? ' · ' + es.town : '' }}</span>
                @if (es.maps_url) { <a [href]="es.maps_url" target="_blank" rel="noopener">Map</a> }</div>
            } @else {
              <select id="jc-site" class="input" name="site" [(ngModel)]="siteId" (ngModelChange)="siteF.set($event); generatorId = null; genF.set(null)">
                <option [ngValue]="null">All sites</option>
                @for (s of sites(); track s.site_id) { <option [ngValue]="s.site_id">{{ s.site_name }}{{ s.town ? ' · ' + s.town : '' }}</option> }
              </select>
            }
          </div>
          <div class="field">
            <div class="lbl-row"><label for="jc-gen">Generator <span class="req">*</span></label>
              @if (!fromGenerator()) { <button type="button" class="linkbtn" (click)="addingGen.set(true)"><app-icon name="plus" [size]="13" /> Add generator</button> }</div>
            <select id="jc-gen" class="input" name="gen" [(ngModel)]="generatorId" (ngModelChange)="genF.set($event); clear('generator_id')" [class.invalid]="errors()['generator_id']">
              <option [ngValue]="null">— Select generator —</option>
              @for (g of siteGens(); track g.generator_id) {
                <option [ngValue]="g.generator_id">{{ g.generator_name }}{{ g.kva_rating ? ' · ' + (+g.kva_rating) + ' kVA' : '' }} · {{ g.site_name }}</option>
              }
            </select>
            @if (errors()['generator_id']) { <span class="error">{{ errors()['generator_id'] }}</span> }
            @if (!siteGens().length) {
              <span class="hint">{{ enquirySite() ? 'No generator is recorded at this site yet.' : 'This customer has no generators yet.' }}
                <button type="button" class="linkbtn inline" (click)="addingGen.set(true)">Add it from the nameplate</button>.</span>
            }
          </div>
        </div>
        @if (gen(); as g) {
          <div class="gen-card">
            <div><span>Model / S/No</span><b>{{ g.brand }} {{ g.model }} · {{ g.serial_number || '—' }}</b></div>
            <div><span>kVA · YOM</span><b>{{ g.kva_rating ? +g.kva_rating : '—' }} · {{ g.year_of_manufacture || '—' }}</b></div>
            <div><span>Engine</span><b>{{ g.engine_model || '—' }}</b></div>
            <div><span>Filters (air / oil / fuel)</span><b>{{ g.air_filter_part_no || '—' }} / {{ g.oil_filter_part_no || '—' }} / {{ g.fuel_filter_part_no || '—' }}</b></div>
          </div>
        }
      }

      <div class="form-grid">
        <div class="field">
          <label for="jc-type">Visit type</label>
          <select id="jc-type" class="input" name="type" [(ngModel)]="visitType">
            @for (t of visitTypes; track t) { <option>{{ t }}</option> }
          </select>
          @if (visitType === 'Service' || visitType === 'Maintenance') { <span class="hint">Full technical checklist required for this visit.</span> }
        </div>
        <div class="field">
          <label for="jc-date">Job date</label>
          <input id="jc-date" class="input" type="date" name="date" [(ngModel)]="jobDate" />
        </div>
        @if (auth.isManager()) {
          <div class="field">
            <label for="jc-emp">Technician</label>
            <select id="jc-emp" class="input" name="emp" [(ngModel)]="employeeId">
              @for (e of employees(); track e.employee_id) { <option [ngValue]="e.employee_id">{{ e.full_name }}{{ e.department ? ' · ' + e.department : '' }}</option> }
            </select>
          </div>
        }
        <div class="field full">
          <label for="jc-comp">Customer's complaint / reason for visit</label>
          <textarea id="jc-comp" class="input" name="complaint" rows="2" [(ngModel)]="complaint" placeholder="e.g. Call-out: air lock, generator not starting"></textarea>
        </div>
      </div>
      @if (enquiryId) { <div class="alert info"><app-icon name="inbox" [size]="16" />Linked to enquiry #{{ enquiryId }}{{ taskId ? ' and its task' : '' }}. Completing the job card completes the task.</div> }

      <div class="foot">
        <a class="btn" routerLink="/job-cards">Cancel</a>
        <button class="btn primary" type="submit" [disabled]="busy()"><app-icon name="doc" [size]="15" /> {{ busy() ? 'Creating…' : 'Create & start filling' }}</button>
      </div>
    </form>
    @if (addingGen() && customer()) {
      <app-generator-form [customer]="customer()" [site]="enquirySite()" (saved)="generatorAdded($event)" (cancelled)="addingGen.set(false)" />
    }
    @if (addingSite() && customer()) {
      <app-site-form [customerId]="customer()!.customer_id" [customerName]="customer()!.customer_name" (saved)="siteAdded($event)" (cancelled)="addingSite.set(false)" />
    }`,
  styles: `
    .lbl-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; label { margin: 0; } }
    .linkbtn { display: inline-flex; align-items: center; gap: 3px; border: 0; background: none; padding: 0; font: 600 12.5px var(--font); color: var(--green-700); cursor: pointer;
      &:hover { text-decoration: underline; } &.inline { font-weight: 600; } }
    .locked-site { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border: 1px solid var(--border); border-radius: 11px; background: #F4F7F7; color: var(--muted);
      span { flex: 1; color: var(--text); } a { font-weight: 600; } }
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .form { max-width: 860px; display: flex; flex-direction: column; gap: 16px; }
    .picked { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #C9E5E2; background: var(--green-50); border-radius: 11px; color: var(--green-700); b { color: var(--text); } }
    .grow { flex: 1; }
    .results { list-style: none; padding: 0; margin: 6px 0 0; border: 1px solid var(--border); border-radius: 11px; overflow: hidden;
      button { width: 100%; display: flex; justify-content: space-between; padding: 10px 12px; border: 0; border-top: 1px solid var(--border); background: #fff; font: inherit; cursor: pointer;
        &:hover { background: var(--green-50); } span { color: var(--muted); } }
      li:first-child button { border-top: 0; } }
    .gen-card { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 12px; border-radius: 12px; background: var(--green-50); border: 1px solid #D3EBE8;
      div { display: flex; flex-direction: column; gap: 2px; } span { font-size: 11.5px; color: var(--muted); } b { font-size: 13px; }
      @media (max-width: 760px) { grid-template-columns: 1fr 1fr; } }
    .foot { display: flex; justify-content: flex-end; gap: 8px; }`,
})
export class JobCardNewComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  protected auth = inject(AuthService);

  protected visitTypes = ['Service', 'Maintenance', 'Call-out', 'Repair', 'Installation', 'Inspection', 'Other'];
  protected customer = signal<Customer | null>(null);
  protected sites = signal<Site[]>([]);
  protected generators = signal<Generator[]>([]);
  protected employees = signal<Employee[]>([]);
  protected results = signal<Customer[]>([]);
  protected locked = signal(false);
  protected fromGenerator = signal(false);
  protected enquirySite = signal<Site | null>(null);
  protected addingGen = signal(false);
  protected addingSite = signal(false);
  private enquirySiteId: number | null = null;
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected siteF = signal<number | null>(null);
  protected genF = signal<number | null>(null);
  protected siteGens = computed(() => this.generators().filter(g => !this.siteF() || g.site_id === this.siteF()));
  protected gen = computed(() => this.generators().find(g => g.generator_id === this.genF()) ?? null);

  protected customerSearch = '';
  protected search$ = new Subject<string>();
  protected siteId: number | null = null;
  protected generatorId: number | null = null;
  protected visitType = 'Service';
  protected jobDate = todayISO();
  protected employeeId: number | null = null;
  protected complaint = '';
  protected enquiryId: number | null = null;
  protected taskId: number | null = null;

  ngOnInit() {
    this.employeeId = this.auth.user()?.employee_id ?? null;
    if (this.auth.isManager()) this.api.employees(true).subscribe(e => this.employees.set(e));
    this.search$.pipe(debounceTime(250), distinctUntilChanged(),
      switchMap(q => (q.trim().length >= 2 ? this.api.customers({ search: q, page_size: 8 }) : of({ data: [] as Customer[] }))),
    ).subscribe(r => this.results.set(r.data));

    const q = this.route.snapshot.queryParamMap;
    this.enquiryId = Number(q.get('enquiry')) || null;
    this.taskId = Number(q.get('task')) || null;
    const genId = Number(q.get('generator')) || null;
    if (this.taskId) this.visitType = 'Repair';
    if (genId) {
      this.api.generator(genId).subscribe(g => { this.locked.set(true); this.fromGenerator.set(true); this.pickCustomer(g.customer_id, g.generator_id); });
    } else if (this.enquiryId) {
      this.api.enquiry(this.enquiryId).subscribe(e => {
        this.locked.set(true);
        this.complaint = e.reason_for_call;
        if (e.category === 'Maintenance') this.visitType = 'Maintenance';
        else if (e.category === 'Installation') this.visitType = 'Installation';
        else if (e.category === 'Repair' || e.category === 'Technical Support') this.visitType = 'Repair';
        if (e.assigned_employee_id && this.auth.isManager()) this.employeeId = e.assigned_employee_id;
        this.enquirySiteId = e.site_id ?? null;
        this.pickCustomer(e.customer_id, e.generator_id ?? null);
      });
    }
    if (this.enquiryId && genId) {
      this.api.enquiry(this.enquiryId).subscribe(e => { this.complaint = this.complaint || e.reason_for_call; });
    }
  }

  pickCustomer(customerId: number, generatorId: number | null = null) {
    this.results.set([]); this.customerSearch = '';
    this.api.customer(customerId).subscribe(c => {
      this.customer.set(c);
      this.sites.set(c.sites ?? []);
      this.generators.set(c.generators ?? []);
      const es = this.enquirySiteId ? (c.sites ?? []).find(x => x.site_id === this.enquirySiteId) ?? null : null;
      this.enquirySite.set(es);
      if (es) { this.siteId = es.site_id; this.siteF.set(es.site_id); }
      if (generatorId) {
        this.generatorId = generatorId; this.genF.set(generatorId);
        const g = (c.generators ?? []).find(x => x.generator_id === generatorId);
        this.siteId = g?.site_id ?? null; this.siteF.set(this.siteId);
      } else if (this.siteGens().length === 1) {
        this.generatorId = this.siteGens()[0].generator_id; this.genF.set(this.generatorId);
      }
    });
  }

  /** A generator added from the nameplate: select it straight away */
  generatorAdded(g: Generator) {
    this.addingGen.set(false);
    this.generators.update(list => [...list.filter(x => x.generator_id !== g.generator_id), g]);
    if (!this.sites().some(s => s.site_id === g.site_id)) {
      this.api.sites({ customer_id: g.customer_id }).subscribe(list => this.sites.set(list));
    }
    if (!this.enquirySite()) { this.siteId = g.site_id ?? null; this.siteF.set(this.siteId); }
    this.generatorId = g.generator_id; this.genF.set(g.generator_id); this.clear('generator_id');
  }

  siteAdded(st: Site) {
    this.addingSite.set(false);
    this.sites.update(list => [...list, st]);
    this.siteId = st.site_id; this.siteF.set(st.site_id); this.generatorId = null; this.genF.set(null);
    this.toast.success(`Site "${st.site_name}" added. Now add or choose the generator.`);
  }

  resetCustomer() { this.enquirySite.set(null); this.enquirySiteId = null; this.customer.set(null); this.generators.set([]); this.sites.set([]); this.generatorId = null; this.genF.set(null); }

  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  create() {
    if (!this.generatorId) { this.errors.set({ generator_id: 'Select the generator being attended' }); return; }
    this.busy.set(true);
    this.api.createJobCard({
      generator_id: this.generatorId, visit_type: this.visitType, job_date: this.jobDate,
      assigned_employee_id: this.employeeId, customer_complaint: this.complaint || null,
      enquiry_id: this.enquiryId, task_id: this.taskId,
    }).subscribe({
      next: jc => { this.toast.success(`Job card ${jc.job_no} created`); this.router.navigate(['/job-cards', jc.job_card_id], { replaceUrl: true }); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }
}
