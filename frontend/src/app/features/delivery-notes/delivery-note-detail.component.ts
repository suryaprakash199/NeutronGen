import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { compressImage } from '../../core/image';
import { DeliveryNote, DeliveryNoteItem, Employee, DnSuggestion } from '../../core/models';
import { goBack } from '../../core/back';
import { ToastService } from '../../core/toast.service';
import { CameraCaptureComponent } from '../../shared/camera-capture.component';
import { EmailDialogComponent } from '../../shared/email-dialog.component';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { SignaturePadComponent } from '../../shared/signature-pad.component';

const UNITS = ['pcs', 'set', 'pair', 'litres', 'kg', 'metres', 'box', 'roll', 'can', 'drum'];

/** Fill a delivery note: parts list, who received it, customer + employee signatures, optional stamp photo. */
@Component({
  selector: 'app-delivery-note-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe, SignaturePadComponent, CameraCaptureComponent, EmailDialogComponent],
  template: `
    @if (dn(); as d) {
      <div class="page-head">
        <div>
          <a href="/delivery-notes" class="back" (click)="$event.preventDefault(); back()"><app-icon name="chevronLeft" [size]="14" /> Back</a>
          <h1>{{ d.dn_no }} <span class="badge" [class.jc-open]="d.status === 'Draft'" [class.jc-approved]="d.status === 'Delivered'">{{ d.status === 'Draft' ? 'Draft · not signed' : 'Delivered' }}</span></h1>
          <p>{{ custName(d) }}{{ d.site_name ? ' · ' + d.site_name : '' }} · {{ d.dn_date | dt:'date' }}
            @if (d.delivered_at) { · signed {{ d.delivered_at | dt }} }</p>
        </div>
        <div class="actions">
          <button class="btn" (click)="print()"><app-icon name="printer" [size]="16" /> Print / PDF</button>
          <button class="btn" (click)="openEmail()"><app-icon name="mail" [size]="16" /> Email</button>
          @if (auth.isSuperAdmin() && d.status === 'Delivered') { <button class="btn" (click)="reopen()"><app-icon name="refresh" [size]="16" /> Reopen</button> }
          @if (auth.canDelete()) { <button class="btn danger icon" (click)="remove()" title="Delete delivery note" aria-label="Delete delivery note"><app-icon name="trash" [size]="16" /></button> }
        </div>
      </div>

      @if (d.status === 'Delivered') {
        <div class="alert ok"><app-icon name="check" [size]="16" /> Signed by {{ d.received_by_name }} and {{ d.delivered_by_name }}. This delivery note is locked.</div>
      } @else if (!editable()) {
        <div class="alert warn"><app-icon name="lock" [size]="16" /> Only {{ d.delivered_by_name }} (delivering) or the creator can fill in this delivery note.</div>
      }

      <section class="card">
        <div class="card-head"><h2><app-icon name="doc" [size]="18" /> Details</h2></div>
        <dl class="info">
          <div><dt>Customer</dt><dd>{{ custName(d) }}<small>{{ d.customer_type === 'Company' ? 'Company' : 'Private' }} · KRA PIN {{ d.kra_pin || '—' }}</small></dd></div>
          <div><dt>Site</dt><dd>{{ d.site_name || '—' }}<small>{{ [d.site_address, d.site_town].join(' ').trim() }}</small></dd></div>
          <div><dt>Generator</dt><dd>{{ d.generator_name || '—' }}<small>{{ d.brand }} {{ d.model }} {{ d.kva_rating ? (+d.kva_rating) + ' kVA' : '' }} {{ d.serial_number ? '· S/N ' + d.serial_number : '' }}</small></dd></div>
          <div><dt>Enquiry</dt><dd>@if (auth.isEmployee()) { {{ d.enquiry_code }} } @else { <a [routerLink]="['/enquiries', d.enquiry_id]">{{ d.enquiry_code }}</a> }
            <small>{{ d.enquiry_category }} · {{ d.reason_for_call }}</small></dd></div>
          @if (d.job_no) { <div><dt>Job card</dt><dd><a [routerLink]="['/job-cards', d.job_card_id]">{{ d.job_no }}</a></dd></div> }
        </dl>
        <div class="form-grid">
          <div class="field"><label>Date</label><input class="input" type="date" [(ngModel)]="f.dn_date" (ngModelChange)="touch()" [disabled]="!editable()" /></div>
          <div class="field"><label>Vehicle no.</label><input class="input" [(ngModel)]="f.vehicle_no" (ngModelChange)="touch()" [disabled]="!editable()" placeholder="e.g. KDA 123X" /></div>
          <div class="field"><label>Delivered by</label>
            @if (auth.isManager() && editable()) {
              <select class="input" [(ngModel)]="f.delivered_by" (ngModelChange)="touch()">
                @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }
              </select>
            } @else { <input class="input" [value]="d.delivered_by_name || ''" disabled /> }
          </div>
        </div>
      </section>

      <section class="card" id="err-items">
        <div class="card-head"><h2><app-icon name="truck" [size]="18" /> Parts delivered <span class="muted small">({{ items.length }})</span></h2>
          @if (editable()) { <button class="btn sm" (click)="addRow()"><app-icon name="plus" [size]="14" /> Add part</button> }</div>
        @if (editable() && freeSuggestions().length) {
          <div class="sugg"><span class="muted small">This generator's parts:</span>
            @for (s of freeSuggestions(); track s.part_number) {
              <button type="button" class="chip" (click)="addSuggestion(s)"><app-icon name="plus" [size]="12" /> {{ s.description }} <b>{{ s.part_number }}</b>{{ (s.quantity ?? 1) > 1 ? ' ×' + s.quantity : '' }}</button>
            }
          </div>
        }
        <div class="table-wrap">
          <table class="table items">
            <thead><tr><th class="n">#</th><th>Description *</th><th>Part number</th><th class="q">Qty *</th><th class="u">Unit</th><th>Remarks</th>@if (editable()) {<th></th>}</tr></thead>
            <tbody>
              @for (it of items; track $index; let i = $index) {
                <tr>
                  <td class="n">{{ i + 1 }}</td>
                  @if (editable()) {
                    <td><input class="input" [(ngModel)]="it.description" (ngModelChange)="touch()" [attr.aria-label]="'Description line ' + (i + 1)" list="dn-desc" placeholder="e.g. Oil filter" [class.invalid]="rowErr()[i + '.description']" /></td>
                    <td><input class="input mono" [(ngModel)]="it.part_number" (ngModelChange)="touch()" [attr.aria-label]="'Part number line ' + (i + 1)" /></td>
                    <td class="q"><input class="input" type="number" min="0" step="0.5" [(ngModel)]="it.quantity" (ngModelChange)="touch()" [attr.aria-label]="'Quantity line ' + (i + 1)" [class.invalid]="rowErr()[i + '.quantity']" /></td>
                    <td class="u"><input class="input" [(ngModel)]="it.unit" (ngModelChange)="touch()" list="dn-units" [attr.aria-label]="'Unit line ' + (i + 1)" /></td>
                    <td><input class="input" [(ngModel)]="it.remarks" (ngModelChange)="touch()" [attr.aria-label]="'Remarks line ' + (i + 1)" /></td>
                    <td><button class="btn ghost sm icon" (click)="removeRow(i)" aria-label="Remove line"><app-icon name="trash" [size]="14" /></button></td>
                  } @else {
                    <td>{{ it.description }}</td><td class="mono">{{ it.part_number || '—' }}</td><td class="q">{{ +it.quantity }}</td><td class="u">{{ it.unit }}</td><td>{{ it.remarks || '' }}</td>
                  }
                </tr>
              } @empty {
                <tr><td [attr.colspan]="editable() ? 7 : 6"><div class="empty small">No parts yet. @if (editable()) { Click <b>Add part</b> or pick one of the generator's parts above. }</div></td></tr>
              }
            </tbody>
          </table>
        </div>
        @if (errors()['items']) { <span class="error">{{ errors()['items'] }}</span> }
        <datalist id="dn-units">@for (u of units; track u) { <option [value]="u"></option> }</datalist>
        <datalist id="dn-desc">@for (s of d.suggestions ?? []; track s.part_number) { <option [value]="s.description"></option> }
          <option value="Engine oil 15W-40"></option><option value="Coolant"></option><option value="Battery 12V"></option><option value="Fan belt"></option>
          <option value="AVR"></option><option value="Starter motor"></option><option value="Battery charger"></option></datalist>
      </section>

      <section class="card">
        <div class="card-head"><h2><app-icon name="user" [size]="18" /> Received by</h2></div>
        <div class="form-grid">
          <div class="field" id="err-received_by_name"><label>Name of person receiving <span class="req">*</span></label>
            <input class="input" [(ngModel)]="f.received_by_name" (ngModelChange)="touch(); clear('received_by_name')" [disabled]="!editable()" [class.invalid]="errors()['received_by_name']" />
            @if (errors()['received_by_name']) { <span class="error">{{ errors()['received_by_name'] }}</span> }</div>
          <div class="field"><label>Phone</label>
            <input class="input" type="tel" [(ngModel)]="f.received_by_phone" (ngModelChange)="touch()" [disabled]="!editable()" placeholder="+254 7xx xxx xxx" /></div>
          <div class="field full"><label>Notes</label>
            <textarea class="input" rows="2" [(ngModel)]="f.notes" (ngModelChange)="touch()" [disabled]="!editable()" placeholder="e.g. Delivered to the store room, old filters taken back"></textarea></div>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><h2><app-icon name="edit" [size]="18" /> Signatures</h2></div>
        <div class="sigs">
          <div id="err-customer_signature">
            <app-signature-pad label="Customer signature" [value]="sig.customer" [disabled]="!editable()" (changed)="sig.customer = $event; touch(); clear('customer_signature')" />
            @if (errors()['customer_signature']) { <span class="error">{{ errors()['customer_signature'] }}</span> }
          </div>
          <div id="err-employee_signature">
            <app-signature-pad [label]="'Employee signature · ' + (d.delivered_by_name || '')" [value]="sig.employee" [disabled]="!editable()" (changed)="sig.employee = $event; touch(); clear('employee_signature')" />
            @if (errors()['employee_signature']) { <span class="error">{{ errors()['employee_signature'] }}</span> }
          </div>
        </div>
        <div class="stamp">
          <b class="small">Customer stamp (optional)</b>
          @if (d.has_stamp) {
            <img [src]="stampUrl()" alt="Customer stamp" />
            @if (editable()) { <button class="btn ghost sm" (click)="removeStamp()"><app-icon name="trash" [size]="14" /> Remove</button> }
          } @else if (editable()) {
            <div class="row"><button class="btn sm" (click)="camera.set(true)"><app-icon name="camera" [size]="14" /> Take photo</button>
              <label class="btn ghost sm"><app-icon name="image" [size]="14" /> From gallery<input type="file" accept="image/*" hidden (change)="pickStamp($event)" /></label></div>
          } @else { <span class="muted small">No stamp</span> }
        </div>
      </section>

      @if (editable()) {
        <div class="actionbar">
          <span class="muted small">{{ dirty() ? 'Unsaved changes' : 'All changes saved' }}</span>
          <button class="btn" (click)="save()" [disabled]="busy()"><app-icon name="save" [size]="15" /> Save</button>
          <button class="btn primary" (click)="deliver()" [disabled]="busy()"><app-icon name="check" [size]="15" /> Mark delivered</button>
        </div>
        <div class="spacer"></div>
      }
    } @else { <div class="spinner"></div> }

    @if (emailing() && dn(); as d) {
      <app-email-dialog docType="delivery_note" [docId]="d.dn_id" [printPath]="'/delivery-notes/' + d.dn_id + '/print'"
        [note]="d.status === 'Draft' ? 'This delivery note is not signed yet; the PDF will show DRAFT.' : ''" (closed)="emailing.set(false)" />
    }
    @if (camera()) {
      <app-camera-capture title="Photo of customer stamp" [remaining]="1" (captured)="uploadStamp($event)" (closed)="camera.set(false)" />
    }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    h1 .badge { vertical-align: middle; font-size: 12px; margin-left: 6px; }
    .card { margin-bottom: 14px; }
    .alert { margin-bottom: 14px; }
    .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 16px; margin: 0 0 14px;
      dt { font-size: 12px; color: var(--muted); } dd { margin: 2px 0 0; font-weight: 600; small { display: block; font-weight: 400; color: var(--muted); font-size: 12px; } } }
    .sugg { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 10px; }
    .chip { display: inline-flex; align-items: center; gap: 4px; border: 1px dashed var(--green-300); background: var(--green-50); color: var(--green-800);
      border-radius: 99px; padding: 4px 10px; font: 500 12.5px var(--font); cursor: pointer; &:hover { border-style: solid; } b { font-family: ui-monospace, Consolas, monospace; } }
    .items { td, th { vertical-align: middle; } .n { width: 32px; color: var(--muted); } .q { width: 96px; } .u { width: 110px; } .input { min-width: 80px; } }
    .mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; }
    .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; @media (max-width: 760px) { grid-template-columns: 1fr; } }
    .stamp { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start;
      img { max-width: 240px; max-height: 140px; border-radius: 10px; border: 1px solid var(--border); } .row { display: flex; gap: 8px; } label { cursor: pointer; } }
    .actionbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; align-items: center; justify-content: flex-end; gap: 10px;
      padding: 10px 24px; background: rgba(255, 255, 255, .96); border-top: 1px solid var(--border); box-shadow: 0 -6px 20px rgba(14, 55, 64, .08);
      span { margin-right: auto; } }
    @media (min-width: 961px) { .actionbar { left: auto; width: min(520px, 60vw); right: 28px; bottom: 22px; border-radius: 14px; border: 1px solid var(--border); } }
    .spacer { height: 80px; }`,
})
export class DeliveryNoteDetailComponent implements OnInit {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected dn = signal<DeliveryNote | null>(null);
  protected employees = signal<Employee[]>([]);
  protected busy = signal(false);
  protected dirty = signal(false);
  protected camera = signal(false);
  protected emailing = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected rowErr = signal<Record<string, boolean>>({});
  protected stampVer = signal('');
  protected units = UNITS;
  protected items: DeliveryNoteItem[] = [];
  protected f = { dn_date: '', vehicle_no: '', delivered_by: '', received_by_name: '', received_by_phone: '', notes: '' };
  protected sig: { customer: string | null; employee: string | null } = { customer: null, employee: null };

