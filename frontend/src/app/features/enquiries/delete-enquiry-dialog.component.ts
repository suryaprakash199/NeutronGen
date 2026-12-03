import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { Enquiry } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/**
 * Confirmation dialog for permanently deleting an enquiry (Admin/Manager only).
 * The user must type the enquiry ID; the API checks it again.
 */
@Component({
  selector: 'app-delete-enquiry-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <form class="modal" (click)="$event.stopPropagation()" (ngSubmit)="confirm()" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
        <div class="modal-head">
          <h3 id="del-title" class="danger-title"><app-icon name="trash" [size]="18" /> Delete enquiry {{ enquiry().enquiry_code }}?</h3>
          <button type="button" class="btn ghost icon" (click)="cancelled.emit()" aria-label="Close"><app-icon name="close" /></button>
        </div>
        <div class="modal-body">
          <div class="alert danger"><app-icon name="alert" [size]="16" />
            <span>This permanently deletes the enquiry and <b>all its tasks, reminders, notifications and history</b>. It can't be undone.
              The customer <b>{{ enquiry().customer_name }}</b> is kept.</span></div>
          <dl class="dl">
            <dt>Customer</dt><dd>{{ enquiry().customer_name }} · {{ enquiry().phone_number }}</dd>
            <dt>Reason</dt><dd>{{ enquiry().reason_for_call }}</dd>
            <dt>Status</dt><dd>{{ enquiry().status }}</dd>
          </dl>
          @if (enquiry().status !== 'New') {
            <p class="small muted" style="margin:0">Tip: if the enquiry is a duplicate or was logged by mistake, deleting is fine. For finished work, close it instead to keep the history.</p>
          }
          <div class="field">
            <label for="del-code">Type <b>{{ enquiry().enquiry_code }}</b> to confirm</label>
            <input id="del-code" class="input" name="code" [(ngModel)]="code" autocomplete="off" [class.invalid]="error()" (input)="error.set('')" />
            @if (error()) { <span class="error">{{ error() }}</span> }
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button type="submit" class="btn danger-solid" [disabled]="busy() || code.trim() !== enquiry().enquiry_code">
            <app-icon name="trash" [size]="15" /> {{ busy() ? 'Deleting…' : 'Delete permanently' }}
          </button>
        </div>
      </form>
    </div>`,
  styles: `
    .danger-title { display: flex; align-items: center; gap: 8px; color: var(--red); }
    .dl { grid-template-columns: 90px 1fr; }
    .danger-solid { background: var(--red); border-color: var(--red); color: #fff; &:hover { background: #a92b22; } }`,
})
export class DeleteEnquiryDialogComponent {
  readonly enquiry = input.required<Enquiry>();
  readonly deleted = output<void>();
  readonly cancelled = output<void>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected code = '';
  protected busy = signal(false);
  protected error = signal('');

  confirm() {
    const e = this.enquiry();
    if (this.code.trim() !== e.enquiry_code) { this.error.set(`Type ${e.enquiry_code} exactly`); return; }
    this.busy.set(true);
    this.api.deleteEnquiry(e.enquiry_id, this.code.trim()).subscribe({
      next: r => { this.busy.set(false); this.toast.success(r.message); this.deleted.emit(); },
      error: err => { this.busy.set(false); const fe = this.toast.fromError(err, 'Could not delete the enquiry'); this.error.set(fe['confirm_code'] ?? ''); },
    });
  }
}
