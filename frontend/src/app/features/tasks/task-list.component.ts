import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Employee, Task } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe } from '../../shared/pipes';

@Component({
  selector: 'app-task-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DtPipe, AgoPipe],
  template: `
    <div class="page-head">
      <div><h1>Tasks</h1><p>Every action needed to resolve an enquiry. Overdue tasks stay open until they're done.</p></div>
    </div>

    <div class="tabs">
      @for (t of tabs; track t.key) {
        <button [class.on]="f.due === t.key" (click)="setTab(t.key)">{{ t.label }}
          @if (t.key === 'overdue' && overdueCount() > 0) { <em>{{ overdueCount() }}</em> }</button>
      }
    </div>

    <div class="card">
      <div class="filters">
        <div class="search"><app-icon name="search" [size]="16" />
          <input class="input" placeholder="Task, customer or enquiry ID" [(ngModel)]="f.search" (keyup.enter)="apply()" /></div>
        <select class="input" [(ngModel)]="f.status" (change)="apply()">
          <option value="">Any status</option><option>Pending</option><option>In Progress</option><option>Overdue</option><option>Completed</option><option>Cancelled</option>
        </select>
        <select class="input" [(ngModel)]="f.employee_id" (change)="apply()">
          <option value="">Everyone</option>
          @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }
        </select>
        <label class="check small"><input type="checkbox" [(ngModel)]="f.mine" (change)="apply()" /> Only my tasks</label>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Task</th><th>Enquiry / Customer</th><th>Assigned</th><th>Priority</th><th>Status</th><th>Progress</th><th>Deadline</th></tr></thead>
          <tbody>
            @for (t of rows(); track t.task_id) {
              <tr class="clickable" [class.overdue]="t.is_overdue" (click)="router.navigate(['/enquiries', t.enquiry_id])">
                <td><div class="primary-cell">{{ t.title }}</div>@if (t.description) {<div class="sub ell">{{ t.description }}</div>}</td>
                <td><a [routerLink]="['/enquiries', t.enquiry_id]" (click)="$event.stopPropagation()">{{ t.enquiry_code }}</a><div class="sub">{{ t.customer_name }}</div></td>
                <td class="nowrap">{{ t.assigned_employee ?? '—' }}</td>
                <td><app-badge kind="priority" [value]="t.priority" /></td>
                <td><app-badge [value]="t.is_overdue && t.status !== 'Overdue' ? 'Overdue' : t.status" /></td>
                <td><div class="pcell"><div class="progress"><span [style.width.%]="t.progress"></span></div><span class="small mono">{{ t.progress }}%</span></div></td>
                <td class="nowrap" [class.red]="t.is_overdue"><div>{{ t.deadline | dt }}</div><div class="sub">{{ t.deadline | ago }}</div></td>
              </tr>
            } @empty {
              <tr><td colspan="7"><div class="empty"><app-icon name="tasks" [size]="32" />{{ loading() ? 'Loading…' : 'No tasks here.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>`,
  styles: `
    .tabs { display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted);
        display: inline-flex; gap: 6px; align-items: center; }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); }
      em { font-style: normal; background: var(--red); color: #fff; border-radius: 99px; padding: 0 7px; font-size: 11px; font-weight: 700; } }
    .pcell { display: flex; align-items: center; gap: 8px; }
    .ell { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .red { color: var(--red); font-weight: 600; }`,
})
export class TaskListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);

  protected tabs = [
    { key: 'open', label: 'Open' }, { key: 'today', label: 'Due today' }, { key: 'week', label: 'Next 7 days' },
    { key: 'overdue', label: 'Overdue' }, { key: '', label: 'All' },
  ];
  protected employees = signal<Employee[]>([]);
  protected rows = signal<Task[]>([]);
  protected loading = signal(false);
  protected overdueCount = signal(0);
  protected f = { due: 'open', status: '', employee_id: '', search: '', mine: false };

  ngOnInit() {
    this.api.employees(true).subscribe(e => this.employees.set(e));
    const q = this.route.snapshot.queryParamMap;
    if (q.has('due')) this.f.due = q.get('due') ?? '';
    if (q.get('status')) { this.f.status = q.get('status')!; this.f.due = ''; }
    if (q.get('mine')) this.f.mine = true;
    this.apply();
  }

  setTab(k: string) { this.f.due = k; this.f.status = ''; this.apply(); }

  apply() {
    this.loading.set(true);
    this.api.tasks({ ...this.f, mine: this.f.mine ? 1 : '' }).subscribe({
      next: r => { this.rows.set(r); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
    this.api.tasks({ due: 'overdue' }).subscribe(r => this.overdueCount.set(r.length));
  }
}
