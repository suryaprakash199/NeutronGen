import { ChangeDetectionStrategy, Component, computed, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Employee, ROLES, Role } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { InitialsPipe } from '../../shared/pipes';

/** Admin-only: manage employees (who can be assigned enquiries & tasks). */
@Component({
  selector: 'app-employee-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, InitialsPipe],
  template: `
    <div class="page-head">
      <div><h1>Employees</h1><p>Team members. Click a name to see their daily work, job cards and tasks.</p></div>
      @if (auth.isAdmin()) { <button class="btn primary" (click)="openForm()"><app-icon name="plus" [size]="16" /> Add Employee</button> }
    </div>
    <div class="card">
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Department</th><th>Role</th><th>Open tasks</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (e of rows(); track e.employee_id) {
            <tr class="clickable" (click)="router.navigate(['/employees', e.employee_id])">
              <td><div class="who"><span class="av">{{ e.full_name | initials }}</span><b>{{ e.full_name }}</b></div></td>
              <td>{{ e.email }}</td><td class="nowrap">{{ e.phone || '—' }}</td><td>{{ e.department || '—' }}</td>
              <td><span class="badge plain" [class.s-overdue]="e.role === 'Super Admin'" [class.s-assigned]="e.role === 'Admin'" [class.s-new]="e.role === 'Manager'" [class.s-closed]="e.role === 'Employee'">{{ e.role }}</span></td>
              <td class="mono">{{ e.open_tasks }}</td>
              <td><span class="badge" [class.s-completed]="+e.is_active" [class.s-closed]="!+e.is_active">{{ +e.is_active ? 'Active' : 'Inactive' }}</span></td>
              <td>@if (canManage(e.role)) { <button class="btn ghost sm" (click)="$event.stopPropagation(); openForm(e)"><app-icon name="edit" [size]="14" /> Edit</button> }</td>
            </tr>
          }
        </tbody>
      </table></div>
    </div>

    @if (showForm()) {
      <div class="modal-backdrop" (click)="showForm.set(false)">
        <form class="modal" (click)="$event.stopPropagation()" (ngSubmit)="save()">
          <div class="modal-head"><h3>{{ editing() ? 'Edit employee' : 'Add employee' }}</h3>
            <button type="button" class="btn ghost icon" (click)="showForm.set(false)"><app-icon name="close" /></button></div>
          <div class="modal-body">
            <div class="form-grid">
              <div class="field"><label>Full name <span class="req">*</span></label><input class="input" name="n" [(ngModel)]="m.full_name" [class.invalid]="errors()['full_name']" />
                @if (errors()['full_name']) { <span class="error">{{ errors()['full_name'] }}</span> }</div>
              <div class="field"><label>Email <span class="req">*</span></label><input class="input" name="e" type="email" [(ngModel)]="m.email" [class.invalid]="errors()['email']" />
                @if (errors()['email']) { <span class="error">{{ errors()['email'] }}</span> }</div>
              <div class="field"><label>Phone</label><input class="input" name="p" [(ngModel)]="m.phone" /></div>
              <div class="field"><label>Department</label><input class="input" name="d" [(ngModel)]="m.department" /></div>
              <div class="field"><label>Role</label><select class="input" name="r" [(ngModel)]="m.role">
                @for (r of roleOptions(); track r) { <option [value]="r">{{ r }}</option> }</select>
                <span class="hint small">{{ roleHelp[m.role] }}</span></div>
              <div class="field"><label>{{ editing() ? 'New password (optional)' : 'Password' }} @if (!editing()) {<span class="req">*</span>}</label>
                <input class="input" name="pw" type="password" [(ngModel)]="m.password" [class.invalid]="errors()['password']" autocomplete="new-password" />
                @if (errors()['password']) { <span class="error">{{ errors()['password'] }}</span> }</div>
              @if (auth.isSuperAdmin()) {
                <label class="check full"><input type="checkbox" name="a" [(ngModel)]="m.is_active" /> Active (can sign in and be assigned work). Untick to deactivate: users are never deleted, so their history stays.</label>
              }
            </div>
          </div>
          <div class="modal-foot"><button type="button" class="btn" (click)="showForm.set(false)">Cancel</button>
            <button class="btn primary" type="submit" [disabled]="busy()">Save</button></div>
        </form>
      </div>
    }`,
  styles: `.who { display: flex; align-items: center; gap: 10px; }
    .av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 700; background: var(--green-100); color: var(--green-800); }`,
})
export class EmployeeListComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected router = inject(Router);
  protected auth = inject(AuthService);
  protected rows = signal<Employee[]>([]);
  protected showForm = signal(false);
  protected editing = signal<Employee | null>(null);
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected m = this.blank();

  ngOnInit() { this.load(); }
  load() { this.api.employees().subscribe({ next: r => this.rows.set(r), error: e => this.toast.fromError(e) }); }

  private blank() { return { full_name: '', email: '', phone: '', department: '', role: 'Employee' as Role, password: '', is_active: true }; }

  /** Super Admin manages everyone; Admin manages Managers and Employees. */
  protected canManage(role: Role) { return this.auth.isSuperAdmin() || (this.auth.isAdmin() && (role === 'Manager' || role === 'Employee')); }
  protected roleOptions = computed<Role[]>(() => ROLES.filter(r => this.canManage(r)));
  protected roleHelp: Record<string, string> = {
    'Super Admin': 'Full access. The only role that can delete, and can edit everyone\'s data.',
    'Admin': 'Adds and edits Managers and Employees. Edits only their own records.',
    'Manager': 'Sees the whole team, approves job cards, replies to daily work. Edits only their own records.',
    'Employee': 'Sees and edits only their own work and records.',
  };

  openForm(e?: Employee) {
    this.errors.set({});
    this.editing.set(e ?? null);
    this.m = e ? { full_name: e.full_name, email: e.email, phone: e.phone ?? '', department: e.department ?? '', role: e.role, password: '', is_active: !!+e.is_active } : this.blank();
    this.showForm.set(true);
  }

  save() {
    const err: Record<string, string> = {};
    if (!this.m.full_name.trim()) err['full_name'] = 'Name is required';
    if (!/^\S+@\S+\.\S+$/.test(this.m.email)) err['email'] = 'Valid email is required';
    if (!this.editing() && this.m.password.length < 8) err['password'] = 'At least 8 characters';
    this.errors.set(err);
    if (Object.keys(err).length) return;
    this.busy.set(true);
    const body = { ...this.m, is_active: this.m.is_active ? 1 : 0 } as never;
    const req = this.editing() ? this.api.updateEmployee(this.editing()!.employee_id, body) : this.api.createEmployee(body);
    req.subscribe({
      next: () => { this.busy.set(false); this.showForm.set(false); this.toast.success('Employee saved'); this.load(); },
      error: e => { this.busy.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }
}
