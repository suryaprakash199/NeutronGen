import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Activity, Dashboard, Employee, Enquiry, PERIOD_LABELS, PeriodKey, Task, UpcomingVisit } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BandChartComponent } from '../../shared/charts';
import { IconComponent } from '../../shared/icon.component';
import { EmployeeHomeComponent } from './employee-home.component';
import { greeting } from '../../core/greeting';
import { AgoPipe, InitialsPipe, parseApiDate, DtPipe } from '../../shared/pipes';

type CardKey = 'total' | 'today' | 'pending' | 'tasks' | 'followups' | 'reminders' | 'overdue' | 'completed';
interface Card {
  key: CardKey; label: string; icon: string; tone: string; link: string;
  query?: Record<string, string | number>;
  /** cards with a period selector */
  period?: 'received' | 'completed';
  tag?: string;
}

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BandChartComponent, AgoPipe, InitialsPipe, DtPipe, EmployeeHomeComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected auth = inject(AuthService);
  protected hello = greeting();
  protected firstName = computed(() => (this.auth.user()?.full_name ?? '').split(' ')[0]);

  protected data = signal<Dashboard | null>(null);
  protected contractVisits = signal<UpcomingVisit[]>([]);
  protected loading = signal(true);
  protected periodLabels = PERIOD_LABELS;
  protected periodKeys = Object.keys(PERIOD_LABELS) as PeriodKey[];
  /** selected period per card */
  protected period: Record<string, PeriodKey> = { total: 'all', completed: 'last_month' };
  protected chartRange = signal<'6m' | '30d'>('6m');
  protected menuFor = signal<number | null>(null);
  protected activityMenu = signal(false);

  protected readonly cards: Card[] = [
    { key: 'total', label: 'Total Enquiries', icon: 'inbox', tone: 'lime', link: '/enquiries', period: 'received' },
    { key: 'today', label: "Today's New", icon: 'phone', tone: 'violet', link: '/enquiries', tag: 'Today' },
    { key: 'pending', label: 'Pending', icon: 'clock', tone: 'blue', link: '/enquiries', query: { open: 1 }, tag: 'Live' },
    { key: 'tasks', label: 'In-Progress Tasks', icon: 'tasks', tone: 'pink', link: '/tasks', query: { status: 'In Progress' }, tag: 'Active' },
    { key: 'followups', label: "Today's Follow-ups", icon: 'calendar', tone: 'lime', link: '/reminders', tag: 'Today' },
    { key: 'reminders', label: 'Upcoming Reminders', icon: 'alarm', tone: 'violet', link: '/reminders', tag: 'Next 7 days' },
    { key: 'overdue', label: 'Overdue Tasks', icon: 'alert', tone: 'red', link: '/tasks', query: { due: 'overdue' } },
    { key: 'completed', label: 'Completed', icon: 'checkCircle', tone: 'green', link: '/enquiries', query: { status: 'Closed' }, period: 'completed' },
  ];

  // Quick task modals
  protected employees = signal<Employee[]>([]);
  protected openEnquiries = signal<Enquiry[]>([]);
  protected completing = signal<Task | null>(null);
  protected adding = signal(false);
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected workPerformed = '';
  protected newTask = { enquiry_id: '' as string | number, title: '', deadline: '', assigned_employee_id: '' as string | number, priority: 'Medium' };

  protected chartData = computed(() => {
    const d = this.data();
    if (!d) return [];
    if (this.chartRange() === '6m') {
      const map = new Map(d.trend_monthly.map(m => [m.month, m]));
      return Array.from({ length: 6 }, (_, i) => {
        const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - (5 - i));
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        const v = map.get(key);
        return { label: dt.toLocaleDateString(undefined, { month: 'short' }), received: Number(v?.received ?? 0), completed: Number(v?.completed ?? 0) };
      });
    }
    // last 30 days grouped into 6 five-day buckets (keeps the chart readable)
    const byDay = new Map(d.trend.map(t => [t.day, t]));
    return Array.from({ length: 6 }, (_, b) => {
      let received = 0, completed = 0; let first = '';
      for (let k = 0; k < 5; k++) {
        const dt = new Date(); dt.setDate(dt.getDate() - (29 - (b * 5 + k)));
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        if (k === 0) first = dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
        const v = byDay.get(key);
        received += Number(v?.received ?? 0); completed += Number(v?.completed ?? 0);
      }
      return { label: first, received, completed };
    });
  });

  ngOnInit() {
    if (this.auth.isEmployee()) return; // employees get their own home page
    this.load();
    this.api.employees(true).subscribe(e => this.employees.set(e));
    if (this.auth.isManager()) this.api.contractVisitsDue(30).subscribe({ next: v => this.contractVisits.set(v), error: () => {} });
  }

  load() {
    this.loading.set(true);
    this.api.dashboard().subscribe({
      next: d => { this.data.set(d); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e, 'Could not load the dashboard'); },
    });
  }

  protected value(c: Card): number {
    const d = this.data()!;
    const s = d.summary;
    switch (c.key) {
      case 'total': return d.periods[this.period['total']].received;
      case 'completed': return d.periods[this.period['completed']].completed;
      case 'today': return s.today_new;
      case 'pending': return s.pending;
      case 'tasks': return s.in_progress_tasks;
      case 'followups': return s.today_followups;
      case 'reminders': return s.upcoming_reminders;
      case 'overdue': return s.overdue_tasks;
    }
  }

  protected cardQuery(c: Card) {
    if (c.key === 'today') {
      const iso = this.iso(new Date());
      return { from: iso, to: iso };
    }
    return c.query ?? {};
  }

  private iso(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------- Recent activity ----------
  protected activityIcon(a: Activity): { icon: string; tone: string } {
    const map: Record<string, { icon: string; tone: string }> = {
      Created: { icon: 'phone', tone: 'green' }, Assigned: { icon: 'user', tone: 'violet' }, Reassigned: { icon: 'user', tone: 'violet' },
      'Task Created': { icon: 'doc', tone: 'blue' }, 'Task Progress': { icon: 'tasks', tone: 'teal' }, 'Task Updated': { icon: 'edit', tone: 'teal' },
      'Task Overdue': { icon: 'alert', tone: 'red' }, 'Task Deleted': { icon: 'trash', tone: 'gray' },
      Completed: { icon: 'checkCircle', tone: 'green' }, Closed: { icon: 'lock', tone: 'gray' }, Reopened: { icon: 'unlock', tone: 'amber' },
      'Status Changed': { icon: 'refresh', tone: 'blue' }, Updated: { icon: 'edit', tone: 'blue' },
    };
    return map[a.action] ?? { icon: 'history', tone: 'gray' };
  }

  protected activityText(a: Activity): string {
    switch (a.action) {
      case 'Created': return `logged a new enquiry from ${a.customer_name}`;
      case 'Assigned': case 'Reassigned': return `${(a.details ?? 'assigned').replace('Assigned to', 'assigned ' + a.enquiry_code + ' to')}`;
      case 'Task Created': return `added a task for ${a.customer_name}`;
      case 'Task Progress': return `updated a task on ${a.enquiry_code}`;
      case 'Task Updated': return `edited a task on ${a.enquiry_code}`;
      case 'Task Overdue': return `flagged an overdue task on ${a.enquiry_code} (${a.customer_name})`;
      case 'Task Deleted': return `removed a task from ${a.enquiry_code}`;
      case 'Completed': return `completed the work for ${a.customer_name}`;
      case 'Closed': return `closed ${a.enquiry_code} for ${a.customer_name}`;
      case 'Reopened': return `reopened ${a.enquiry_code}`;
      case 'Status Changed': return `moved ${a.enquiry_code} to ${a.new_status}`;
      default: return `updated ${a.enquiry_code}`;
    }
  }

  // ---------- Tasks card ----------
  protected flagColor(t: Task): string | null {
    return t.priority === 'Urgent' ? '#d92d20' : t.priority === 'High' ? '#e8710a' : t.priority === 'Medium' ? '#3b6fd8' : null;
  }

  protected startComplete(t: Task, ev: Event) {
    ev.preventDefault(); ev.stopPropagation();
    this.workPerformed = '';
    this.errors.set({});
    this.completing.set(t);
  }

  protected confirmComplete() {
    const t = this.completing()!;
    if (!this.workPerformed.trim()) { this.errors.set({ work: 'Describe the work performed' }); return; }
    this.busy.set(true);
    this.api.taskProgress(t.task_id, { status: 'Completed', work_performed: this.workPerformed }).subscribe({
      next: () => { this.busy.set(false); this.completing.set(null); this.toast.success(`Task "${t.title}" completed`); this.load(); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }

  protected startAdd() {
    this.errors.set({});
    this.newTask = { enquiry_id: '', title: '', deadline: '', assigned_employee_id: '', priority: 'Medium' };
    this.api.enquiries({ open: 1, page_size: 100 }).subscribe(r => this.openEnquiries.set(r.data));
    this.adding.set(true);
  }

  protected onEnquiryPick() {
    const e = this.openEnquiries().find(x => x.enquiry_id === Number(this.newTask.enquiry_id));
    if (e) { this.newTask.assigned_employee_id = e.assigned_employee_id ?? ''; this.newTask.priority = e.priority; }
  }

  protected confirmAdd() {
    const f = this.newTask; const err: Record<string, string> = {};
    if (!f.enquiry_id) err['enquiry_id'] = 'Choose an enquiry';
    if (!f.title.trim()) err['title'] = 'Title is required';
    if (!f.deadline) err['deadline'] = 'Deadline is required';
    this.errors.set(err);
    if (Object.keys(err).length) return;
    this.busy.set(true);
    this.api.createTask({ enquiry_id: Number(f.enquiry_id), title: f.title, deadline: f.deadline, priority: f.priority as Task['priority'],
      assigned_employee_id: f.assigned_employee_id ? Number(f.assigned_employee_id) : null }).subscribe({
      next: () => { this.busy.set(false); this.adding.set(false); this.toast.success('Task added'); this.load(); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }

  // ---------- Follow-ups ----------
  protected followRange(e: Enquiry): string {
    const d = parseApiDate(e.follow_up_date);
    if (!d) return '';
    const end = new Date(d.getTime() + 30 * 60000);
    const t = (x: Date) => x.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return `${t(d)} - ${t(end)}`;
  }

  protected followDay(e: Enquiry): string {
    const d = parseApiDate(e.follow_up_date);
    if (!d) return '';
    const today = new Date(); const tm = new Date(); tm.setDate(today.getDate() + 1);
    if (d.toDateString() === today.toDateString()) return d < today ? 'Today · due' : 'Today';
    if (d.toDateString() === tm.toDateString()) return 'Tomorrow';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  protected toggleMenu(id: number, ev: Event) {
    ev.stopPropagation();
    this.menuFor.set(this.menuFor() === id ? null : id);
  }

  protected go(path: unknown[]) { this.router.navigate(path); }

  @HostListener('document:click')
  protected closeMenus() { this.menuFor.set(null); this.activityMenu.set(false); }

  protected stars(n: number) { return Array.from({ length: 5 }, (_, i) => i < n); }
}
