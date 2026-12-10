import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { saveBlob } from '../../core/download';
import { DailyUpdate, EmployeeProfile, JobCard, Task } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { DailyFeedComponent } from '../../shared/daily-feed.component';
import { MyTaskListComponent } from '../../shared/my-task-list.component';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe, InitialsPipe } from '../../shared/pipes';

/** One employee's work: daily updates (timeline), job cards and tasks. Managers see anyone; staff see themselves. */
@Component({
  selector: 'app-employee-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DailyFeedComponent, MyTaskListComponent, DtPipe, AgoPipe, InitialsPipe],
  template: `
    @if (p(); as e) {
      <div class="page-head">
        <div class="who">
          @if (auth.isManager()) { <a routerLink="/employees" class="back"><app-icon name="chevronLeft" [size]="14" /> Employees</a> }
          <div class="id">
            <span class="av">{{ e.full_name | initials }}</span>
            <div><h1>{{ e.full_name }}</h1>
              <p>{{ e.role }}{{ e.department ? ' · ' + e.department : '' }} · {{ e.email }}{{ e.phone ? ' · ' + e.phone : '' }}</p>
              <p class="small">Last update: {{ e.last_update_at ? (e.last_update_at | ago) : 'never' }}</p></div>
          </div>
        </div>
        <div class="actions">
          <button class="btn" (click)="export()"><app-icon name="download" [size]="16" /> Export updates</button>
        </div>
      </div>

      <div class="stats">
        <div><b>{{ e.stats.updates_today }}</b><span>Updates today</span></div>
        <div><b>{{ e.stats.days_reported_this_month }}</b><span>Days reported this month</span></div>
        <div><b>{{ e.stats.job_cards_open }}</b><span>Open job cards</span></div>
        <div><b>{{ e.stats.job_cards_awaiting_approval }}</b><span>Awaiting approval</span></div>
        <div><b>{{ e.stats.job_cards_done_this_month }}</b><span>Job cards done this month</span></div>
        <div [class.warn]="e.stats.tasks_overdue > 0"><b>{{ e.stats.tasks_open }}</b><span>Open tasks{{ e.stats.tasks_overdue ? ' (' + e.stats.tasks_overdue + ' overdue)' : '' }}</span></div>
      </div>

      <div class="tabs">
        <button [class.on]="tab() === 'updates'" (click)="tab.set('updates')">Daily updates ({{ total() }})</button>
        <button [class.on]="tab() === 'jobs'" (click)="tab.set('jobs')">Job cards ({{ jobs().length }})</button>
        <button [class.on]="tab() === 'tasks'" (click)="tab.set('tasks')">Tasks ({{ tasks().length }})</button>
      </div>

      <div class="card">
        @switch (tab()) {
          @case ('updates') {
            <div class="filters">
              <input class="input" type="date" [(ngModel)]="from" (change)="loadUpdates()" title="From" />
              <input class="input" type="date" [(ngModel)]="to" (change)="loadUpdates()" title="To" />
              <div class="search"><app-icon name="search" [size]="16" />
                <input class="input" placeholder="Search updates" [(ngModel)]="search" (keyup.enter)="loadUpdates()" /></div>
            </div>
            <app-daily-feed [items]="updates()" [showName]="false" (changed)="replace($event)" (removed)="dropUpdate($event)" emptyText="No daily updates for this period." />
            @if (updates().length < total()) { <div class="more"><button class="btn" (click)="more()">Show older updates</button></div> }
          }
          @case ('jobs') {
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Job card</th><th>Customer / Site</th><th>Generator</th><th>Visit</th><th>Status</th></tr></thead>
              <tbody>
                @for (j of jobs(); track j.job_card_id) {
                  <tr class="clickable" (click)="router.navigate(['/job-cards', j.job_card_id])">
                    <td><div class="primary-cell">{{ j.job_no }}</div><div class="sub">{{ j.job_date | dt:'date' }}</div></td>
                    <td>{{ j.customer_name }}<div class="sub">{{ j.site_name }}</div></td>
                    <td>{{ j.generator_name }}</td><td>{{ j.visit_type }}</td>
                    <td><span class="badge" [class]="'badge jc-' + j.status.toLowerCase().replace(' ', '-')">{{ j.status }}</span></td>
                  </tr>
                } @empty { <tr><td colspan="5"><div class="empty">No job cards.</div></td></tr> }
              </tbody></table></div>
          }
          @case ('tasks') {
            @if (auth.isEmployee()) {
              <app-my-task-list [tasks]="tasks()" (changed)="loadTasks()" emptyText="No open tasks. 👍" />
            } @else {
            <div class="table-wrap"><table class="table">
              <thead><tr><th>Task</th><th>Enquiry</th><th>Status</th><th>Deadline</th></tr></thead>
              <tbody>
                @for (t of tasks(); track t.task_id) {
                  <tr class="clickable" [class.overdue]="t.is_overdue" (click)="router.navigate(['/enquiries', t.enquiry_id])">
                    <td class="primary-cell">{{ t.title }}</td><td>{{ t.enquiry_code }}<div class="sub">{{ t.customer_name }}</div></td>
                    <td><app-badge [value]="t.is_overdue && t.status !== 'Overdue' ? 'Overdue' : t.status" /></td><td class="nowrap">{{ t.deadline | dt }}</td>
                  </tr>
                } @empty { <tr><td colspan="4"><div class="empty">No tasks.</div></td></tr> }
              </tbody></table></div>
            }
          }
        }
      </div>
    } @else { <div class="spinner"></div> }`,
  styles: `
    .back { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-bottom: 6px; color: var(--muted); }
    .id { display: flex; align-items: center; gap: 14px; p { margin: 2px 0 0; } }
    .av { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; font-size: 19px; font-weight: 700; color: #fff;
      background: linear-gradient(135deg, var(--green-600), var(--green-900)); flex-shrink: 0; }
    .stats { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px;
      div { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
      b { font-size: 24px; color: var(--green-800); } span { font-size: 12px; color: var(--muted); }
      .warn b { color: var(--red); }
      @media (max-width: 1100px) { grid-template-columns: repeat(3, 1fr); } @media (max-width: 600px) { grid-template-columns: repeat(2, 1fr); } }
    .tabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap;
      button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 7px 14px; font: 500 13px var(--font); cursor: pointer; color: var(--muted); }
      button.on { background: var(--green-800); color: #fff; border-color: var(--green-800); } }
    .more { text-align: center; margin-top: 12px; }`,
})
export class EmployeeProfileComponent implements OnInit {
  readonly id = input.required<string>();
  /** ?tab=tasks|jobs|updates */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected router = inject(Router);
  protected auth = inject(AuthService);

