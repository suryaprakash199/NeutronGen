import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Dashboard } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { DonutChartComponent, HBarsComponent, TrendChartComponent } from '../../shared/charts';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe } from '../../shared/pipes';

interface Card { key: keyof Dashboard['summary']; label: string; icon: string; tone: string; link: string; query?: Record<string, string>; }

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BadgeComponent, DonutChartComponent, HBarsComponent, TrendChartComponent, DtPipe, AgoPipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected data = signal<Dashboard | null>(null);
  protected loading = signal(true);
  protected today = new Date();

  protected readonly cards: Card[] = [
    { key: 'total_enquiries', label: 'Total Enquiries', icon: 'inbox', tone: 'green', link: '/enquiries' },
    { key: 'today_new', label: "Today's New", icon: 'phone', tone: 'blue', link: '/enquiries', query: { from: 'today' } },
    { key: 'pending', label: 'Pending Enquiries', icon: 'clock', tone: 'amber', link: '/enquiries', query: { open: '1' } },
    { key: 'in_progress_tasks', label: 'Tasks In Progress', icon: 'tasks', tone: 'teal', link: '/tasks', query: { status: 'In Progress' } },
    { key: 'today_followups', label: "Today's Follow-ups", icon: 'calendar', tone: 'violet', link: '/reminders' },
    { key: 'upcoming_reminders', label: 'Upcoming Reminders', icon: 'alarm', tone: 'blue', link: '/reminders' },
    { key: 'overdue_tasks', label: 'Overdue Tasks', icon: 'alert', tone: 'red', link: '/tasks', query: { due: 'overdue' } },
    { key: 'completed', label: 'Completed Enquiries', icon: 'checkCircle', tone: 'green', link: '/enquiries', query: { status: 'Completed' } },
  ];

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.api.dashboard().subscribe({
      next: d => { this.data.set(d); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e, 'Could not load the dashboard'); },
    });
  }

  protected greeting(): string {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }

  protected lateLabel(h?: number): string {
    const hours = Number(h ?? 0);
    return hours < 24 ? `${Math.max(1, hours)}h` : `${Math.floor(hours / 24)}d`;
  }

  protected cardQuery(c: Card) {
    if (c.query?.['from'] === 'today') {
      const d = new Date();
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { from: iso, to: iso };
    }
    return c.query ?? {};
  }
}
