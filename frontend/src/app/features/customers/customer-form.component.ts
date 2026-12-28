import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { CUSTOMER_TYPES, CustomerModel, blankCustomer, normaliseKra, validateCustomer } from '../../core/customer-rules';
import { Customer } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/** Modal form used for registering and editing customers (Type A Private / Type B Company). */
@Component({
  selector: 'app-customer-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <form class="modal wide" (click)="$event.stopPropagation()" (ngSubmit)="save()" novalidate>
        <div class="modal-head"><h3>{{ customer() ? 'Edit customer' : 'Register customer' }}</h3>
          <button type="button" class="btn ghost icon" (click)="cancelled.emit()"><app-icon name="close" /></button></div>
        <div class="modal-body">
          @if (duplicate(); as d) {
            <div class="alert warn"><app-icon name="alert" [size]="16" />
              <span><b>{{ d.customer_name }}</b> already uses this phone number. Duplicate records are not allowed —
                <a href="" (click)="$event.preventDefault(); useExisting.emit(d)">open the existing customer</a>.</span></div>
          }

          <div class="type-pick" role="radiogroup" aria-label="Customer type">
            @for (t of types; track t.value) {
              <button type="button" role="radio" [attr.aria-checked]="m.customer_type === t.value" [class.on]="m.customer_type === t.value"
                (click)="m.customer_type = t.value; errors.set({})">
                <app-icon [name]="t.value === 'Company' ? 'generator' : 'user'" [size]="18" />
                <span><b>{{ t.label }}</b><small>{{ t.hint }}</small></span>
              </button>
            }
          </div>

          <div class="form-grid">
            @if (m.customer_type === 'Company') {
              <div class="field">
                <label for="c-company_name">Company name <span class="req">*</span></label>
                <input class="input" id="c-company_name" name="company_name" [attr.name]="'company_name'" [(ngModel)]="m.company_name"
                  (input)="clear('company_name')" [class.invalid]="errors()['company_name']" />
                @if (errors()['company_name']) { <span class="error">{{ errors()['company_name'] }}</span> }
              </div>
              <div class="field">
                <label for="c-customer_name">Contact person</label>
                <input class="input" id="c-customer_name" name="customer_name" [attr.name]="'customer_name'" [(ngModel)]="m.customer_name" placeholder="Optional" />
              </div>
            } @else {
              <div class="field">
                <label for="c-customer_name">Name of client <span class="req">*</span></label>
                <input class="input" id="c-customer_name" name="customer_name" [attr.name]="'customer_name'" [(ngModel)]="m.customer_name"
                  (input)="clear('customer_name')" [class.invalid]="errors()['customer_name']" />
                @if (errors()['customer_name']) { <span class="error">{{ errors()['customer_name'] }}</span> }
              </div>
            }
            <div class="field">
              <label for="c-kra_pin">{{ m.customer_type === 'Company' ? 'KRA PIN' : 'KRA / iTax PIN' }} <span class="req">*</span></label>
              <input class="input mono" id="c-kra_pin" name="kra_pin" [attr.name]="'kra_pin'" [(ngModel)]="m.kra_pin" maxlength="20"
                (input)="clear('kra_pin')" (blur)="m.kra_pin = kra(m.kra_pin)" [class.invalid]="errors()['kra_pin']"
                [placeholder]="m.customer_type === 'Company' ? 'P051234567X' : 'A012345678Z'" />
              @if (errors()['kra_pin']) { <span class="error">{{ errors()['kra_pin'] }}</span> }
            </div>
            <div class="field">
              <label for="c-phone_number">Phone No. <span class="req">*</span></label>
              <input class="input" id="c-phone_number" type="tel" name="phone_number" [attr.name]="'phone_number'" [(ngModel)]="m.phone_number"
                (input)="clear('phone_number')" [class.invalid]="errors()['phone_number']" placeholder="+254 7xx xxx xxx" />
              @if (errors()['phone_number']) { <span class="error">{{ errors()['phone_number'] }}</span> }
            </div>
            <div class="field">
              <label for="c-email">Email</label>
              <input class="input" id="c-email" type="email" name="email" [attr.name]="'email'" [(ngModel)]="m.email" (input)="clear('email')" [class.invalid]="errors()['email']" />
              @if (errors()['email']) { <span class="error">{{ errors()['email'] }}</span> }
            </div>
            <div class="field">
              <label for="c-location">Location</label>
              <input class="input" id="c-location" name="location" [attr.name]="'location'" [(ngModel)]="m.location" placeholder="Town / area" />
            </div>
            <div class="field full">
              <label for="c-address">Address</label>
              <input class="input" id="c-address" name="address" [attr.name]="'address'" [(ngModel)]="m.address" />
            </div>
          </div>

          <h4 class="sec"><app-icon name="download" [size]="16" /> Payment</h4>
          <p class="hint small">Who to contact for payment and where to collect it. A site can have its own payment contact (set it on the site).</p>
          <div class="form-grid">
            <div class="field">
              <label for="c-pcn">Contact person for payment</label>
              <input class="input" id="c-pcn" name="payment_contact_name" [attr.name]="'payment_contact_name'" [(ngModel)]="m.payment_contact_name"
                [placeholder]="m.customer_type === 'Company' ? 'e.g. Accounts office' : 'e.g. ' + (m.customer_name || 'the client')" />
            </div>
            <div class="field">
              <label for="c-pcp">Payment contact phone</label>
              <input class="input" id="c-pcp" type="tel" name="payment_contact_phone" [attr.name]="'payment_contact_phone'" [(ngModel)]="m.payment_contact_phone"
                (input)="clear('payment_contact_phone')" [class.invalid]="errors()['payment_contact_phone']" placeholder="+254 7xx xxx xxx" />
              @if (errors()['payment_contact_phone']) { <span class="error">{{ errors()['payment_contact_phone'] }}</span> }
            </div>
            <div class="field full">
              <label for="c-pl">Location to collect payment</label>
              <input class="input" id="c-pl" name="payment_location" [attr.name]="'payment_location'" [(ngModel)]="m.payment_location"
                placeholder="e.g. Head office, Mombasa Rd, 2nd floor accounts" />
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button class="btn primary" type="submit" [disabled]="busy()">{{ customer() ? 'Save changes' : 'Register customer' }}</button>
        </div>
      </form>
    </div>`,
  styles: `
    .type-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px;
      button { display: flex; align-items: center; gap: 10px; text-align: left; padding: 12px 14px; border-radius: 12px; border: 1.5px solid var(--border-strong);
        background: #fff; cursor: pointer; font: inherit; color: var(--text);
        span { display: flex; flex-direction: column; line-height: 1.25; } small { color: var(--muted); font-size: 12px; } }
      button.on { border-color: var(--primary); background: var(--green-50); color: var(--green-800); app-icon { color: var(--primary); } } }
    .sec { display: flex; align-items: center; gap: 6px; margin: 20px 0 2px; font-size: 14px; color: var(--green-800); padding-top: 14px; border-top: 1px solid var(--border); }
    .hint { margin: 0 0 10px; }
    .mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; letter-spacing: .04em; text-transform: uppercase; }
    @media (max-width: 560px) { .type-pick { grid-template-columns: 1fr; } }
  `,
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
  protected types = CUSTOMER_TYPES;
  protected m: CustomerModel = blankCustomer();
  protected kra = normaliseKra;

  ngOnInit() {
    const c = this.customer();
    if (!c) return;
    const v = (x: string | null | undefined) => x ?? '';
    const type = c.customer_type ?? (c.company_name ? 'Company' : 'Private');
    this.m = {
      customer_type: type,
      // For a company, a contact name equal to the company name was filled in automatically: show it empty
      customer_name: type === 'Company' && c.customer_name === c.company_name ? '' : c.customer_name,
      company_name: v(c.company_name), kra_pin: v(c.kra_pin), phone_number: c.phone_number, email: v(c.email),
      location: v(c.location), address: v(c.address), payment_contact_name: v(c.payment_contact_name),
      payment_contact_phone: v(c.payment_contact_phone), payment_location: v(c.payment_location),
    };
  }

  clear(k: string) {
    if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); }
  }

  save() {
    const err = validateCustomer(this.m);
    this.errors.set(err);
    if (Object.keys(err).length) return;

    this.busy.set(true);
    const c = this.customer();
    const body = { ...this.m } as Record<string, string>;
    const req = c ? this.api.updateCustomer(c.customer_id, body) : this.api.createCustomer(body);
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
