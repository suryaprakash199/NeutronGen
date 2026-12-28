import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { exposePdfForEmbed } from '../../core/pdf';
import { AuthService } from '../../core/auth.service';
import { Quotation } from '../../core/models';
import { money, qtyLabel } from '../../core/money';

/** Printable quotation in the NEK format (letterhead, priced table, notes, terms, signature and stamp). */
@Component({
  selector: 'app-quotation-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  templateUrl: './quotation-print.component.html',
  styleUrl: './quotation-print.component.scss',
})
export class QuotationPrintComponent implements OnInit {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected q = signal<Quotation | null>(null);
  protected error = signal('');
  protected money = money;
  protected qty = qtyLabel;

  ngOnInit() {
    this.api.quotation(Number(this.id())).subscribe({
      next: d => { this.q.set(d); document.title = `${d.quote_no.replace(/\//g, '-')} ${d.subject}`; exposePdfForEmbed(); },
      error: e => this.error.set(e?.error?.message ?? 'Could not load the quotation'),
    });
  }

  lines(t?: string | null) { return (t ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean); }
  sections(d: Quotation) {
    return [
      { title: 'Delivery', lines: this.lines(d.delivery) }, { title: 'Payment Terms', lines: this.lines(d.payment_terms) },
      { title: 'Validity', lines: this.lines(d.validity) }, { title: 'Exclusive of our offer', lines: this.lines(d.exclusions) },
    ].filter(s => s.lines.length);
  }
  cur(d: Quotation) { return d.currency === 'USD' ? 'USD' : 'Kshs.'; }
  /** Signature and stamp print only on quotations that were sent (not drafts or superseded versions). */
  showSeal(d: Quotation) { return d.status === 'Sent' || d.status === 'Accepted' || d.status === 'Rejected'; }
  img(k: 'signature' | 'stamp') { return this.api.quotationImageUrl(k, this.auth.token); }
  longDate(iso: string) {
    const dt = new Date(iso + 'T00:00:00'); const d = dt.getDate();
    const suf = d % 10 === 1 && d !== 11 ? 'st' : d % 10 === 2 && d !== 12 ? 'nd' : d % 10 === 3 && d !== 13 ? 'rd' : 'th';
    return `${d}${suf} ${dt.toLocaleString('en-GB', { month: 'long' })} ${dt.getFullYear()}`;
  }
  print() { window.print(); }
  close() { window.close(); }
}
