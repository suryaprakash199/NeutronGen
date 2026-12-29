import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import { Title } from '@angular/platform-browser';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { NotificationCenter } from '../core/notification-center.service';
import { AppNotification } from '../core/models';
import { IconComponent } from '../shared/icon.component';
import { AgoPipe, InitialsPipe } from '../shared/pipes';

interface NavItem { path: string; label: string; icon: string; manager?: boolean; staff?: boolean; notEmployee?: boolean; superAdmin?: boolean; }

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, FormsModule, IconComponent, AgoPipe, InitialsPipe],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit, OnDestroy {
  protected auth = inject(AuthService);
  protected nc = inject(NotificationCenter);
  protected router = inject(Router);
  private api = inject(ApiService);
  private title = inject(Title);

  protected sidebarOpen = signal(false);
  protected collapsed = signal(false);
  protected bellOpen = signal(false);
  protected userOpen = signal(false);
  protected search = '';
  protected pageTitle = signal('Dashboard');
  protected myOpen = signal(0);
  /** Super Admin: database updates waiting to run */
  protected dbPending = signal(0);

  protected readonly nav: NavItem[] = [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { path: '/enquiries', label: 'Enquiries', icon: 'inbox', notEmployee: true },
    { path: '/customers', label: 'Customers', icon: 'users', notEmployee: true },
    { path: '/service-status', label: 'Service Status', icon: 'chart' },
    { path: '/generators', label: 'Generators', icon: 'generator' },
    { path: '/job-cards', label: 'Job Cards', icon: 'clipboard' },
    { path: '/quotations', label: 'Quotations', icon: 'quote', manager: true },
    { path: '/schedule', label: 'Schedule', icon: 'calendar', manager: true },
    { path: '/contracts', label: 'Contracts', icon: 'repeat', manager: true },
    { path: '/delivery-notes', label: 'Delivery Notes', icon: 'truck' },
    { path: '/daily-work', label: 'Daily Work', icon: 'edit' },
    { path: '/tasks', label: 'Tasks', icon: 'tasks', notEmployee: true },
    { path: '/reminders', label: 'Reminders', icon: 'alarm', notEmployee: true },
    { path: '/notifications', label: 'Notifications', icon: 'bell' },
    { path: '/reports', label: 'Reports', icon: 'report', notEmployee: true },
    { path: '/employees', label: 'Employees', icon: 'settings', manager: true },
    { path: '/me', label: 'My work', icon: 'user', staff: true },
    { path: '/system', label: 'System update', icon: 'repeat', superAdmin: true },
    { path: '/help', label: 'Help & Workflow', icon: 'help' },
  ];

  protected navPath(item: NavItem) { return item.path === '/me' ? '/employees/' + (this.auth.user()?.employee_id ?? '') : item.path; }
  protected showNav(item: NavItem) {
    if (item.notEmployee && this.auth.isEmployee()) return false;
    if (item.superAdmin) return this.auth.isSuperAdmin();
    return item.manager ? this.auth.isManager() : item.staff ? !this.auth.isManager() : true;
  }

  ngOnInit() {
    this.auth.refresh();
    this.nc.start();
    this.refreshMeta();
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      this.refreshMeta();
      this.sidebarOpen.set(false);
      this.bellOpen.set(false);
      this.userOpen.set(false);
    });
  }

  ngOnDestroy() { this.nc.stop(); }

  private refreshMeta() {
    // Title strategy runs just after NavigationEnd, so read it on the next tick
    setTimeout(() => this.pageTitle.set(this.title.getTitle().split(' · ').slice(1).join(' · ') || 'Dashboard'));
    this.api.tasks({ mine: 1, due: 'open' }).subscribe({ next: t => this.myOpen.set(t.length), error: () => {} });
    if (this.auth.isSuperAdmin()) this.api.systemStatus().subscribe({ next: st => this.dbPending.set(st.pending.length), error: () => {} });
  }

  protected doSearch() {
    const q = this.search.trim();
    if (q) this.router.navigate(['/enquiries'], { queryParams: { search: q } });
  }

  protected openNotification(n: AppNotification) {
    this.nc.markRead(n);
    this.bellOpen.set(false);
    if (n.link) this.router.navigateByUrl(n.link);
    else if (n.enquiry_id && this.auth.isEmployee()) this.router.navigate(['/employees', this.auth.user()?.employee_id], { queryParams: { tab: 'tasks' } });
    else if (n.enquiry_id) this.router.navigate(['/enquiries', n.enquiry_id]);
  }

  @HostListener('document:keydown.escape')
  protected closeMenus() { this.bellOpen.set(false); this.userOpen.set(false); this.sidebarOpen.set(false); }
}
