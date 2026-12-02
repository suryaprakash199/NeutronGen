import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { saveBlob, todayISO } from '../../core/download';
import { CATEGORIES, Employee, Report } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { DonutChartComponent, HBarsComponent } from '../../shared/charts';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DonutChartComponent, HBarsComponent, DtPipe, DecimalPipe, TitleCasePipe],
  template: `
    <div class="page-head">
      <div><h1>Reports</h1><p>Daily, weekly and monthly enquiry reports.</p></div>
      <button class="btn primary" (click)="export()" [disabled]="exporting()"><app-icon name="download" [size]="16" /> Export to Excel</button>
    </div>

    <div class="card controls">
      <div class="seg">
        @for (p of periods; track p) { <button [class.on]="period === p" (click)="period = p; load()">{{ p | titlecase }}</button> }
      </div>
      <input class="input" type="date" [(ngModel)]="date" (change)="load()" />
      <select class="input" [(ngModel)]="category" (change)="load()"><option value="">All categories</option>
        @for (c of categories; track c) { <option>{{ c }}</option> }</select>
      <select class="input" [(ngModel)]="employee" (change)="load()"><option value="">All employees</option>
        @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }</select>
      @if (r(); as r) { <span class="range"><app-icon name="calendar" [size]="15" /> {{ r.label }}</span> }
    </div>

    @if (r(); as r) {
      <div class="grid grid-4 kpis">
        <div class="card kpi"><span>Total enquiries</span><b>{{ r.summary['total_enquiries'] }}</b></div>
        <div class="card kpi"><span>Completed / closed</span><b>{{ r.summary['completed'] }}</b><small>{{ completionRate() }}% completion rate</small></div>
        <div class="card kpi"><span>Still open</span><b>{{ r.summary['open_count'] }}</b><small>{{ r.summary['high_or_urgent'] }} high / urgent</small></div>
        <div class="card kpi"><span>Avg. time to complete</span><b>{{ r.summary['avg_hours_to_complete'] ? r.summary['avg_hours_to_complete'] + ' h' : '—' }}</b><small>{{ r.summary['customers'] }} customers served</small></div>
      </div>
      <div class="grid grid-3 charts">
        <div class="card"><div class="card-head"><h3>By category</h3></div><app-hbars [data]="r.by_category" /></div>
        <div class="card"><div class="card-head"><h3>By status</h3></div><app-donut [data]="r.by_status" [useStatusColors]="true" caption="Enquiries" /></div>
        <div class="card"><div class="card-head"><h3>By priority</h3></div><app-donut [data]="r.by_priority" caption="Enquiries" /></div>
      </div>
      <div class="card emp">
        <div class="card-head"><h3>Employee workload</h3></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Employee</th><th>Assigned</th><th>Completed</th><th>Open</th><th>Completion</th></tr></thead>
          <tbody>
            @for (e of r.by_employee; track e.label) {
              <tr><td class="primary-cell">{{ e.label }}</td><td class="mono">{{ e.assigned }}</td><td class="mono">{{ e.completed }}</td><td class="mono">{{ e.open_count }}</td>
                <td><div class="pc"><div class="progress"><span [style.width.%]="(e.completed / e.assigned) * 100"></span></div>{{ ((e.completed / e.assigned) * 100) | number:'1.0-0' }}%</div></td></tr>
            } @empty { <tr><td colspan="5"><div class="empty">No data.</div></td></tr> }
          </tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Enquiries in this period ({{ r.enquiries.length }})</h3></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Enquiry</th><th>Customer</th><th>Category</th><th>Priority</th><th>Status</th><th>Assigned</th><th>Completed</th></tr></thead>
          <tbody>
            @for (e of r.enquiries; track e.enquiry_id) {
              <tr><td><a [routerLink]="['/enquiries', e.enquiry_id]">{{ e.enquiry_code }}</a><div class="sub">{{ e.call_datetime | dt }}</div></td>
                <td>{{ e.customer_name }}<div class="sub">{{ e.phone_number }}</div></td><td>{{ e.category }}</td>
                <td><app-badge kind="priority" [value]="e.priority" /></td><td><app-badge [value]="e.status" /></td>
                <td>{{ e.assigned_employee ?? '—' }}</td><td class="nowrap">{{ e.actual_completion_date | dt:'date' }}</td></tr>
            } @empty { <tr><td colspan="7"><div class="empty">No enquiries in this period.</div></td></tr> }
          </tbody>
        </table></div>
      </div>
    } @else { <div class="spinner"></div> }`,
  styles: `
    .controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 16px; padding: 12px 14px;
      .input { width: auto; height: 36px; } }
    .seg { display: inline-flex; padding: 3px; background: var(--gray-bg); border-radius: 10px;
      button { border: 0; background: transparent; padding: 6px 14px; border-radius: 8px; font: 500 13px var(--font); cursor: pointer; color: var(--muted); }
      button.on { background: #fff; color: var(--green-800); box-shadow: 0 1px 3px rgba(0,0,0,.1); } }
    .range { margin-left: auto; display: inline-flex; gap: 6px; align-items: center; font-weight: 600; color: var(--green-800); }
    .kpi { display: flex; flex-direction: column; gap: 4px; span { color: var(--muted); font-size: 13px; } b { font-size: 30px; font-weight: 600; } small { color: var(--faint); font-size: 12px; } }
    .charts, .emp { margin: 16px 0; }
    .pc { display: flex; align-items: center; gap: 8px; font-size: 12px; .progress { width: 100px; } }`,
})
export class ReportsComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected periods = ['daily', 'weekly', 'monthly'] as const;
  protected categories = CATEGORIES;
  protected period: 'daily' | 'weekly' | 'monthly' = 'weekly';
  protected date = todayISO();
  protected category = '';
  protected employee = '';
  protected employees = signal<Employee[]>([]);
  protected r = signal<Report | null>(null);
  protected exporting = signal(false);
  protected completionRate = computed(() => {
    const s = this.r()?.summary;
    return s && s['total_enquiries'] ? Math.round((s['completed'] / s['total_enquiries']) * 100) : 0;
  });

  ngOnInit() {
    this.api.employees().subscribe(e => this.employees.set(e));
    this.load();
  }

  private q() { return { period: this.period, date: this.date, category: this.category, employee_id: this.employee }; }

  load() { this.api.report(this.q()).subscribe({ next: r => this.r.set(r), error: e => this.toast.fromError(e) }); }

  export() {
    this.exporting.set(true);
    this.api.download('reports/export', this.q(), `${this.period}-report.xlsx`).subscribe({
      next: res => { saveBlob(res, `${this.period}-report.xlsx`); this.exporting.set(false); this.toast.success('Report exported to Excel'); },
      error: e => { this.exporting.set(false); this.toast.fromError(e, 'Export failed'); },
    });
  }
}