  protected editable = computed(() => {
    const d = this.dn();
    return !!d && d.status === 'Draft' && this.auth.canEdit(d.delivered_by, d.created_by);
  });
  protected freeSuggestions = computed(() => {
    const d = this.dn();
    this.dirty(); // re-evaluate when lines change
    const used = new Set(this.items.map(i => (i.part_number ?? '').trim()));
    return (d?.suggestions ?? []).filter(s => !used.has(s.part_number));
  });
  protected stampUrl = computed(() => this.api.dnStampUrl(Number(this.id()), this.auth.token, this.stampVer()));

  back() { goBack(this.router, ['/delivery-notes']); }

  ngOnInit() {
    this.load();
    if (this.auth.isManager()) this.api.employees(true).subscribe(e => this.employees.set(e));
  }

  private load() {
    this.api.deliveryNote(Number(this.id())).subscribe({
      next: d => this.apply(d),
      error: e => { this.toast.fromError(e); this.router.navigate(['/delivery-notes'], { replaceUrl: true }); },
    });
  }

  private apply(d: DeliveryNote) {
    this.dn.set(d);
    this.items = (d.items ?? []).map(i => ({ ...i, quantity: +i.quantity }));
    if (!this.items.length && d.status === 'Draft') this.items = [this.blankRow()];
    this.f = {
      dn_date: d.dn_date, vehicle_no: d.vehicle_no ?? '', delivered_by: String(d.delivered_by ?? ''),
      received_by_name: d.received_by_name ?? '', received_by_phone: d.received_by_phone ?? '', notes: d.notes ?? '',
    };
    this.sig = { customer: d.customer_signature ?? null, employee: d.employee_signature ?? null };
    this.dirty.set(false);
  }

