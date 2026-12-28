import { ChangeDetectionStrategy, Component, computed, inject, input, effect, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { goBack } from '../../core/back';
import { Quotation, QuotationItem } from '../../core/models';
import { money } from '../../core/money';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { EmailDialogComponent } from '../../shared/email-dialog.component';

/** Quotation editor: letter header, priced lines, notes/features, terms, signatory; Draft -> Sent -> Accepted/Rejected. */
@Component({
  selector: 'app-quotation-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe, EmailDialogComponent],
  template: `
    @if (q(); as d) {
      <div class="page-head">
        <div>
          <a href="/quotations" class="back" (click)="$event.preventDefault(); back()"><app-icon name="chevronLeft" [size]="14" /> Back</a>
          <h1>{{ d.quote_no }} <span class="badge" [class]="'badge qs-' + d.status.toLowerCase()">{{ d.status }}</span></h1>
          <p>{{ custName(d) }} · {{ d.enquiry_code }} · {{ d.quote_date | dt:'date' }}
            @if (d.decision_note) { · {{ d.status }}: {{ d.decision_note }} }</p>
          @if ((d.versions?.length ?? 0) > 1) {
            <div class="versions"><span class="muted small">Versions:</span>
              @for (v of d.versions; track v.quotation_id) {
                <a [routerLink]="['/quotations', v.quotation_id]" [class.on]="v.quotation_id === d.quotation_id" [replaceUrl]="true">
                  {{ v.revision ? 'R' + v.revision : 'Original' }} <small>{{ v.status }}</small></a>
              }
            </div>
          }
        </div>
        <div class="actions">
          <button class="btn" (click)="print()"><app-icon name="printer" [size]="16" /> Print / PDF</button>
          @if (d.status !== 'Superseded' && (d.status !== 'Draft' || editable())) { <button class="btn" (click)="openEmail()"><app-icon name="mail" [size]="16" /> Email</button> }
          @if (d.status !== 'Draft') { <button class="btn" (click)="revise()" title="Make a new version (R{{ nextRev() }}) to change prices or lines"><app-icon name="edit" [size]="16" /> Revise</button> }
          <button class="btn" (click)="duplicate()" title="Another quotation (new number) for the same enquiry"><app-icon name="plus" [size]="16" /> Copy as new</button>
          @if (d.status === 'Sent') {
            <button class="btn" (click)="decide('Rejected')"><app-icon name="close" [size]="16" /> Rejected</button>
            <button class="btn primary" (click)="decide('Accepted')"><app-icon name="check" [size]="16" /> Accepted</button>
          }
          @if ((d.status === 'Accepted' || d.status === 'Rejected')) { <button class="btn ghost sm" (click)="setStatus('Sent')">Undo decision</button> }
          @if (auth.isSuperAdmin() && d.status === 'Sent') { <button class="btn ghost sm" (click)="setStatus('Draft')">Unlock</button> }
          @if (auth.canDelete()) { <button class="btn danger icon" (click)="remove()" aria-label="Delete quotation" title="Delete quotation"><app-icon name="trash" [size]="16" /></button> }
        </div>
      </div>

      @if (d.status === 'Superseded') {
        <div class="alert warn"><app-icon name="alert" [size]="16" /> This version was replaced by a newer revision.</div>
      } @else if (d.status !== 'Draft') {
        <div class="alert ok"><app-icon name="lock" [size]="16" /> {{ d.status === 'Sent' ? 'Sent to the customer on ' : d.status + ' on ' }}{{ (d.decided_at || d.sent_at) | dt }}. Locked: use <b>Revise</b> to change it.</div>
      } @else if (!editable()) {
        <div class="alert warn"><app-icon name="lock" [size]="16" /> Only {{ d.created_by_name }} (who created it) or the Super Admin can edit this draft.</div>
      }

      <div class="grid2">
        <section class="card">
          <div class="card-head"><h2><app-icon name="user" [size]="18" /> To</h2></div>
          <div class="form-grid">
            <div class="field full"><label>Customer name and address <span class="muted small">(one line each)</span></label>
              <textarea class="input" rows="3" [(ngModel)]="f.to_block" (ngModelChange)="touch()" [disabled]="!editable()"></textarea></div>
            <div class="field"><label>Kind Attn</label><input class="input" [(ngModel)]="f.attn_name" (ngModelChange)="touch()" [disabled]="!editable()" placeholder="e.g. Ms Smita Mehta" /></div>
            <div class="field"><label>Salutation</label>
              <select class="input" [(ngModel)]="f.salutation" (ngModelChange)="touch()" [disabled]="!editable()">
                <option>Dear Sir/Madam</option><option>Dear Sir</option><option>Dear Madam</option><option>Dear Sirs</option></select></div>
            <div class="field"><label>Email</label><input class="input" type="email" [(ngModel)]="f.attn_email" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
            <div class="field"><label>Phone</label><input class="input" type="tel" [(ngModel)]="f.attn_phone" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2><app-icon name="quote" [size]="18" /> Quotation</h2></div>
          <div class="form-grid">
            <div class="field full" id="err-subject"><label>Subject <span class="req">*</span></label>
              <input class="input" [(ngModel)]="f.subject" (ngModelChange)="touch()" [disabled]="!editable()" [class.invalid]="errors()['subject']" />
              @if (errors()['subject']) { <span class="error">{{ errors()['subject'] }}</span> }</div>
            <div class="field"><label>Date</label><input class="input" type="date" [(ngModel)]="f.quote_date" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
            <div class="field"><label>Currency</label>
              <select class="input" [(ngModel)]="f.currency" (ngModelChange)="touch()" [disabled]="!editable()"><option value="KES">Kshs (KES)</option><option value="USD">USD</option></select></div>
            <div class="field"><label>VAT</label>
              <select class="input" [(ngModel)]="f.vat_mode" (ngModelChange)="touch()" [disabled]="!editable()">
                <option value="Excluded">Show "+VAT" (not calculated)</option><option value="Added">Add VAT and show grand total</option></select></div>
            @if (f.vat_mode === 'Added') {
              <div class="field"><label>VAT rate %</label><input class="input" type="number" min="0" max="50" step="0.5" [(ngModel)]="f.vat_rate" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
            }
          </div>
          <dl class="refs">
            <dt>Enquiry</dt><dd><a [routerLink]="['/enquiries', d.enquiry_id]">{{ d.enquiry_code }}</a> · {{ d.enquiry_category }}</dd>
            @if (d.generator_name) { <dt>Generator</dt><dd>{{ d.generator_name }}{{ d.site_name ? ' · ' + d.site_name : '' }}</dd> }
            @if (d.job_no) { <dt>Job card</dt><dd><a [routerLink]="['/job-cards', d.job_card_id]">{{ d.job_no }}</a></dd> }
          </dl>
        </section>
      </div>

      <section class="card" id="err-items">
        <div class="card-head"><h2><app-icon name="doc" [size]="18" /> Lines <span class="muted small">({{ filled().length }})</span></h2>
          @if (editable()) { <button class="btn sm" (click)="addRow()"><app-icon name="plus" [size]="14" /> Add line</button> }</div>
        <div class="table-wrap">
          <table class="table lines">
            <thead><tr><th class="n">No.</th><th>Description</th><th class="q">Qty</th><th class="u">Unit</th><th class="p">Unit price</th><th class="t">Total</th>@if (editable()) {<th class="ops"></th>}</tr></thead>
            <tbody>
              @for (it of items; track $index; let i = $index) {
                <tr>
                  <td class="n">{{ i + 1 }}</td>
                  @if (editable()) {
                    <td><input class="input" [(ngModel)]="it.description" (ngModelChange)="touch()" [attr.aria-label]="'Description line ' + (i + 1)" [class.invalid]="rowErr()[i + '.description']" placeholder="e.g. Top overhaul gasket kit complete" /></td>
                    <td class="q"><input class="input" type="number" min="0" step="any" [(ngModel)]="it.quantity" (ngModelChange)="touch()" [attr.aria-label]="'Quantity line ' + (i + 1)" placeholder="-" /></td>
                    <td class="u"><input class="input" [(ngModel)]="it.unit" (ngModelChange)="touch()" list="q-units" [attr.aria-label]="'Unit line ' + (i + 1)" /></td>
                    <td class="p"><input class="input num" type="number" min="0" step="any" [(ngModel)]="it.unit_price" (ngModelChange)="touch()" [attr.aria-label]="'Unit price line ' + (i + 1)" [class.invalid]="rowErr()[i + '.unit_price']" /></td>
                    <td class="t">{{ money(lineTotal(it)) }}</td>
                    <td class="ops">
                      <button class="btn ghost sm icon" (click)="move(i, -1)" [disabled]="i === 0" aria-label="Move up">↑</button>
                      <button class="btn ghost sm icon" (click)="move(i, 1)" [disabled]="i === items.length - 1" aria-label="Move down">↓</button>
                      <button class="btn ghost sm icon" (click)="removeRow(i)" aria-label="Remove line"><app-icon name="trash" [size]="14" /></button>
                    </td>
                  } @else {
                    <td>{{ it.description }}</td><td class="q">{{ it.quantity === null || it.quantity === '' ? '-' : +it.quantity! }}</td><td class="u">{{ it.unit }}</td>
                    <td class="p">{{ money(it.unit_price) }}</td><td class="t">{{ money(lineTotal(it)) }}</td>
                  }
                </tr>
              } @empty { <tr><td colspan="7"><div class="empty small">No lines yet.</div></td></tr> }
            </tbody>
            <tfoot>
              @if (f.vat_mode === 'Added') {
                <tr><td colspan="5" class="r">Subtotal</td><td class="t">{{ money(subtotal()) }}</td>@if (editable()) {<td></td>}</tr>
                <tr><td colspan="5" class="r">VAT {{ +f.vat_rate }}%</td><td class="t">{{ money(vat()) }}</td>@if (editable()) {<td></td>}</tr>
                <tr class="grand"><td colspan="5" class="r">Total in {{ cur() }}</td><td class="t">{{ money(subtotal() + vat()) }}</td>@if (editable()) {<td></td>}</tr>
              } @else {
                <tr class="grand"><td colspan="5" class="r">Total in {{ cur() }}</td><td class="t">{{ money(subtotal()) }} +VAT</td>@if (editable()) {<td></td>}</tr>
              }
            </tfoot>
          </table>
        </div>
        <datalist id="q-units"><option value="pc"></option><option value="pcs"></option><option value="set"></option><option value="M"></option><option value="Lts"></option><option value="kg"></option><option value="lot"></option><option value="job"></option></datalist>
        <p class="hint small">Leave Qty empty for lump-sum lines (e.g. Labour): the total equals the unit price and the print shows "-".</p>
      </section>

      <section class="card">
        <div class="card-head"><h2><app-icon name="edit" [size]="18" /> Notes and terms <span class="muted small">(one point per line)</span></h2></div>
        <div class="form-grid">
          <div class="field"><label>Section title</label>
            <select class="input" [(ngModel)]="f.notes_title" (ngModelChange)="touch()" [disabled]="!editable()"><option>NOTE</option><option>Features</option><option>Scope of work</option></select></div>
          <div class="field full"><label>{{ f.notes_title }}</label><textarea class="input" rows="4" [(ngModel)]="f.notes" (ngModelChange)="touch()" [disabled]="!editable()" placeholder="Civil work by others&#10;Power cable will be removed from 50KVA at Velos"></textarea></div>
          <div class="field full"><label>Delivery</label><textarea class="input" rows="2" [(ngModel)]="f.delivery" (ngModelChange)="touch()" [disabled]="!editable()"></textarea></div>
          <div class="field full"><label>Payment terms</label><textarea class="input" rows="3" [(ngModel)]="f.payment_terms" (ngModelChange)="touch()" [disabled]="!editable()"></textarea></div>
          <div class="field full"><label>Validity</label><textarea class="input" rows="2" [(ngModel)]="f.validity" (ngModelChange)="touch()" [disabled]="!editable()"></textarea></div>
          <div class="field full"><label>Exclusive of our offer</label><textarea class="input" rows="3" [(ngModel)]="f.exclusions" (ngModelChange)="touch()" [disabled]="!editable()"></textarea></div>
          <div class="field full"><label>Closing sentence</label><input class="input" [(ngModel)]="f.closing" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
          <div class="field"><label>Signed by</label><input class="input" [(ngModel)]="f.signatory_name" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
          <div class="field"><label>Title</label><input class="input" [(ngModel)]="f.signatory_title" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
        </div>
        @if (!d.has_signature || !d.has_stamp) {
          <p class="hint small"><app-icon name="alert" [size]="13" /> {{ !d.has_signature && !d.has_stamp ? 'Signature and stamp are' : !d.has_signature ? 'The signature is' : 'The stamp is' }} not uploaded yet:
            the Super Admin can add them under Quotations → Quotation settings.</p>
        }
      </section>

      @if (editable()) {
        <div class="actionbar">
          <span class="muted small">{{ dirty() ? 'Unsaved changes' : 'All changes saved' }}</span>
          <button class="btn" (click)="save()" [disabled]="busy()"><app-icon name="save" [size]="15" /> Save</button>
          <button class="btn primary" (click)="send()" [disabled]="busy()"><app-icon name="check" [size]="15" /> Mark as sent</button>
        </div>
        <div class="spacer"></div>
      }
    } @else { <div class="spinner"></div> }

    @if (emailing() && q(); as d) {
      <app-email-dialog docType="quotation" [docId]="d.quotation_id" [printPath]="'/quotations/' + d.quotation_id + '/print'"
        [note]="d.status === 'Draft' ? 'This draft will be saved and marked as Sent (locked, with signature and stamp) before it is e-mailed.' : ''"
        [beforeSend]="d.status === 'Draft' ? markSentForEmail : null" (closed)="emailing.set(false)" (sent)="reload()" />
    }
    @if (deciding(); as k) {
      <div class="modal-backdrop" (click)="deciding.set(null)">
        <div class="modal" (click)="$event.stopPropagation()">
          <div class="modal-head"><h3>Quotation {{ k === 'Accepted' ? 'accepted' : 'rejected' }}</h3></div>
          <div class="modal-body"><div class="field"><label>{{ k === 'Accepted' ? 'Order / LPO number or note (optional)' : 'Reason (optional)' }}</label>
            <input class="input" [(ngModel)]="decisionNote" [placeholder]="k === 'Accepted' ? 'e.g. LPO 4512' : 'e.g. Price too high'" /></div></div>
          <div class="modal-foot"><button class="btn" (click)="deciding.set(null)">Cancel</button>
            <button class="btn primary" (click)="setStatus(k, decisionNote)">Save</button></div>
        </div>
      </div>
    }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    h1 .badge { vertical-align: middle; font-size: 12px; margin-left: 6px; }
    .versions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px;
      a { border: 1px solid var(--border-strong); border-radius: 99px; padding: 2px 10px; font-size: 12.5px; color: var(--text); text-decoration: none; background: #fff;
        small { color: var(--muted); margin-left: 3px; } &.on { border-color: var(--primary); background: var(--green-50); font-weight: 600; } } }
    .alert { margin-bottom: 14px; }
    .card { margin-bottom: 14px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; @media (max-width: 1000px) { grid-template-columns: 1fr; } }
    .refs { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 12px 0 0; font-size: 13px; dt { color: var(--muted); } dd { margin: 0; } }
    .lines { td, th { vertical-align: middle; } .n { width: 40px; color: var(--muted); } .q { width: 90px; } .u { width: 90px; } .p { width: 140px; text-align: right; }
      .t { width: 150px; text-align: right; font-weight: 600; white-space: nowrap; } .ops { width: 120px; white-space: nowrap; text-align: right; } .r { text-align: right; }
      .num { text-align: right; } tfoot td { border-top: 1px solid var(--border); padding-top: 8px; } tr.grand td { font-weight: 700; font-size: 15px; color: var(--green-800); } }
    .hint { margin: 8px 0 0; }
    .actionbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; align-items: center; justify-content: flex-end; gap: 10px;
      padding: 10px 24px; background: rgba(255, 255, 255, .96); border-top: 1px solid var(--border); box-shadow: 0 -6px 20px rgba(14, 55, 64, .08);
      span { margin-right: auto; } }
    @media (min-width: 961px) { .actionbar { left: auto; width: min(520px, 60vw); right: 28px; bottom: 22px; border-radius: 14px; border: 1px solid var(--border); } }
    .spacer { height: 80px; }`,
})
export class QuotationDetailComponent {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected auth = inject(AuthService);
  protected money = money;

  protected q = signal<Quotation | null>(null);
  protected busy = signal(false);
  protected dirty = signal(false);
  protected rev = signal(0); // bumps on every edit so totals recompute
  protected errors = signal<Record<string, string>>({});
  protected rowErr = signal<Record<string, boolean>>({});
  protected deciding = signal<'Accepted' | 'Rejected' | null>(null);
  protected decisionNote = '';
  protected emailing = signal(false);
  protected items: QuotationItem[] = [];
  protected f = this.blankForm();

  protected editable = computed(() => { const d = this.q(); return !!d && d.status === 'Draft' && this.auth.canEdit(d.created_by); });
  protected filled = computed(() => { this.rev(); return this.items.filter(i => i.description.trim()); });
  protected subtotal = computed(() => { this.rev(); return this.items.filter(i => i.description.trim()).reduce((s, i) => s + this.lineTotal(i), 0); });
  protected vat = computed(() => { this.rev(); return this.f.vat_mode === 'Added' ? Math.round(this.subtotal() * (+this.f.vat_rate || 0)) / 100 : 0; });
  protected nextRev = computed(() => Math.max(0, ...(this.q()?.versions ?? []).map(v => v.revision)) + 1);

  constructor() {
    // Reload when the route id changes (switching between versions)
    effect(() => { const id = Number(this.id()); untracked(() => this.load(id)); });
  }

  private blankForm() {
    return { quote_date: '', currency: 'KES', vat_mode: 'Excluded', vat_rate: 16 as number | string, to_block: '', attn_name: '', attn_email: '', attn_phone: '',
      salutation: 'Dear Sir/Madam', subject: '', notes_title: 'NOTE', notes: '', delivery: '', payment_terms: '', validity: '', exclusions: '',
      closing: '', signatory_name: '', signatory_title: '' };
  }

  private load(id: number) {
    this.q.set(null);
    this.api.quotation(id).subscribe({ next: d => this.apply(d), error: e => { this.toast.fromError(e); this.router.navigate(['/quotations']); } });
  }

  private apply(d: Quotation) {
    this.q.set(d);
    this.items = (d.items ?? []).map(i => ({ ...i, quantity: i.quantity === null ? null : +i.quantity, unit_price: +i.unit_price }));
    if (!this.items.length && d.status === 'Draft') this.items = [this.blankRow()];
    const v = (x: string | null | undefined) => x ?? '';
    this.f = {
      quote_date: d.quote_date, currency: d.currency, vat_mode: d.vat_mode, vat_rate: +d.vat_rate, to_block: v(d.to_block), attn_name: v(d.attn_name),
      attn_email: v(d.attn_email), attn_phone: v(d.attn_phone), salutation: d.salutation, subject: d.subject, notes_title: d.notes_title, notes: v(d.notes),
      delivery: v(d.delivery), payment_terms: v(d.payment_terms), validity: v(d.validity), exclusions: v(d.exclusions), closing: v(d.closing),
      signatory_name: v(d.signatory_name), signatory_title: v(d.signatory_title),
    };
    this.dirty.set(false); this.rev.update(n => n + 1);
  }

  back() { goBack(this.router, ['/quotations']); }
  custName(d: Quotation) { return d.customer_type === 'Company' ? (d.company_name || d.customer_name) : d.customer_name; }
  cur() { return this.f.currency === 'USD' ? 'USD' : 'Kshs.'; }
  lineTotal(i: QuotationItem) {
    const q = i.quantity === null || i.quantity === '' ? 1 : +i.quantity;
    return Math.round((isFinite(q) ? q : 0) * (+i.unit_price || 0) * 100) / 100;
  }
  touch() { this.dirty.set(true); this.rev.update(n => n + 1); if (Object.keys(this.rowErr()).length) this.rowErr.set({}); }

  private blankRow(): QuotationItem { return { description: '', quantity: 1, unit: '', unit_price: 0 }; }
  addRow() { this.items = [...this.items, this.blankRow()]; this.touch(); }
  removeRow(i: number) { this.items = this.items.filter((_, k) => k !== i); this.touch(); }
  move(i: number, by: number) {
    const j = i + by; if (j < 0 || j >= this.items.length) return;
    const a = [...this.items]; [a[i], a[j]] = [a[j], a[i]]; this.items = a; this.touch();
  }

  private body() {
    return { ...this.f, vat_rate: +this.f.vat_rate || 0,
      items: this.items.filter(i => i.description.trim() || +i.unit_price > 0)
        .map(i => ({ ...i, quantity: i.quantity === '' || i.quantity === null ? null : +i.quantity, unit_price: +i.unit_price || 0 })) };
  }

  save(then?: () => void) {
    const re: Record<string, boolean> = {};
    this.items.forEach((it, i) => { if (!it.description.trim() && +it.unit_price > 0) re[i + '.description'] = true; });
    this.rowErr.set(re);
    if (Object.keys(re).length) { this.toast.error('Each priced line needs a description'); return; }
    if (!this.f.subject.trim()) { this.errors.set({ subject: 'Enter the subject' }); return; }
    this.busy.set(true);
    this.api.saveQuotation(Number(this.id()), this.body()).subscribe({
      next: d => { this.busy.set(false); this.apply(d); if (then) then(); else this.toast.success('Quotation saved'); },
      error: e => {
        this.busy.set(false);
        const fe = this.toast.fromError(e); this.errors.set(fe);
        const r: Record<string, boolean> = {};
        Object.keys(fe).forEach(k => { const m = /^items\.(\d+)\.(\w+)$/.exec(k); if (m) r[m[1] + '.' + m[2]] = true; });
        this.rowErr.set(r);
      },
    });
  }

  send() {
    if (!this.filled().length) { this.toast.error('Add at least one line'); return; }
    if (!confirm('Mark this quotation as sent to the customer? It will be locked; changes then need a revision.')) return;
    this.save(() => this.setStatus('Sent'));
  }

  openEmail() {
    if (this.editable() && !this.filled().length) { this.toast.error('Add at least one line first'); return; }
    this.emailing.set(true);
  }

  reload() { this.load(Number(this.id())); }

  /** Before e-mailing a draft: save it and mark it Sent, so the PDF carries the signature and stamp. */
  protected markSentForEmail = (): Promise<boolean> => new Promise(resolve => {
    this.api.saveQuotation(Number(this.id()), this.body()).subscribe({
      next: () => this.api.quotationStatus(Number(this.id()), 'Sent').subscribe({
        next: d => { this.apply(d); resolve(true); },
        error: e => { this.toast.fromError(e); resolve(false); },
      }),
      error: e => { this.toast.fromError(e); resolve(false); },
    });
  });

  decide(k: 'Accepted' | 'Rejected') { this.decisionNote = ''; this.deciding.set(k); }

  setStatus(status: string, note = '') {
    this.busy.set(true);
    this.api.quotationStatus(Number(this.id()), status, note).subscribe({
      next: d => { this.busy.set(false); this.deciding.set(null); this.apply(d); this.toast.success(`${d.quote_no}: ${d.status}`); },
      error: e => { this.busy.set(false); this.toast.fromError(e); },
    });
  }

  revise() {
    this.api.reviseQuotation(Number(this.id())).subscribe({
      next: d => { this.toast.success(`${d.quote_no} created. Make your changes, then mark it as sent`); this.router.navigate(['/quotations', d.quotation_id]); },
      error: e => this.toast.fromError(e),
    });
  }

  duplicate() {
    this.api.duplicateQuotation(Number(this.id())).subscribe({
      next: d => { this.toast.success(`${d.quote_no} created as a copy`); this.router.navigate(['/quotations', d.quotation_id]); },
      error: e => this.toast.fromError(e),
    });
  }

  print() {
    const open = () => window.open(`/quotations/${this.id()}/print`, '_blank');
    if (this.editable() && this.dirty()) this.save(open); else open();
  }

  remove() {
    const d = this.q(); if (!d) return;
    if (!confirm(`Delete ${d.quote_no}? This can't be undone.`)) return;
    this.api.deleteQuotation(d.quotation_id).subscribe({ next: r => { this.toast.success(r.message); this.router.navigate(['/quotations'], { replaceUrl: true }); }, error: e => this.toast.fromError(e) });
  }
}
