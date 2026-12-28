import { ChangeDetectionStrategy, Component, OnInit, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { QuotationSettings } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/** Quotation defaults, numbering start, and the signature + stamp images (Super Admin edits, managers view). */
@Component({
  selector: 'app-quotation-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal wide" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <div class="modal-head"><h3>Quotation settings</h3>
          <button class="btn ghost icon" (click)="closed.emit()" aria-label="Close"><app-icon name="close" /></button></div>
        <div class="modal-body">
          @if (s(); as v) {
            @if (!canEdit) { <div class="alert warn"><app-icon name="lock" [size]="16" /> Only the Super Admin can change these settings.</div> }
            <h4 class="sec">Signature and company stamp</h4>
            <p class="hint small">They print automatically on every quotation marked <b>Sent</b>. Use a photo or scan on white paper, preferably a PNG with a transparent background.</p>
            <div class="imgs">
              @for (k of kinds; track k.key) {
                <div class="img-box">
                  <b>{{ k.label }}</b>
                  @if (k.key === 'signature' ? v.has_signature : v.has_stamp) {
                    <img [src]="imgUrl(k.key)" [alt]="k.label" />
                    @if (canEdit) { <button class="btn ghost sm" (click)="removeImg(k.key)"><app-icon name="trash" [size]="14" /> Remove</button> }
                  } @else { <span class="muted small">Not uploaded</span> }
                  @if (canEdit) {
                    <label class="btn sm"><app-icon name="image" [size]="14" /> {{ (k.key === 'signature' ? v.has_signature : v.has_stamp) ? 'Replace' : 'Upload' }}
                      <input type="file" accept="image/png,image/jpeg,image/webp" hidden (change)="upload(k.key, $event)" /></label>
                  }
                </div>
              }
            </div>

            <h4 class="sec">Signed by</h4>
            <div class="form-grid">
              <div class="field"><label>Name</label><input class="input" [(ngModel)]="v.quote_signatory_name" [disabled]="!canEdit" /></div>
              <div class="field"><label>Title</label><input class="input" [(ngModel)]="v.quote_signatory_title" [disabled]="!canEdit" /></div>
            </div>

            <h4 class="sec">Numbering</h4>
            <div class="form-grid">
              <div class="field"><label>Start numbers from</label><input class="input" type="number" min="1" [(ngModel)]="v.quote_start_seq" [disabled]="!canEdit" />
                <span class="hint small">Use this to continue after your paper quotations (e.g. 291). Next number: <b>{{ v.next_number }}</b></span></div>
            </div>

            <h4 class="sec">Default terms for new quotations <span class="muted small">(one point per line; you can still edit each quotation)</span></h4>
            <div class="form-grid">
              <div class="field full"><label>Payment terms</label><textarea class="input" rows="3" [(ngModel)]="v.quote_payment_terms" [disabled]="!canEdit"></textarea></div>
              <div class="field full"><label>Delivery</label><textarea class="input" rows="2" [(ngModel)]="v.quote_delivery" [disabled]="!canEdit" placeholder="e.g. 12 - 14 weeks on confirmation of order"></textarea></div>
              <div class="field full"><label>Validity</label><textarea class="input" rows="2" [(ngModel)]="v.quote_validity" [disabled]="!canEdit"></textarea></div>
              <div class="field full"><label>Exclusive of our offer</label><textarea class="input" rows="3" [(ngModel)]="v.quote_exclusions" [disabled]="!canEdit" placeholder="Transportation to site&#10;All concern civil work"></textarea></div>
              <div class="field full"><label>Closing sentence</label><input class="input" [(ngModel)]="v.quote_closing" [disabled]="!canEdit" /></div>
            </div>
          } @else { <div class="spinner"></div> }
        </div>
        <div class="modal-foot">
          <button class="btn" (click)="closed.emit()">Close</button>
          @if (canEdit) { <button class="btn primary" [disabled]="busy()" (click)="save()">Save settings</button> }
        </div>
      </div>
    </div>`,
  styles: `
    .sec { margin: 16px 0 6px; font-size: 14px; color: var(--green-800); &:first-of-type { margin-top: 4px; } }
    .hint { margin: 0 0 8px; }
    .imgs { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; @media (max-width: 560px) { grid-template-columns: 1fr; } }
    .img-box { border: 1px dashed var(--border-strong); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start;
      img { max-width: 100%; max-height: 110px; object-fit: contain; background: #fff; border: 1px solid var(--border); border-radius: 8px; padding: 4px; } label { cursor: pointer; } }`,
})
export class QuotationSettingsComponent implements OnInit {
  readonly closed = output<void>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  protected s = signal<QuotationSettings | null>(null);
  protected busy = signal(false);
  protected ver = signal(String(Date.now()));
  protected canEdit = this.auth.isSuperAdmin();
  protected kinds: { key: 'signature' | 'stamp'; label: string }[] = [{ key: 'signature', label: 'Signature' }, { key: 'stamp', label: 'Company stamp' }];

  ngOnInit() { this.api.quotationSettings().subscribe({ next: s => this.s.set(s), error: e => this.toast.fromError(e) }); }

  imgUrl(k: 'signature' | 'stamp') { return this.api.quotationImageUrl(k, this.auth.token, this.ver()); }

  upload(k: 'signature' | 'stamp', ev: Event) {
    const inp = ev.target as HTMLInputElement;
    const f = inp.files?.[0]; inp.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { this.toast.error('Choose an image under 5 MB'); return; }
    this.api.uploadQuotationImage(k, f).subscribe({
      next: s => { this.s.set(s); this.ver.set(String(Date.now())); this.toast.success(k === 'signature' ? 'Signature uploaded' : 'Stamp uploaded'); },
      error: e => this.toast.fromError(e),
    });
  }

  removeImg(k: 'signature' | 'stamp') {
    this.api.deleteQuotationImage(k).subscribe({ next: s => this.s.set(s), error: e => this.toast.fromError(e) });
  }

  save() {
    const v = this.s(); if (!v) return;
    this.busy.set(true);
    const { has_signature, has_stamp, next_number, ...body } = v;
    void has_signature; void has_stamp; void next_number;
    this.api.saveQuotationSettings({ ...body, quote_start_seq: Number(body.quote_start_seq) || 1 }).subscribe({
      next: s => { this.busy.set(false); this.s.set(s); this.toast.success('Quotation settings saved'); },
      error: e => { this.busy.set(false); this.toast.fromError(e); },
    });
  }
}
