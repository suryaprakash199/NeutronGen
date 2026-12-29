import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { exposePdfForEmbed, fitSheetsForPrint } from '../../core/pdf';
import { AuthService } from '../../core/auth.service';
import { JobCard, JobCardTemplate } from '../../core/models';
import { NgTemplateOutlet } from '@angular/common';
import { DtPipe } from '../../shared/pipes';

/**
 * Printable job card on the Neutron Energy Kenya letterhead (A4).
 * Page 1: Field Service Report · Page 2: Technical Service Checklist · Page 3: Photos.
 * Use the browser's Print → "Save as PDF" to share it with the customer.
 */
@Component({
  selector: 'app-job-card-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DtPipe, NgTemplateOutlet],
  templateUrl: './job-card-print.component.html',
  styleUrl: './job-card-print.component.scss',
})
export class JobCardPrintComponent implements OnInit {
  readonly id = input.required<string>();
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected jc = signal<JobCard | null>(null);
  protected tpl = signal<JobCardTemplate | null>(null);
  protected error = signal('');

  protected leftSections = computed(() => (this.tpl()?.checklist ?? []).slice(0, 5));
  protected rightSections = computed(() => (this.tpl()?.checklist ?? []).slice(5));
  protected workPhotos = computed(() => (this.jc()?.photos ?? []).filter(p => p.kind === 'Work'));
  protected stamp = computed(() => (this.jc()?.photos ?? []).find(p => p.kind === 'Stamp') ?? null);

  ngOnInit() {
    forkJoin({ jc: this.api.jobCard(Number(this.id())), tpl: this.api.jobCardTemplate() }).subscribe({
      next: ({ jc, tpl }) => { this.jc.set(jc); this.tpl.set(tpl); document.title = `${jc.job_no} · ${jc.customer_name}`; exposePdfForEmbed(); fitSheetsForPrint(); },
      error: e => this.error.set(e?.error?.message ?? 'Could not load the job card'),
    });
  }

  photoUrl(id: number) { return this.api.jobCardPhotoUrl(id, this.auth.token); }
  r(key: string): string { const v = this.jc()?.readings?.[key]; return v === undefined || v === null ? '' : String(v); }
  c(key: string) { return this.jc()?.checklist?.[key] ?? ''; }
  num(v?: number | string | null) { return v === null || v === undefined || v === '' ? '' : String(+v); }
  lines(text?: string | null, min = 1): string[] {
    const l = (text ?? '').split(/\r?\n/).filter(x => x.trim() !== '');
    while (l.length < min) l.push('');
    return l;
  }
  print() { window.print(); }
  close() { window.close(); }
}
