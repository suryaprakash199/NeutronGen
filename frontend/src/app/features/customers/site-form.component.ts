import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { Site } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/** Add / edit a customer site (modal). */
@Component({
  selector: 'app-site-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <form class="modal" (click)="$event.stopPropagation()" (ngSubmit)="save()" novalidate role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3><app-icon name="mapPin" [size]="18" /> {{ site() ? 'Edit site' : 'Add site' }} <span class="muted small">· {{ customerName() }}</span></h3>
          <button type="button" class="btn ghost icon" (click)="cancelled.emit()" aria-label="Close"><app-icon name="close" /></button>
        </div>
        <div class="modal-body">
          <div class="form-grid">
            <div class="field full">
              <label for="s-name">Site name <span class="req">*</span></label>
              <input id="s-name" name="site_name" [attr.name]="'site_name'" class="input" [(ngModel)]="m.site_name" placeholder="e.g. Main hospital, Ruiru branch"
                [class.invalid]="errors()['site_name']" (input)="clear('site_name')" />
              @if (errors()['site_name']) { <span class="error">{{ errors()['site_name'] }}</span> }
            </div>
            <div class="field"><label for="s-addr">Address</label>
              <input id="s-addr" name="address" [attr.name]="'address'" class="input" [(ngModel)]="m.address" placeholder="Road / building" /></div>
            <div class="field"><label for="s-town">Town</label>
              <input id="s-town" name="town" [attr.name]="'town'" class="input" [(ngModel)]="m.town" /></div>
            <div class="field full">
              <label for="s-map">Google Maps link</label>
              <input id="s-map" name="maps_url" [attr.name]="'maps_url'" class="input" [(ngModel)]="m.maps_url" placeholder="https://maps.app.goo.gl/…"
                [class.invalid]="errors()['maps_url']" (input)="clear('maps_url')" />
              <span class="hint">In Google Maps: find the site → Share → Copy link, then paste it here.</span>
              @if (errors()['maps_url']) { <span class="error">{{ errors()['maps_url'] }}</span> }
            </div>
            <div class="field"><label for="s-cp">Site contact person</label>
              <input id="s-cp" name="contact_person" [attr.name]="'contact_person'" class="input" [(ngModel)]="m.contact_person" /></div>
            <div class="field"><label for="s-ph">Contact phone</label>
              <input id="s-ph" name="contact_phone" [attr.name]="'contact_phone'" class="input" type="tel" [(ngModel)]="m.contact_phone"
                [class.invalid]="errors()['contact_phone']" (input)="clear('contact_phone')" />
              @if (errors()['contact_phone']) { <span class="error">{{ errors()['contact_phone'] }}</span> }</div>
            <div class="field full"><label for="s-notes">Notes</label>
              <textarea id="s-notes" name="notes" class="input" rows="2" [(ngModel)]="m.notes" placeholder="Access hours, gate pass, security contact…"></textarea></div>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" (click)="cancelled.emit()">Cancel</button>
          <button type="submit" class="btn primary" [disabled]="busy()"><app-icon name="check" [size]="15" /> {{ site() ? 'Save site' : 'Add site' }}</button>
        </div>
      </form>
    </div>`,
})
export class SiteFormComponent implements OnInit {
  readonly customerId = input.required<number>();
  readonly customerName = input('');
  readonly site = input<Site | null>(null);
  readonly saved = output<Site>();
  readonly cancelled = output<void>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected m: Partial<Site> = {};

  ngOnInit() { this.m = { ...(this.site() ?? {}) }; }

  clear(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  save() {
    const err: Record<string, string> = {};
    if (!this.m.site_name?.trim()) err['site_name'] = 'Site name is required';
    if (this.m.maps_url && !/^https?:\/\//i.test(this.m.maps_url)) err['maps_url'] = 'Paste a full link starting with https://';
    if (this.m.contact_phone && !/^\+?[0-9\s\-()]{7,20}$/.test(this.m.contact_phone)) err['contact_phone'] = 'Enter a valid phone number';
    this.errors.set(err);
    if (Object.keys(err).length) return;
    this.busy.set(true);
    const s = this.site();
    const body = { ...this.m, customer_id: this.customerId() };
    (s ? this.api.updateSite(s.site_id, body) : this.api.createSite(body)).subscribe({
      next: saved => { this.busy.set(false); this.toast.success(s ? 'Site updated' : 'Site added'); this.saved.emit(saved); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }
}