  custName(d: DeliveryNote) { return d.customer_type === 'Company' ? (d.company_name || d.customer_name) : d.customer_name; }
  touch() { this.dirty.set(true); this.clear('items'); if (Object.keys(this.rowErr()).length) this.rowErr.set({}); }
  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  private blankRow(): DeliveryNoteItem { return { description: '', part_number: '', quantity: 1, unit: 'pcs', remarks: '' }; }
  addRow() { this.items = [...this.items, this.blankRow()]; this.touch(); }
  removeRow(i: number) { this.items = this.items.filter((_, k) => k !== i); this.touch(); }
  addSuggestion(s: DnSuggestion) {
    const empty = this.items.findIndex(i => !i.description.trim() && !(i.part_number ?? '').trim());
    const row = { description: s.description, part_number: s.part_number, quantity: s.quantity ?? 1, unit: s.unit, remarks: s.remarks ?? '' };
    this.items = empty >= 0 ? this.items.map((x, k) => (k === empty ? row : x)) : [...this.items, row];
    this.touch();
  }

  private body() {
    const b: Record<string, unknown> = {
      dn_date: this.f.dn_date, vehicle_no: this.f.vehicle_no, received_by_name: this.f.received_by_name,
      received_by_phone: this.f.received_by_phone, notes: this.f.notes,
      items: this.items.filter(i => i.description.trim() || (i.part_number ?? '').trim()), customer_signature: this.sig.customer, employee_signature: this.sig.employee,
    };
    if (this.auth.isManager()) b['delivered_by'] = Number(this.f.delivered_by) || null;
    return b;
  }

