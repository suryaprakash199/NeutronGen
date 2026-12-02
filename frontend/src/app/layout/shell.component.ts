import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet, NavigationEnd } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { NotificationCenter } from '../core/notification-center.service';
import { AppNotification } from '../core/models';
import { IconComponent } from '../shared/icon.component';
import { AgoPipe, InitialsPipe } from '../shared/pipes';

interface NavItem { path: string; label: string; icon: string; admin?: boolean; }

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
  private router = inject(Router);

  protected sidebarOpen = signal(false);
  protected collapsed = signal(false);
  protected bellOpen = signal(false);
  protected userOpen = signal(false);
  protected search = '';

  protected readonly nav: NavItem[] = [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { path: '/enquiries', label: 'Enquiries', icon: 'inbox' },
    { path: '/customers', label: 'Customers', icon: 'users' },
    { path: '/tasks', label: 'Tasks', icon: 'tasks' },
    { path: '/reminders', label: 'Reminders', icon: 'alarm' },
    { path: '/notifications', label: 'Notifications', icon: 'bell' },
    { path: '/reports', label: 'Reports', icon: 'report' },
    { path: '/employees', label: 'Employees', icon: 'settings', admin: true },
  ];

  ngOnInit() {
    this.nc.start();
    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      this.sidebarOpen.set(false);
      this.bellOpen.set(false);
      this.userOpen.set(false);
    });
  }

  ngOnDestroy() { this.nc.stop(); }

  protected doSearch() {
    const q = this.search.trim();
    if (q) this.router.navigate(['/enquiries'], { queryParams: { search: q } });
  }

  protected openNotification(n: AppNotification) {
    this.nc.markRead(n);
    this.bellOpen.set(false);
    if (n.enquiry_id) this.router.navigate(['/enquiries', n.enquiry_id]);
  }

  @HostListener('document:keydown.escape')
  protected closeMenus() { this.bellOpen.set(false); this.userOpen.set(false); this.sidebarOpen.set(false); }
}
