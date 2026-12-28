import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { pdfFromPrintPage } from '../core/pdf';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';
import { DtPipe } from './pipes';

export type EmailDocType = 'quotation' | 'job_card' | 'delivery_note';

interface EmailInfo {
  enabled: boolean; from: string; from_name: string; to: string; subject: string; message: string; file_name: string; my_email: string;
  history: { email_id: number; to_addresses: string; cc_addresses: string | null; subject: string; status: 'Sent' | 'Failed'; error: string | null; sent_at: string; sent_by_name: string }[];
}

/** E-mail a quotation / job card / delivery note: To, CC, subject, message; the PDF is made from the print page and attached. */
@Component({
  selector: 'app-email-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, DtPipe],
  template: `
    <div class="modal-backdrop" (click)="!busy() && closed.emit()">
      <div class="modal wide" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" aria-label="Send by e-mail">
        <div class="modal-head"><h3><app-icon name="mail" [size]="18" /> Send by e-mail</h3>
          <button class="btn ghost icon" (click)="closed.emit()" [disabled]="busy()" aria-label="Close"><app-icon name="close" /></button></div>
        <div class="modal-body">
          @if (info(); as v) {
            @if (!v.enabled) {
              <div class="alert warn"><app-icon name="alert" [size]="16" />
                <span>E-mail is not set up on the server yet. Ask the administrator to fill in the mail settings in <code>backend/.env</code> (see the deployment guide).</span></div>
            }
            @if (note()) { <div class="alert info"><app-icon name="alert" [size]="16" /> <span>{{ note() }}</span></div> }
            <div class="from muted small">From: <b>{{ v.from_name }}</b> &lt;{{ v.from }}&gt; · replies go to {{ v.my_email || v.from }}</div>
            <div class="form-grid">
              <div class="field full"><label for="em-to">To <span class="req">*</span></label>
                <input id="em-to" class="input" type="email" multiple [(ngModel)]="to" (input)="clear('to')" [class.invalid]="errors()['to']" placeholder="customer@example.com, another@example.com" />
                @if (errors()['to']) { <span class="error">{{ errors()['to'] }}</span> }</div>
              <div class="field full"><label for="em-cc">CC</label>
                <input id="em-cc" class="input" [(ngModel)]="cc" (input)="clear('cc')" [class.invalid]="errors()['cc']" placeholder="Optional" />
                @if (errors()['cc']) { <span class="error">{{ errors()['cc'] }}</span> }</div>
              <label class="check full"><input type="checkbox" [(ngModel)]="copyMe" /> Send me a copy ({{ v.my_email }})</label>
              <div class="field full"><label for="em-sub">Subject <span class="req">*</span></label>
                <input id="em-sub" class="input" [(ngModel)]="subject" (input)="clear('subject')" [class.invalid]="errors()['subject']" />
                @if (errors()['subject']) { <span class="error">{{ errors()['subject'] }}</span> }</div>
              <div class="field full"><label for="em-msg">Message</label>
                <textarea id="em-msg" class="input" rows="9" [(ngModel)]="message"></textarea></div>
            </div>
            <div class="att"><app-icon name="doc" [size]="18" /> <b>{{ v.file_name }}</b> <span class="muted small">PDF, attached when you press Send</span></div>
            @if (v.history.length) {
              <h4 class="sec">Sent before</h4>
              <ul class="hist">
                @for (h of v.history; track h.email_id) {
                  <li [class.failed]="h.status === 'Failed'">
                    <span class="when">{{ h.sent_at | dt }}</span> <b>{{ h.status === 'Sent' ? 'Sent' : 'Failed' }}</b> to {{ h.to_addresses }}{{ h.cc_addresses ? ' (cc ' + h.cc_addresses + ')' : '' }}
                    @if (h.sent_by_name) { <span class="muted"> · by {{ h.sent_by_name }}</span> }
                    @if (h.error) { <div class="small">{{ h.error }}</div> }
                  </li>
                }
              </ul>
            }
          } @else { <div class="spinner"></div> }
        </div>
        <div class="modal-foot">
          <span class="muted small step">{{ step() }}</span>
          <button class="btn" (click)="closed.emit()" [disabled]="busy()">Cancel</button>
          <button class="btn primary" (click)="send()" [disabled]="busy() || !info()?.enabled"><app-icon name="mail" [size]="15" /> {{ busy() ? 'Sending…' : 'Send' }}</button>
        </div>
      </div>
    </div>`,
  styles: `
    .from { margin: 0 0 10px; }
    .att { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding: 10px 12px; border: 1px dashed var(--border-strong); border-radius: 10px; background: var(--green-50); }
    .sec { margin: 16px 0 6px; font-size: 13.5px; color: var(--green-800); }
    .hist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px;
      li { padding: 6px 10px; line-height: 1.5; .when { margin-right: 6px; color: var(--muted); } border-radius: 8px; background: var(--gray-bg); } li.failed { background: var(--red-bg); color: var(--red); } }
    .step { margin-right: auto; }
    .alert.info { background: var(--blue-bg); color: var(--blue); }`,
})
export class EmailDialogComponent implements OnInit {
  readonly docType = input.required<EmailDocType>();
  readonly docId = input.required<number>();
  /** Print page of the document, e.g. /quotations/5/print */
  readonly printPath = input.required<string>();
  /** Shown above the form (e.g. "This quotation will be marked as Sent"). */
  readonly note = input('');
  /** Runs before the PDF is made (e.g. mark a draft quotation as Sent). Resolve false to stop. */
  readonly beforeSend = input<(() => Promise<boolean>) | null>(null);
  readonly closed = output<void>();
  readonly sent = output<void>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected info = signal<EmailInfo | null>(null);
  protected busy = signal(false);
  protected step = signal('');
  protected errors = signal<Record<string, string>>({});
  protected to = '';
  protected cc = '';
  protected copyMe = true;
  protected subject = '';
  protected message = '';