  private checkRows(): boolean {
    const re: Record<string, boolean> = {};
    this.items.forEach((it, i) => {
      const blank = !it.description.trim() && !(it.part_number ?? '').trim();
      if (blank) return;
      if (!it.description.trim()) re[i + '.description'] = true;
      if (!(+it.quantity > 0)) re[i + '.quantity'] = true;
    });
    this.rowErr.set(re);
    if (Object.keys(re).length) { this.toast.error('Each part needs a description and a quantity above 0'); return false; }
    return true;
  }

  save(then?: () => void) {
    if (!this.checkRows()) return;
    this.busy.set(true);
    this.api.saveDeliveryNote(Number(this.id()), this.body()).subscribe({
      next: d => { this.busy.set(false); this.apply(d); if (then) then(); else this.toast.success('Delivery note saved'); },
      error: e => {
        this.busy.set(false);
        const fe = this.toast.fromError(e);
        this.errors.set(fe);
        const re: Record<string, boolean> = {};
        Object.keys(fe).forEach(k => { const m = /^items\.(\d+)\.(\w+)$/.exec(k); if (m) re[m[1] + '.' + m[2]] = true; });
        this.rowErr.set(re);
      },
    });
  }

  deliver() {
    const err: Record<string, string> = {};
    const filled = this.items.filter(i => i.description.trim());
    if (!filled.length) err['items'] = 'Add at least one part';
    if (!this.f.received_by_name.trim()) err['received_by_name'] = 'Enter the name of the person receiving the parts';
    if (!this.sig.customer) err['customer_signature'] = 'The customer must sign';
    if (!this.sig.employee) err['employee_signature'] = 'The employee must sign';
    this.errors.set(err);
    const first = Object.keys(err)[0];
    if (first) { document.getElementById('err-' + first)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!confirm('Mark as delivered? After this the delivery note is locked.')) return;
    this.save(() => {
      this.busy.set(true);
      this.api.deliverDeliveryNote(Number(this.id())).subscribe({
        next: d => { this.busy.set(false); this.apply(d); this.toast.success(`${d.dn_no} delivered and signed`); },
        error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
      });
    });
  }

