import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="wrap">
      <section class="hero">
        <div class="brand"><span class="logo"><img src="nek-logo.svg" alt="NEK logo" width="54" height="54" /></span>
          <span class="bname"><b>GenTrack</b><small>Neutron Energy Kenya Ltd.</small></span></div>
        <div class="pitch">
          <h1>Every customer call,<br />tracked to completion.</h1>
          <p>Register enquiries, assign them to your team, set follow-ups and never miss an overdue job again.</p>
          <ul>
            <li><app-icon name="phone" [size]="16" /> Log calls &amp; reuse existing customers</li>
            <li><app-icon name="alarm" [size]="16" /> Automatic reminders &amp; overdue alerts</li>
            <li><app-icon name="report" [size]="16" /> Daily, weekly &amp; monthly Excel reports</li>
          </ul>
        </div>
        <small class="legal">© {{ year }} Neutron Energy Kenya Ltd. All rights reserved. · Generator Sales, Services and Spares ·
          <a href="https://www.nek.co.ke" target="_blank" rel="noopener">www.nek.co.ke</a></small>
      </section>

      <section class="panel">
        <form class="card form" (ngSubmit)="submit()" #f="ngForm" novalidate>
          <h2>Sign in</h2>
          <p class="muted">Use your employee account to continue.</p>
          @if (error()) { <div class="alert danger"><app-icon name="alert" [size]="16" />{{ error() }}</div> }
          <div class="field">
            <label for="email">Email</label>
            <input id="email" class="input" type="email" name="email" [(ngModel)]="email" required email autocomplete="username"
              [class.invalid]="submitted() && !email" />
            @if (submitted() && !email) { <span class="error">Email is required</span> }
          </div>
          <div class="field">
            <label for="password">Password</label>
            <input id="password" class="input" type="password" name="password" [(ngModel)]="password" required autocomplete="current-password"
              [class.invalid]="submitted() && !password" />
            @if (submitted() && !password) { <span class="error">Password is required</span> }
          </div>
          <button class="btn primary" type="submit" [disabled]="loading()">{{ loading() ? 'Signing in…' : 'Sign in' }}</button>
        </form>
      </section>
    </div>`,
  styles: `
    .wrap { min-height: 100vh; display: grid; grid-template-columns: 1.1fr 1fr; }
    .hero { padding: 40px 48px; color: #e9f5e4; display: flex; flex-direction: column; justify-content: space-between;
      background: radial-gradient(600px 400px at 90% 10%, rgba(52,194,122,.16), transparent 60%), linear-gradient(160deg, #15505C, #0E3740); }
    .brand { display: flex; align-items: center; gap: 14px; }
    .logo { width: 66px; height: 66px; border-radius: 16px; display: grid; place-items: center; background: #fff; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
    .bname { display: flex; flex-direction: column; line-height: 1.1; b { font-size: 26px; letter-spacing: .04em; color: #fff; } small { font-size: 13px; color: #9DC2C6; } }
    .pitch h1 { font-size: 38px; line-height: 1.15; color: #fff; letter-spacing: -.02em; }
    .pitch p { font-size: 16px; color: #bcd8b6; max-width: 440px; line-height: 1.55; }
    .pitch ul { list-style: none; padding: 0; margin: 26px 0 0; display: grid; gap: 12px; }
    .pitch li { display: flex; align-items: center; gap: 10px; app-icon { color: var(--lime); } }
    small { color: #9DC2C6; }
    .legal a { color: #9EE8C2; text-decoration: underline; text-underline-offset: 2px; }
    .panel { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px; }
    .form { width: 100%; max-width: 400px; padding: 32px; display: flex; flex-direction: column; gap: 16px; }
    .form h2 { font-size: 24px; } .form p { margin: -10px 0 4px; }
    .form .btn { height: 44px; }
    code { background: var(--green-50); padding: 2px 6px; border-radius: 6px; }
    @media (max-width: 860px) { .wrap { grid-template-columns: 1fr; } .hero { padding: 28px 24px; gap: 24px; } .pitch h1 { font-size: 28px; } .pitch ul { display: none; } }`,
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected year = new Date().getFullYear();
  protected email = '';
  protected password = '';
  protected loading = signal(false);
  protected submitted = signal(false);
  protected error = signal('');

  submit() {
    this.submitted.set(true);
    this.error.set('');
    if (!this.email || !this.password) return;
    this.loading.set(true);
    this.auth.login(this.email.trim(), this.password).subscribe({
      next: ({ user }) => {
        this.toast.success(`Welcome back, ${user.full_name.split(' ')[0]}`);
        this.router.navigate(['/dashboard']);
      },
      error: err => {
        this.loading.set(false);
        this.error.set(err.status === 0 ? 'Cannot reach the server. Is the API running?' : err.error?.message ?? 'Sign in failed');
      },
    });
  }
}
