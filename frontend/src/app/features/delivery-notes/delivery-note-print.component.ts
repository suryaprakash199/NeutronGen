import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { exposePdfForEmbed } from '../../core/pdf';
import { AuthService } from '../../core/auth.service';
import { DeliveryNote, DeliveryNoteItem } from '../../core/models';
import { DtPipe } from '../../shared/pipes';

/** Printable delivery note on the Neutron Energy Kenya letterhead (A4). */
@Component({
  selector: 'app-delivery-note-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DtPipe, NgTemplateOutlet],
  templateUrl: './delivery-note-print.component.html',
  styleUrl: './delivery-note-print.component.scss',
})
export class DeliveryNotePrintComponent implements OnInit {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected dn = signal<DeliveryNote | null>(null);
  protected error = signal('');
  /** Parts plus empty ruled lines so the table looks like the paper form (at least 12 lines). */
  protected rows = computed<(DeliveryNoteItem | null)[]>(() => {
    const items: (DeliveryNoteItem | null)[] = [...(this.dn()?.items ?? [])];
    while (items.length < 12) items.push(null);
    return items;
  });
  protected stampUrl = computed(() => this.api.dnStampUrl(Number(this.id()), this.auth.token));

  ngOnInit() {
    this.api.deliveryNote(Number(this.id())).subscribe({
      next: d => { this.dn.set(d); document.title = `${d.dn_no} · ${this.custName(d)}`; exposePdfForEmbed(); },
      error: e => this.error.set(e?.error?.message ?? 'Could not load the delivery note'),
    });
  }

  custName(d: DeliveryNote) { return d.customer_type === 'Company' ? (d.company_name || d.customer_name) : d.customer_name; }
  print() { window.print(); }
  close() { window.close(); }
}