  protected p = signal<EmployeeProfile | null>(null);
  protected tab = signal<'updates' | 'jobs' | 'tasks'>('updates');
  protected updates = signal<DailyUpdate[]>([]);
  protected total = signal(0);
  protected jobs = signal<JobCard[]>([]);
  protected tasks = signal<Task[]>([]);
  protected from = '';
  protected to = '';
  protected search = '';
  private page = 1;

  ngOnInit() {
    const id = Number(this.id());
    this.api.employeeProfile(id).subscribe({ next: p => this.p.set(p), error: e => this.toast.fromError(e) });
    this.api.jobCards({ employee_id: id, page_size: 100 }).subscribe(r => this.jobs.set(r.data));
    const t = this.tabParam();
    if (t === 'tasks' || t === 'jobs' || t === 'updates') this.tab.set(t);
    this.loadTasks();
    this.loadUpdates();
  }

  loadTasks() { this.api.tasks({ employee_id: Number(this.id()), due: 'open' }).subscribe(t => this.tasks.set(t)); }

  private q() { return { employee_id: this.id(), from: this.from, to: this.to, search: this.search }; }

  loadUpdates() {
    this.page = 1;
    this.api.dailyUpdates({ ...this.q(), page_size: 20 }).subscribe(r => { this.updates.set(r.data); this.total.set(r.total); });
  }

  more() {
    this.page++;
    this.api.dailyUpdates({ ...this.q(), page: this.page, page_size: 20 }).subscribe(r => this.updates.update(l => [...l, ...r.data]));
  }

  dropUpdate(id: number) { this.updates.update(l => l.filter(x => x.update_id !== id)); this.total.update(n => n - 1); }

  replace(u: DailyUpdate) { this.updates.update(l => l.map(x => (x.update_id === u.update_id ? u : x))); }

  export() {
    this.api.download('daily-updates/export', this.q(), 'daily-work.xlsx').subscribe({
      next: res => { saveBlob(res, 'daily-work.xlsx'); this.toast.success('Excel file downloaded'); },
      error: e => this.toast.fromError(e, 'Export failed'),
    });
  }
}
