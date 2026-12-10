import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { EmployeeProfile, JobCard, Task } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { MyTaskListComponent } from '../../shared/my-task-list.component';
import { DtPipe } from '../../shared/pipes';
import { greeting } from '../../core/greeting';

/** Dashboard for the Employee role: their job cards, tasks and today's daily update. */
@Component({
  selector: 'app-employee-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, MyTaskListComponent, DtPipe],
  template: `
    <div class="page-head">
      <div><h1>{{ hello }}, {{ firstName() }}</h1><p>Your job cards, tasks and today's work update.</p></div>
      <div class="actions">
        <a class="btn" routerLink="/daily-work"><app-icon name="edit" [size]="16" /> Post daily update</a>
        <a class="btn primary" routerLink="/job-cards/new"><app-icon name="plus" [size]="16" /> New job card</a>
      </div>
    </div>

    @if (p(); as e) {
      @if (!e.stats.updates_today) {
        <a class="nudge" routerLink="/daily-work"><app-icon name="alarm" [size]="18" /> You haven't posted today's work update yet. <b>Post it now →</b></a>
      }
      <div class="stats">
        <a routerLink="/job-cards"><span class="ic t"><app-icon name="clipboard" [size]="17" /></span><b>{{ e.stats.job_cards_open }}</b><span>Open job cards</span></a>
        <a routerLink="/job-cards" [queryParams]="{ status: 'Completed' }"><span class="ic a"><app-icon name="clock" [size]="17" /></span><b>{{ e.stats.job_cards_awaiting_approval }}</b><span>Awaiting approval</span></a>
        <a routerLink="/job-cards" [queryParams]="{ status: 'Approved' }"><span class="ic g"><app-icon name="check" [size]="17" /></span><b>{{ e.stats.job_cards_done_this_month }}</b><span>Done this month</span></a>
        <a [routerLink]="myWork()" [class.warn]="e.stats.tasks_overdue > 0"><span class="ic t"><app-icon name="tasks" [size]="17" /></span><b>{{ e.stats.tasks_open }}</b><span>Open tasks{{ e.stats.tasks_overdue ? ' (' + e.stats.tasks_overdue + ' overdue)' : '' }}</span></a>
        <a routerLink="/daily-work"><span class="ic g"><app-icon name="edit" [size]="17" /></span><b>{{ e.stats.days_reported_this_month }}</b><span>Days reported this month</span></a>
      </div>
    }

    <div class="grid">
      <section class="card">
        <div class="card-head"><h3><app-icon name="clipboard" [size]="17" /> My open job cards</h3><a class="see-all" routerLink="/job-cards">See all</a></div>
        <ul class="jobs">
          @for (j of jobs(); track j.job_card_id) {
            <li (click)="router.navigate(['/job-cards', j.job_card_id])">
              <div><b>{{ j.job_no }}</b> · {{ j.visit_type }}<div class="muted small">{{ j.customer_name }} · {{ j.site_name }} · {{ j.generator_name }}</div></div>
              <span class="small muted">{{ j.job_date | dt:'date' }}</span>
              <span class="badge" [class]="'badge jc-' + j.status.toLowerCase().replace(' ', '-')">{{ j.status }}</span>
            </li>
          } @empty { <li class="empty">No open job cards. 👍</li> }
        </ul>
      </section>
      <section class="card">
        <div class="card-head"><h3><app-icon name="tasks" [size]="17" /> My tasks</h3><a class="see-all" [routerLink]="myWork()" [queryParams]="{ tab: 'tasks' }">See all</a></div>
        <app-my-task-list [tasks]="tasks()" (changed)="reload()" emptyText="No open tasks." />
      </section>
    </div>`,
  styles: `
    .nudge { display: flex; align-items: center; gap: 10px; padding: 12px 16px; margin-bottom: 14px; border-radius: 14px; background: var(--amber-bg); color: #7a4f10; text-decoration: none; }
    .stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 16px;
      a { background: #fff; border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; text-decoration: none; color: inherit; &:hover { border-color: var(--green-600); } }
      b { font-size: 24px; color: var(--text); }
      .ic { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; margin-bottom: 6px;
        &.t { background: var(--green-100); color: var(--green-700); } &.a { background: var(--amber-bg); color: var(--amber); } &.g { background: var(--ok-bg); color: var(--ok); } } span { font-size: 12px; color: var(--muted); } .warn b { color: var(--red); }
      @media (max-width: 1000px) { grid-template-columns: repeat(3, 1fr); } @media (max-width: 560px) { grid-template-columns: repeat(2, 1fr); } }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; @media (max-width: 1000px) { grid-template-columns: 1fr; } }
    .jobs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px;
      li:not(.empty) { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; cursor: pointer; &:hover { background: var(--green-50); } > div { flex: 1; min-width: 0; } } }`,
})
export class EmployeeHomeComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected router = inject(Router);
  protected p = signal<EmployeeProfile | null>(null);
  protected jobs = signal<JobCard[]>([]);
  protected tasks = signal<Task[]>([]);
  protected hello = greeting();
  protected firstName = computed(() => (this.auth.user()?.full_name ?? '').split(' ')[0]);
  protected myWork = computed(() => '/employees/' + (this.auth.user()?.employee_id ?? ''));

  ngOnInit() { this.reload(); }

  reload() {
    const me = this.auth.user()?.employee_id;
    if (!me) return;
    this.api.employeeProfile(me).subscribe(p => this.p.set(p));
    this.api.jobCards({ employee_id: me, page_size: 50 }).subscribe(r => this.jobs.set(r.data.filter(j => j.status === 'Open' || j.status === 'In Progress').slice(0, 8)));
    this.api.tasks({ employee_id: me, due: 'open' }).subscribe(t => this.tasks.set(t.slice(0, 8)));
  }
}