  ngOnInit() {
    this.api.emailInfo(this.docType(), this.docId()).subscribe({
      next: v => { this.info.set(v); this.to = v.to; this.subject = v.subject; this.message = v.message; },
      error: e => { this.toast.fromError(e); this.closed.emit(); },
    });
  }

  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  async send() {
    const err: Record<string, string> = {};
    const list = (s: string) => s.split(/[,;\s]+/).filter(Boolean);
    const bad = (s: string) => list(s).find(a => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a));
    if (!list(this.to).length) err['to'] = 'Enter at least one e-mail address';
    else if (bad(this.to)) err['to'] = `"${bad(this.to)}" is not a valid e-mail address`;
    if (bad(this.cc)) err['cc'] = `"${bad(this.cc)}" is not a valid e-mail address`;
    if (!this.subject.trim()) err['subject'] = 'Enter a subject';
    this.errors.set(err);
    if (Object.keys(err).length) return;

    this.busy.set(true);
    try {
      const before = this.beforeSend();
      if (before) { this.step.set('Preparing…'); if (!(await before())) { this.busy.set(false); this.step.set(''); return; } }
      this.step.set('Creating the PDF…');
      const pdf = await pdfFromPrintPage(this.printPath());
      this.step.set('Sending…');
      this.api.emailDocument({ doc_type: this.docType(), doc_id: this.docId(), to: this.to, cc: this.cc, copy_me: this.copyMe, subject: this.subject, message: this.message },
        pdf, this.info()!.file_name).subscribe({
        next: r => { this.busy.set(false); this.step.set(''); this.toast.success(r.message); this.sent.emit(); this.closed.emit(); },
        error: e => { this.busy.set(false); this.step.set(''); this.errors.set(this.toast.fromError(e)); this.refreshHistory(); },
      });
    } catch (e) {
      this.busy.set(false); this.step.set('');
      this.toast.error((e as Error).message || 'Could not prepare the e-mail');
    }
  }

  private refreshHistory() {
    this.api.emailInfo(this.docType(), this.docId()).subscribe(v => this.info.update(x => (x ? { ...x, history: v.history } : v)));
  }
}
