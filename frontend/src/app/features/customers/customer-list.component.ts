import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Customer } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { CustomerFormComponent } from './customer-form.component';

@Component({
  selector: 'app-customer-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, DtPipe, CustomerFormComponent],
  template: `
    <div class="page-head">
      <div><h1>Customers</h1><p>Registered customers — reuse them for new calls instead of creating duplicates.</p></div>
      <button class="btn primary" (click)="showForm.set(true)"><app-icon name="plus" [size]="16" /> Register Customer</button>
    </div>
    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Search by name, phone, company, email or KRA PIN" [(ngModel)]="search" (ngModelChange)="search$.next($event)" /></div>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Customer</th><th>Type</th><th>KRA PIN</th><th>Phone</th><th>Email</th><th>Location</th><th>Enquiries</th><th>Last enquiry</th><th>Registered</th></tr></thead>
          <tbody>
            @for (c of rows(); track c.customer_id) {
              <tr class="clickable" (click)="router.navigate(['/customers', c.customer_id])">
                <td><div class="primary-cell">{{ c.customer_type === 'Company' ? (c.company_name || c.customer_name) : c.customer_name }}</div>
                  <div class="sub">{{ c.customer_type === 'Company' ? (c.customer_name !== c.company_name ? c.customer_name : 'Company') : 'Private client' }}</div></td>
                <td><span class="badge plain" [class.s-assigned]="c.customer_type === 'Company'" [class.s-closed]="c.customer_type !== 'Company'">{{ c.customer_type === 'Company' ? 'B · Company' : 'A · Private' }}</span></td>
                <td class="nowrap mono">{{ c.kra_pin || '—' }}</td>
                <td class="nowrap mono">{{ c.phone_number }}</td>
                <td>{{ c.email || '—' }}</td>
                <td>{{ c.location || '—' }}</td>
                <td class="mono">{{ c.enquiry_count }}</td>
                <td class="nowrap">{{ c.last_enquiry_at | dt:'date' }}</td>
                <td class="nowrap">{{ c.created_at | dt:'date' }}</td>
              </tr>
            } @empty {
              <tr><td colspan="9"><div class="empty"><app-icon name="users" [size]="32" />{{ loading() ? 'Loading…' : 'No customers found.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="pager">
        <span>{{ total() }} customers</span>
        <div class="actions">
          <button class="btn sm" [disabled]="page() <= 1" (click)="go(page() - 1)"><app-icon name="chevronLeft" [size]="14" /></button>
          <span>Page {{ page() }}</span>
          <button class="btn sm" [disabled]="page() * 20 >= total()" (click)="go(page() + 1)"><app-icon name="chevronRight" [size]="14" /></button>
        </div>
      </div>
    </div>
    @if (showForm()) {
      <app-customer-form (saved)="onSaved($event)" (cancelled)="showForm.set(false)"
        (useExisting)="router.navigate(['/customers', $event.customer_id])" />
    }`,
  styles: `.mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 12.5px; letter-spacing: .03em; }`,
})
export class CustomerListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected router = inject(Router);
  protected rows = signal<Customer[]>([]);
  protected total = signal(0);
  protected page = signal(1);
  protected loading = signal(false);
  protected showForm = signal(false);
  protected search = '';
  protected search$ = new Subject<string>();

  ngOnInit() {
    this.search$.pipe(debounceTime(300)).subscribe(() => this.go(1));
    this.load();
  }

  go(p: number) { this.page.set(p); this.load(); }

  load() {
    this.loading.set(true);
    this.api.customers({ search: this.search, page: this.page(), page_size: 20 }).subscribe({
      next: r => { this.rows.set(r.data); this.total.set(r.total); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }

  onSaved(c: Customer) {
    this.showForm.set(false);
    this.router.navigate(['/customers', c.customer_id]);
  }
}
