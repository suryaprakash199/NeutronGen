import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { User } from './models';

const TOKEN_KEY = 'ng_token';
const USER_KEY = 'ng_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly user = signal<User | null>(this.read<User>(USER_KEY));
  readonly isLoggedIn = computed(() => !!this.user() && !!this.token);
  /** Super Admin: full access and the only role that can delete. */
  readonly isSuperAdmin = computed(() => this.user()?.role === 'Super Admin');
  /** Super Admin or Admin: user management. */
  readonly isAdmin = computed(() => ['Super Admin', 'Admin'].includes(this.user()?.role ?? ''));
  /** Super Admin, Admin or Manager: team view, approvals, replies. */
  readonly isManager = computed(() => ['Super Admin', 'Admin', 'Manager'].includes(this.user()?.role ?? ''));
  /** Employee: sees only Dashboard, Generators (view), Job Cards, Daily Work, My work, Notifications, Help. */
  readonly isEmployee = computed(() => this.user()?.role === 'Employee');
  /** Only the Super Admin deletes. */
  readonly canDelete = this.isSuperAdmin;

  /** Edit rule: Super Admin edits everything; others only records they created (or work assigned to them). */
  canEdit(...ownerIds: (number | string | null | undefined)[]): boolean {
    if (this.isSuperAdmin()) return true;
    const me = this.user()?.employee_id;
    return !!me && ownerIds.some(id => id !== null && id !== undefined && id !== '' && +id === me);
  }

  /** Re-read the signed-in user (role may have changed since login). */
  refresh() {
    if (!this.token) return;
    this.http.get<User>(`${environment.apiUrl}/auth/me`).subscribe({
      next: u => { localStorage.setItem(USER_KEY, JSON.stringify(u)); this.user.set(u); },
      error: () => {},
    });
  }

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  login(email: string, password: string) {
    return this.http.post<{ token: string; user: User }>(`${environment.apiUrl}/auth/login`, { email, password }).pipe(
      tap(({ token, user }) => {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        this.user.set(user);
      }),
    );
  }

  logout(callApi = true): void {
    if (callApi && this.token) {
      this.http.post(`${environment.apiUrl}/auth/logout`, {}).subscribe({ error: () => {} });
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.user.set(null);
    this.router.navigate(['/login']);
  }

  private read<T>(key: string): T | null {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  }
}
