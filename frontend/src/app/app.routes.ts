import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './core/guards';
import { ShellComponent } from './layout/shell.component';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    title: 'Sign in · NeutronGen',
    loadComponent: () => import('./features/auth/login.component').then(m => m.LoginComponent),
  },
  {
    path: '',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard · NeutronGen',
        loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent) },
      { path: 'enquiries', title: 'Enquiries · NeutronGen',
        loadComponent: () => import('./features/enquiries/enquiry-list.component').then(m => m.EnquiryListComponent) },
      { path: 'enquiries/new', title: 'New enquiry · NeutronGen',
        loadComponent: () => import('./features/enquiries/enquiry-form.component').then(m => m.EnquiryFormComponent) },
      { path: 'enquiries/:id', title: 'Enquiry · NeutronGen',
        loadComponent: () => import('./features/enquiries/enquiry-detail.component').then(m => m.EnquiryDetailComponent) },
      { path: 'customers', title: 'Customers · NeutronGen',
        loadComponent: () => import('./features/customers/customer-list.component').then(m => m.CustomerListComponent) },
      { path: 'customers/:id', title: 'Customer · NeutronGen',
        loadComponent: () => import('./features/customers/customer-detail.component').then(m => m.CustomerDetailComponent) },
      { path: 'generators', title: 'Generators · NeutronGen',
        loadComponent: () => import('./features/generators/generator-list.component').then(m => m.GeneratorListComponent) },
      { path: 'tasks', title: 'Tasks · NeutronGen',
        loadComponent: () => import('./features/tasks/task-list.component').then(m => m.TaskListComponent) },
      { path: 'reminders', title: 'Reminders · NeutronGen',
        loadComponent: () => import('./features/reminders/reminder-list.component').then(m => m.ReminderListComponent) },
      { path: 'notifications', title: 'Notifications · NeutronGen',
        loadComponent: () => import('./features/notifications/notification-list.component').then(m => m.NotificationListComponent) },
      { path: 'reports', title: 'Reports · NeutronGen',
        loadComponent: () => import('./features/reports/reports.component').then(m => m.ReportsComponent) },
      { path: 'help', title: 'Help · NeutronGen',
        loadComponent: () => import('./features/help/help.component').then(m => m.HelpComponent) },
      { path: 'employees', title: 'Employees · NeutronGen', canActivate: [adminGuard],
        loadComponent: () => import('./features/employees/employee-list.component').then(m => m.EmployeeListComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];