  async pickStamp(ev: Event) {
    const inp = ev.target as HTMLInputElement;
    const f = inp.files?.[0]; inp.value = '';
    if (f) await this.uploadStamp(f);
  }

  async uploadStamp(file: File) {
    try {
      const blob = await compressImage(file);
      this.api.uploadDnStamp(Number(this.id()), blob).subscribe({
        next: d => { this.stampVer.set(String(Date.now())); this.dn.update(x => (x ? { ...x, has_stamp: d.has_stamp } : x)); this.toast.success('Stamp photo added'); },
        error: e => this.toast.fromError(e),
      });
    } catch (e) { this.toast.error((e as Error).message); }
  }

  removeStamp() {
    this.api.deleteDnStamp(Number(this.id())).subscribe({
      next: d => this.dn.update(x => (x ? { ...x, has_stamp: d.has_stamp } : x)),
      error: e => this.toast.fromError(e),
    });
  }

  openEmail() {
    const go = () => this.emailing.set(true);
    if (this.editable() && this.dirty()) this.save(go); else go();
  }

  print() {
    const open = () => window.open(`/delivery-notes/${this.id()}/print`, '_blank');
    if (this.editable() && this.dirty()) this.save(open); else open();
  }

  reopen() {
    if (!confirm('Reopen this delivery note to correct it? Both signatures will be cleared and must be signed again.')) return;
    this.api.reopenDeliveryNote(Number(this.id())).subscribe({ next: d => { this.apply(d); this.toast.success('Reopened. Correct it and get it signed again'); }, error: e => this.toast.fromError(e) });
  }

  remove() {
    const d = this.dn(); if (!d) return;
    if (!confirm(`Delete ${d.dn_no}? This can't be undone.`)) return;
    this.api.deleteDeliveryNote(d.dn_id).subscribe({ next: r => { this.toast.success(r.message); this.router.navigate(['/delivery-notes']); }, error: e => this.toast.fromError(e) });
  }
}
