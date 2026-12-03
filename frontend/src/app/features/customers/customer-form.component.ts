import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { Customer } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/** Modal form used for registering and editing customers. */
@Component({
  selector: 'app-customer-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <form class="modal" (click)="$event.stopPropagation()" (ngSubmit)="save()" novalidate>
        <div class="modal-head"><h3>{{ customer() ? 'Edit customer' : 'Register customer' }}</h3>
          <button type="button" class="btn ghost icon" (click)="cancelled.emit()"><app-icon name="close" /></button></div>
        <div class="modal-body">
          @if (duplicate(); as d) {
            <div class="alert warn"><app-icon name="alert" [size]="16" />
              <span><b>{{ d.customer_name }}</b> already uses this phone number. Duplicate records are not allowed —
                <a href="" (click)="$event.preventDefault(); useExisting.emit(d)">open the existing customer</a>.</span></div>
          }
          <div class="form-grid">
            @for (f of fields; track f.key) {
              <div class="field" [class.full]="f.key === 'address'">
                <label [for]="'c-' + f.key">{{ f.label }} @if (f.required) { <span class="req">*</span> }</label>
                <input class="input" [id]="'c-' + f.key" [name]="f.key" [attr.name]="f.key" [type]="f.type ?? 'text'" [(ngModel)]="model[f.key]" [class.invalid]="errors()[f.key]"
                  (input)="clear(f.key)" [placeholder]="f.placeholder ?? ''" />
                @if (errors()[f.key]) { <span class="error">{{ errors()[f.key] }}</span> }
              </div>
            }
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button class="btn primary" type="submit" [disabled]="busy()">{{ customer() ? 'Save changes' : 'Register customer' }}</button>
        </div>
      </form>
    </div>`,
})
export class CustomerFormComponent implements OnInit {
  readonly customer = input<Customer | null>(null);
  readonly saved = output<Customer>();
  readonly cancelled = output<void>();
  readonly useExisting = output<Customer>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected duplicate = signal<Customer | null>(null);
  protected model: Record<string, string> = {};

  protected fields: { key: string; label: string; required?: boolean; type?: string; placeholder?: string }[] = [
    { key: 'customer_name', label: 'Customer name', required: true },
    { key: 'phone_number', label: 'Phone number', required: true, type: 'tel', placeholder: '+254 7xx xxx xxx' },
    { key: 'company_name', label: 'Company name' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'location', label: 'Location', placeholder: 'Town / area' },
    { key: 'address', label: 'Address' },
  ];

  ngOnInit() {
    const c = this.customer();
    this.fields.forEach(f => (this.model[f.key] = ((c as unknown as Record<string, string>)?.[f.key] ?? '') as string));
  }

  clear(k: string) {
    if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); }
  }

  save() {
    const err: Record<string, string> = {};
    if (!this.model['customer_name']?.trim()) err['customer_name'] = 'Customer name is required';
    if (!this.model['phone_number']?.trim()) err['phone_number'] = 'Phone number is required';
    else if (!/^\+?[0-9\s\-()]{7,20}$/.test(this.model['phone_number'].trim())) err['phone_number'] = 'Enter a valid phone number';
    if (this.model['email'] && !/^\S+@\S+\.\S+$/.test(this.model['email'])) err['email'] = 'Enter a valid email';
    this.errors.set(err);
    if (Object.keys(err).length) return;

    this.busy.set(true);
    const c = this.customer();
    const req = c ? this.api.updateCustomer(c.customer_id, this.model) : this.api.createCustomer(this.model);
    req.subscribe({
      next: saved => { this.toast.success(c ? 'Customer updated' : 'Customer registered'); this.saved.emit(saved); },
      error: e => {
        this.busy.set(false);
        if (e.status === 409 && e.error?.existing) this.duplicate.set(e.error.existing);
        this.errors.set(this.toast.fromError(e));
      },
    });
  }
}
