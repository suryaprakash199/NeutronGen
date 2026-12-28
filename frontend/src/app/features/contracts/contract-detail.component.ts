import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { goBack } from '../../core/back';
import { Contract, ContractBilling, ContractVisit } from '../../core/models';
import { money } from '../../core/money';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { plusDay } from './contract-form.component';

type Dialog =
  | { kind: 'done'; visit: ContractVisit }
  | { kind: 'skip'; visit: ContractVisit }
  | { kind: 'invoice'; bill: ContractBilling; status: 'Invoiced' | 'Paid' }
  | { kind: 'cancel' };

/** One contract: details, visit schedule (with job cards), billing schedule, renewal. */
@Component({
  selector: 'app-contract-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe],
  template: `
    @if (c(); as d) {
      <div class="page-head">
        <div>
          <a href="/contracts" class="back" (click)="$event.preventDefault(); back()"><app-icon name="chevronLeft" [size]="14" /> Back</a>
          <h1>{{ d.contract_no }} <span [class]="'badge ct-' + d.state.toLowerCase()">{{ d.state === 'Expiring' ? 'Ending soon' : d.state }}</span></h1>
          <p><a [routerLink]="['/customers', d.customer_id]">{{ d.customer }}</a> · <a [routerLink]="['/generators', d.generator_id]"><b>{{ d.generator_name }}</b></a> · {{ d.start_date | dt:'date' }} – {{ d.end_date | dt:'date' }}
            @if (d.renewed_from_id) { · renewal of <a [routerLink]="['/contracts', d.renewed_from_id]" [replaceUrl]="true">{{ d.renewed_from_no }}</a> }</p>
        </div>
        <div class="actions">
          @if (d.has_document) {
            <a class="btn" [href]="docUrl()" target="_blank" rel="noopener"><app-icon name="doc" [size]="16" /> Signed contract</a>
          } @else if (d.status !== 'Cancelled') {
            <label class="btn"><app-icon name="download" [size]="16" /> Upload signed contract
              <input type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp" (change)="upload($event)" /></label>
          }
          @if (d.status !== 'Cancelled') { <a class="btn" [routerLink]="['/contracts', d.contract_id, 'edit']"><app-icon name="edit" [size]="16" /> Edit</a> }
          @if (canRenew()) { <a class="btn primary" [routerLink]="['/contracts', d.contract_id, 'renew']"><app-icon name="repeat" [size]="16" /> Renew for {{ nextYear() }}</a> }
          @if (d.status === 'Active') { <button class="btn ghost sm" (click)="open({ kind: 'cancel' })">Cancel contract</button> }
          @if (auth.canDelete()) { <button class="btn danger icon" (click)="remove()" aria-label="Delete contract" title="Delete contract"><app-icon name="trash" [size]="16" /></button> }
        </div>
      </div>

      @switch (d.state) {
        @case ('Expiring') { <div class="alert warn"><app-icon name="alert" [size]="16" /> This contract ends on {{ d.end_date | dt:'date' }}. Press <b>Renew for {{ nextYear() }}</b> to plan next year's visits.</div> }
        @case ('Expired') { <div class="alert danger"><app-icon name="alert" [size]="16" /> This contract ended on {{ d.end_date | dt:'date' }}. No more visits are planned. Renew it if the customer continues.</div> }
        @case ('Renewed') { <div class="alert ok"><app-icon name="check" [size]="16" /> Renewed as <a [routerLink]="['/contracts', d.renewed_to_id]" [replaceUrl]="true"><b>{{ d.renewed_to_no }}</b></a>. Visits still planned below are still carried out.</div> }
        @case ('Cancelled') { <div class="alert warn"><app-icon name="close" [size]="16" /> This contract was cancelled. No more job cards will be created.</div> }
        @case ('Upcoming') { <div class="alert info"><app-icon name="calendar" [size]="16" /> Starts on {{ d.start_date | dt:'date' }}.</div> }
      }

      <div class="stats">
        <div><span>Service every</span><b>{{ +d.interval_months === 1 ? 'month' : d.interval_months + ' months' }}</b><small>{{ d.visit_count }} visits · {{ d.visits_done }} done</small></div>
        <div><span>Contract value</span><b>{{ cur(d) }} {{ money(d.contract_value) }}</b><small>{{ d.vat_mode === 'Excluded' ? '+VAT' : 'incl. VAT' }} · billed {{ d.billing_cycle.toLowerCase() }}</small></div>
        <div><span>Engineer</span><b>{{ d.default_employee_name || 'Assign at each visit' }}</b><small>job cards {{ +d.lead_days === 0 ? 'on the visit day' : d.lead_days + ' days before' }}</small></div>
        <div><span>Invoiced / paid</span><b>{{ cur(d) }} {{ money(paid()) }}</b><small>paid of {{ money(d.contract_value) }}{{ dueNow() > 0 ? ' · ' + money(dueNow()) + ' due now' : '' }}</small></div>
      </div>

      <section class="card">
        <div class="card-head"><h2><app-icon name="calendar" [size]="18" /> Visit schedule</h2>
          <span class="muted small">When a visit is done, the next ones move to follow that date. <a routerLink="/schedule">Open calendar</a></span></div>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>#</th><th>Planned</th><th>Status</th><th>Job cards</th><th>Notes</th><th></th></tr></thead>
            <tbody>
              @for (v of d.visits; track v.visit_id) {
                <tr [class.dim]="v.status === 'Skipped'">
                  <td>{{ v.visit_no }}</td>
                  <td class="nowrap"><b>{{ v.planned_date | dt:'date' }}</b>@if (+(v.after_end ?? 0) && v.status !== 'Done') { <div class="sub warnt">after contract end</div> }</td>
                  <td class="nowrap">
                    @if (+v.overdue) { <span class="badge cv-overdue">Overdue {{ daysLate(v) }}d</span> }
                    @else { <span [class]="'badge cv-' + v.status.toLowerCase()">{{ v.status === 'Done' ? 'Done' : v.status }}</span> }
                    @if (v.done_date) { <div class="sub">{{ v.done_date | dt:'date' }}</div> }
                  </td>
                  <td>
                    @for (j of v.job_cards; track j.job_card_id) {
                      <a class="jc" [routerLink]="['/job-cards', j.job_card_id]">{{ j.job_no }} <span [class]="'badge jc-' + j.status.toLowerCase().replace(' ', '-')">{{ j.status }}</span>
                        <small>{{ j.engineer ? j.engineer : 'no engineer yet' }}</small></a>
                    } @empty {
                      @if (v.status === 'Planned') { <span class="muted small">Created {{ createOn(v) | dt:'date' }}</span> } @else { <span class="muted">–</span> }
                    }
                    @if (v.enquiry_id) { <a class="small" [routerLink]="['/enquiries', v.enquiry_id]">{{ v.enquiry_code }}</a> }
                  </td>
                  <td class="notes">{{ v.notes }}</td>
                  <td class="r nowrap">
                    @if (d.status !== 'Cancelled') {
                      @if (v.status === 'Planned' || v.status === 'Skipped') { <button class="btn sm" (click)="createJobs(v)" [disabled]="busy()">Create job card now</button> }
                      @if (v.status === 'Planned' || v.status === 'Scheduled') { <button class="btn ghost sm" (click)="open({ kind: 'skip', visit: v })">Skip</button> }
                    }
                    @if (v.status !== 'Done') { <button class="btn ghost sm" (click)="open({ kind: 'done', visit: v })">Mark done</button> }
                    @if ((v.status === 'Skipped' && (v.enquiry_id || v.planned_date >= today)) || (v.status === 'Done' && !v.job_cards.length)) {
                      <button class="btn ghost sm" (click)="setVisit(v, 'Planned')">Undo</button> }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <div class="grid2">
        <section class="card">
          <div class="card-head"><h2><app-icon name="report" [size]="18" /> Billing</h2></div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>#</th><th>Due</th><th class="r">Amount</th><th>Status</th><th></th></tr></thead>
              <tbody>
                @for (b of d.billings; track b.billing_id) {
                  <tr>
                    <td>{{ b.bill_no }}</td>
                    <td class="nowrap">{{ b.due_date | dt:'date' }}</td>
                    <td class="r nowrap">{{ money(b.amount) }}</td>
                    <td class="nowrap"><span [class]="'badge cb-' + b.status.toLowerCase()">{{ b.status === 'Due' && b.due_date > today ? 'Not yet due' : b.status }}</span>
                      @if (b.invoice_ref || b.paid_at) { <div class="sub">{{ b.invoice_ref }}{{ b.paid_at ? ' · paid ' + (b.paid_at | dt:'date') : '' }}</div> }</td>
                    <td class="r nowrap">
                      @if (b.status === 'Due') { <button class="btn sm" (click)="open({ kind: 'invoice', bill: b, status: 'Invoiced' })">Invoiced</button> }
                      @if (b.status !== 'Paid') { <button class="btn ghost sm" (click)="open({ kind: 'invoice', bill: b, status: 'Paid' })">Paid</button> }
                      @else { <button class="btn ghost sm" (click)="bill(b, 'Invoiced')">Undo</button> }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2><app-icon name="generator" [size]="18" /> Generator</h2></div>
          <a class="gencard" [routerLink]="['/generators', d.generator_id]">
            <b>{{ d.generator_name }}</b>
            <span>{{ d.site_name || 'No site' }}{{ d.kva_rating ? ' · ' + (+d.kva_rating) + ' kVA' : '' }}{{ d.brand ? ' · ' + d.brand : '' }}{{ d.model ? ' ' + d.model : '' }}</span>
            @if (d.serial_number) { <span>Serial {{ d.serial_number }}</span> }
            @if (d.generator_status && d.generator_status !== 'Active') { <span class="warnt">{{ d.generator_status }}</span> }
          </a>
          <p class="small muted">{{ d.title }}</p>
          @if (d.notes) { <h3 class="nh">Notes</h3><p class="pre">{{ d.notes }}</p> }
          @if (d.has_document && d.status !== 'Cancelled') {
            <p class="small muted docline">Signed contract: {{ d.document_name }} ·
              <label class="link">Replace<input type="file" hidden accept="application/pdf,image/jpeg,image/png,image/webp" (change)="upload($event)" /></label> ·
              <button class="link" (click)="removeDoc()">Remove</button></p>
          }
        </section>
      </div>

      @if (dlg(); as g) {
        <div class="modal-backdrop" (click)="dlg.set(null)">
          <div class="modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
            @switch (g.kind) {
              @case ('done') {
                <div class="modal-head"><h3>Visit {{ g.visit.visit_no }} done</h3></div>
                <div class="modal-body">
                  <p class="small muted">Use this when the service was done without a GenTrack job card. Visits with job cards are marked done automatically when the job cards are approved.</p>
                  <div class="field"><label for="dl-date">Date done</label><input id="dl-date" class="input" type="date" [(ngModel)]="dd.date" [max]="today" /></div>
                  <div class="field"><label for="dl-n">Note (optional)</label><input id="dl-n" class="input" [(ngModel)]="dd.notes" maxlength="255" /></div>
                </div>
                <div class="modal-foot"><button class="btn" (click)="dlg.set(null)">Cancel</button>
                  <button class="btn primary" (click)="setVisit(g.visit, 'Done')" [disabled]="busy()">Mark done</button></div>
              }
              @case ('skip') {
                <div class="modal-head"><h3>Skip visit {{ g.visit.visit_no }}</h3></div>
                <div class="modal-body"><div class="field"><label for="dl-r">Reason <span class="req">*</span></label>
                  <input id="dl-r" class="input" [(ngModel)]="dd.notes" maxlength="255" placeholder="e.g. Site closed for renovation" [class.invalid]="dlgErr()" aria-describedby="dl-r-err" />
                  <span id="dl-r-err" class="error" aria-live="polite">{{ dlgErr() }}</span></div></div>
                <div class="modal-foot"><button class="btn" (click)="dlg.set(null)">Cancel</button>
                  <button class="btn primary" (click)="setVisit(g.visit, 'Skipped')" [disabled]="busy()">Skip visit</button></div>
              }
              @case ('invoice') {
                <div class="modal-head"><h3>Instalment {{ g.bill.bill_no }} {{ g.status === 'Paid' ? 'paid' : 'invoiced' }}</h3></div>
                <div class="modal-body">
                  <div class="field"><label for="dl-inv">Invoice number</label><input id="dl-inv" class="input" [(ngModel)]="dd.ref" maxlength="60" placeholder="e.g. INV-1042" /></div>
                  <div class="field"><label for="dl-d2">{{ g.status === 'Paid' ? 'Date paid' : 'Invoice date' }}</label><input id="dl-d2" class="input" type="date" [(ngModel)]="dd.date" /></div>
                </div>
                <div class="modal-foot"><button class="btn" (click)="dlg.set(null)">Cancel</button>
                  <button class="btn primary" (click)="bill(g.bill, g.status)" [disabled]="busy()">Save</button></div>
              }
              @case ('cancel') {
                <div class="modal-head"><h3>Cancel {{ d.contract_no }}?</h3></div>
                <div class="modal-body"><p class="small">Visits not yet scheduled are skipped and no more job cards are created. Job cards already made stay open.</p>
                  <div class="field"><label for="dl-c">Reason (optional)</label><input id="dl-c" class="input" [(ngModel)]="dd.notes" maxlength="200" /></div></div>
                <div class="modal-foot"><button class="btn" (click)="dlg.set(null)">Keep contract</button>
                  <button class="btn danger" (click)="cancel()" [disabled]="busy()">Cancel contract</button></div>
              }
            }
          </div>
        </div>
      }
    } @else {
      <div class="card"><div class="empty">Loading…</div></div>
    }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px;
      @media (max-width: 900px) { grid-template-columns: 1fr 1fr; }
      div { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
      span { font-size: 12px; color: var(--muted); } b { font-size: 16px; } small { font-size: 12px; color: var(--muted); } }
    .card { margin-bottom: 16px; }
    .card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .r { text-align: right; }
    tr.dim td { color: var(--faint); }
    .jc { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; font-weight: 500;
      small { width: 100%; color: var(--muted); font-weight: 400; } }
    .warnt { color: var(--amber); font-weight: 500; }
    .notes { font-size: 12.5px; color: var(--muted); max-width: 260px; }
    td .btn + .btn { margin-left: 4px; }
    .gencard { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 10px; text-decoration: none; color: var(--text);
      span { font-size: 12px; color: var(--muted); } &:hover { background: var(--green-50); text-decoration: none; } }
    .gens { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px;
      li { display: flex; flex-direction: column; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; }
      span { font-size: 12px; color: var(--muted); } }
    .nh { font-size: 13px; margin: 16px 0 4px; }
    .pre { white-space: pre-wrap; margin: 0; font-size: 13px; }
    .docline { margin-top: 14px; }
    .link { background: none; border: 0; padding: 0; color: var(--green-700); cursor: pointer; font: inherit; text-decoration: underline; }`,
})
export class ContractDetailComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected c = signal<Contract | null>(null);
  protected dlg = signal<Dialog | null>(null);
  protected dlgErr = signal('');
  protected busy = signal(false);
  protected money = money;
  protected today = new Date().toISOString().slice(0, 10);
  protected dd = { date: '', notes: '', ref: '' };

  protected paid = computed(() => (this.c()?.billings ?? []).filter(b => b.status === 'Paid').reduce((s, b) => s + +b.amount, 0));
  protected dueNow = computed(() => (this.c()?.billings ?? []).filter(b => b.status !== 'Paid' && b.due_date <= this.today).reduce((s, b) => s + +b.amount, 0));
  protected canRenew = computed(() => { const d = this.c(); return !!d && d.status === 'Active' && !d.renewed_to_id; });
  protected nextYear = computed(() => { const d = this.c(); return d ? plusDay(d.end_date).slice(0, 4) : ''; });

  ngOnInit() {
    this.route.paramMap.subscribe(p => this.load(Number(p.get('id'))));
  }

  load(id: number) {
    this.api.contract(id).subscribe({ next: c => this.c.set(c), error: e => { this.toast.fromError(e); this.back(); } });
  }

  back() { goBack(this.router, ['/contracts']); }
  cur(d: Contract) { return d.currency === 'USD' ? 'USD' : 'Kshs'; }
  docUrl() { return this.api.contractDocumentUrl(this.c()!.contract_id, this.auth.token); }
  daysLate(v: ContractVisit) { return Math.max(1, Math.round((Date.parse(this.today) - Date.parse(v.planned_date)) / 86400000)); }
  createOn(v: ContractVisit) {
    const t = new Date(v.planned_date + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - Number(this.c()?.lead_days ?? 7));
    return t.toISOString().slice(0, 10);
  }

  open(d: Dialog) {
    this.dlgErr.set('');
    this.dd = { date: this.today, notes: '', ref: d.kind === 'invoice' ? (d.bill.invoice_ref ?? '') : '' };
    this.dlg.set(d);
  }

  private apply(obs: ReturnType<ApiService['contract']>, msg: string) {
    this.busy.set(true);
    obs.subscribe({
      next: c => { this.c.set(c); this.busy.set(false); this.dlg.set(null); if (msg) this.toast.success(msg); },
      error: e => { this.busy.set(false); this.toast.fromError(e); },
    });
  }

  createJobs(v: ContractVisit) {
    if (!confirm(`Create the job cards for visit ${v.visit_no} now?`)) return;
    this.apply(this.api.createVisitJobs(v.visit_id), 'Job cards created');
  }

  setVisit(v: ContractVisit, status: 'Done' | 'Skipped' | 'Planned') {
    if (status === 'Skipped' && !this.dd.notes.trim()) { this.dlgErr.set('Give a reason'); return; }
    const body = status === 'Done' ? { status, done_date: this.dd.date, notes: this.dd.notes } : status === 'Skipped' ? { status, notes: this.dd.notes } : { status };
    this.apply(this.api.setVisitStatus(v.visit_id, body), status === 'Done' ? 'Visit marked done' : status === 'Skipped' ? 'Visit skipped' : 'Visit restored');
  }

  bill(b: ContractBilling, status: 'Invoiced' | 'Paid') {
    const body: Record<string, unknown> = { status, invoice_ref: this.dd.ref || b.invoice_ref || null };
    if (this.dlg()) body[status === 'Paid' ? 'paid_at' : 'invoiced_at'] = this.dd.date;
    this.apply(this.api.saveBilling(b.billing_id, body), status === 'Paid' ? 'Marked paid' : 'Marked invoiced');
  }

  cancel() { this.apply(this.api.cancelContract(this.c()!.contract_id, this.dd.notes), 'Contract cancelled'); }

  upload(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { this.toast.error('The file must be 10 MB or smaller'); return; }
    this.apply(this.api.uploadContractDocument(this.c()!.contract_id, file), 'Signed contract uploaded');
  }

  removeDoc() {
    if (!confirm('Remove the signed contract file?')) return;
    this.apply(this.api.deleteContractDocument(this.c()!.contract_id), 'File removed');
  }

  remove() {
    const d = this.c()!;
    if (!confirm(`Delete ${d.contract_no} with its visit plan and billing? Job cards already made are kept. This can't be undone.`)) return;
    this.api.deleteContract(d.contract_id).subscribe({
      next: () => { this.toast.success('Contract deleted'); this.router.navigate(['/contracts'], { replaceUrl: true }); },
      error: e => this.toast.fromError(e),
    });
  }
}
