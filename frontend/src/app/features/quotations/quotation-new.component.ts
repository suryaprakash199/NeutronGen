import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { DnEnquiryOption } from '../../core/models';
import { goBack } from '../../core/back';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/** Start a delivery note: pick the enquiry (prefilled from ?enquiry= / ?job_card=), date, who delivers. */
@Component({
  selector: 'app-quotation-new',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="page-head">
      <div><a href="/delivery-notes" class="back" (click)="$event.preventDefault(); back()"><app-icon name="chevronLeft" [size]="14" /> Back</a>
        <h1>New quotation</h1><p>Choose the enquiry this quotation is for. You add the lines and terms on the next page.</p></div>
    </div>
    <div class="card form-card">
      <div class="field full">
        <label>Enquiry <span class="req">*</span></label>
        @if (picked(); as e) {
          <div class="picked">
            <div><b>{{ e.enquiry_code }}</b> · {{ e.category }}<div class="muted small">{{ name(e) }}{{ e.site_name ? ' · ' + e.site_name : '' }}{{ e.generator_name ? ' · ' + e.generator_name : '' }}</div>
              <div class="small">{{ e.reason_for_call }}</div></div>
            <button class="btn ghost sm" (click)="picked.set(null)">Change</button>
          </div>
        } @else {
          <div class="search"><app-icon name="search" [size]="16" />
            <input class="input" placeholder="Search enquiry ID, customer or reason" [(ngModel)]="q" (ngModelChange)="q$.next($event)" /></div>
          <ul class="opts">
            @for (e of options(); track e.enquiry_id) {
              <li><button type="button" (click)="picked.set(e); err.set('')">
                <b>{{ e.enquiry_code }}</b> <span class="cat">{{ e.category }}</span> <span class="st">{{ e.status }}</span>
                <span class="muted small">{{ name(e) }} — {{ e.reason_for_call }}</span></button></li>
            } @empty { <li class="muted small">{{ loading() ? 'Loading…' : auth.isManager() ? 'No enquiries found.' : 'No enquiries assigned to you. Ask your manager.' }}</li> }
          </ul>
        }
        @if (err()) { <span class="error">{{ err() }}</span> }
      </div>
      <div class="form-grid">
        <div class="field full"><label>Subject</label><input class="input" [(ngModel)]="subject" placeholder="e.g. Overhaul of 60KVA Perkins Generator (leave empty to fill automatically)" /></div>
        <div class="field"><label>Currency</label><select class="input" [(ngModel)]="currency"><option value="KES">Kshs (KES)</option><option value="USD">USD</option></select></div>
        <div class="field"><label>VAT</label><select class="input" [(ngModel)]="vat"><option value="Excluded">Show "+VAT" (not calculated)</option><option value="Added">Add 16% VAT and show grand total</option></select></div>
      </div>
      <div class="foot"><button type="button" class="btn" (click)="back()">Cancel</button>
        <button class="btn primary" [disabled]="busy()" (click)="create()"><app-icon name="quote" [size]="16" /> Create quotation</button></div>
    </div>`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .form-card { max-width: 760px; display: flex; flex-direction: column; gap: 14px; }
    .opts { list-style: none; margin: 8px 0 0; padding: 0; max-height: 320px; overflow: auto; border: 1px solid var(--border); border-radius: 12px;
      li { border-bottom: 1px solid var(--border); &:last-child { border: 0; } } li.muted { padding: 12px; }
      button { width: 100%; text-align: left; background: #fff; border: 0; padding: 10px 12px; cursor: pointer; font: inherit; color: var(--text);
        display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; &:hover { background: var(--green-50); }
        .muted { flex-basis: 100%; } } }
    .cat { font-size: 12px; color: var(--green-700); font-weight: 600; } .st { font-size: 11px; color: var(--muted); border: 1px solid var(--border); border-radius: 99px; padding: 0 7px; }
    .picked { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1.5px solid var(--primary); background: var(--green-50); border-radius: 12px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; }`,
})
export class QuotationNewComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected options = signal<DnEnquiryOption[]>([]);
  protected picked = signal<DnEnquiryOption | null>(null);
  protected loading = signal(false);
  protected busy = signal(false);
  protected err = signal('');
  protected q = '';
  protected q$ = new Subject<string>();
  protected subject = '';
  protected currency = 'KES';
  protected vat = 'Excluded';
  private jobCardId: number | null = null;

  back() { goBack(this.router, ['/quotations']); }

  ngOnInit() {
    const qp = this.route.snapshot.queryParamMap;
    const enquiry = Number(qp.get('enquiry')) || null;
    this.jobCardId = Number(qp.get('job_card')) || null;
    this.q$.pipe(debounceTime(300)).subscribe(() => this.search());
    this.search(enquiry);
  }

  name(e: DnEnquiryOption) { return e.customer_type === 'Company' ? (e.company_name || e.customer_name) : e.customer_name; }

  private search(preselect: number | null = null) {
    this.loading.set(true);
    this.api.dnEnquiryOptions(this.q).subscribe({
      next: list => {
        this.loading.set(false); this.options.set(list);
        if (preselect) {
          const hit = list.find(x => x.enquiry_id === preselect);
          if (hit) this.picked.set(hit);
          else this.api.enquiry(preselect).subscribe(e => this.picked.set({
            enquiry_id: e.enquiry_id, enquiry_code: e.enquiry_code, category: e.category, reason_for_call: e.reason_for_call, status: e.status,
            customer_id: e.customer_id, customer_name: e.customer_name, company_name: e.company_name, site_id: e.site_id, site_name: e.site_name,
            generator_id: e.generator_id, generator_name: e.generator_name,
          }));
        }
      },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }

  create() {
    const e = this.picked();
    if (!e) { this.err.set('Choose the enquiry this quotation is for'); return; }
    this.busy.set(true);
    this.api.createQuotation({ enquiry_id: e.enquiry_id, job_card_id: this.jobCardId, subject: this.subject, currency: this.currency, vat_mode: this.vat }).subscribe({
      next: q => { this.toast.success(`${q.quote_no} created. Add the lines`); this.router.navigate(['/quotations', q.quotation_id], { replaceUrl: true }); },
      error: x => { this.busy.set(false); const fe = this.toast.fromError(x); this.err.set(fe['enquiry_id'] ?? fe['job_card_id'] ?? ''); },
    });
  }
}
