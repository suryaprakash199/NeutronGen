import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';

/**
 * Public welcome page at https://crm.nek.co.ke/ (the only page search engines index).
 * Signed-in users never see it: the route sends them straight to the dashboard.
 */
@Component({
  selector: 'app-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="wrap">
      <header class="top">
        <a class="brand" routerLink="/" aria-label="GenTrack home">
          <span class="tile"><img src="nek-logo.svg" alt="Neutron Energy Kenya logo" width="34" height="34" /></span>
          <span class="bn"><b>GenTrack</b><small>Neutron Energy Kenya</small></span>
        </a>
        <nav class="top-links">
          <a href="https://www.nek.co.ke" target="_blank" rel="noopener">www.nek.co.ke</a>
          <a class="btn-o" routerLink="/login">Sign in</a>
        </nav>
      </header>

      <main>
        <section class="hero">
          <p class="eyebrow">Generator Management System</p>
          <h1>Professional Generator Management</h1>
          <p class="lead">GenTrack is the generator service &amp; management platform of Neutron Energy Kenya: generator tracking &amp; operations,
            service job cards, maintenance schedules and complete energy management, in one place.</p>
          <div class="cta">
            <a class="btn-p" routerLink="/login"><app-icon name="user" [size]="17" /> Sign in to GenTrack</a>
            <a class="btn-g" href="https://www.nek.co.ke" target="_blank" rel="noopener">Visit Neutron Energy Kenya <app-icon name="chevronRight" [size]="16" /></a>
          </div>
        </section>

        <section class="features" aria-labelledby="f-title">
          <h2 id="f-title">Complete Energy Management for every generator</h2>
          <div class="grid">
            @for (f of features; track f.t) {
              <article class="f">
                <span class="ic"><app-icon [name]="f.i" [size]="20" /></span>
                <h3>{{ f.t }}</h3>
                <p>{{ f.d }}</p>
              </article>
            }
          </div>
        </section>

        <section class="band">
          <h2>Generator Service &amp; Management, from call to completion</h2>
          <ol class="steps">
            <li><b>Log the call</b><span>Customer, site and generator in seconds.</span></li>
            <li><b>Assign the technician</b><span>Tasks, deadlines and reminders.</span></li>
            <li><b>Fill the job card on site</b><span>Readings, checklist, photos and signatures.</span></li>
            <li><b>Approve and report</b><span>Manager approval, PDF report, next service date.</span></li>
          </ol>
        </section>
      </main>

      <footer class="foot">
        <span>© {{ year }} Neutron Energy Kenya Ltd. All rights reserved. · Generator Sales, Services and Spares</span>
        <a href="https://www.nek.co.ke" target="_blank" rel="noopener">www.nek.co.ke</a>
      </footer>
    </div>`,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--bg); color: var(--text); }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
    .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 0; }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; &:hover { text-decoration: none; } }
    .tile { width: 44px; height: 44px; border-radius: 12px; background: #fff; display: grid; place-items: center; box-shadow: 0 0 0 1px var(--border); }
    .bn { display: flex; flex-direction: column; line-height: 1.15; b { font-size: 19px; color: var(--sidebar); } small { font-size: 12px; color: var(--muted); } }
    .top-links { display: flex; align-items: center; gap: 16px; font-size: 14px; a { color: var(--text); font-weight: 500; } }
    .btn-o { padding: 8px 16px; border: 1px solid var(--border-strong); border-radius: 11px; background: #fff; }
    .hero { background: var(--sidebar); color: #fff; border-radius: 24px; padding: 56px 48px; margin-top: 6px; position: relative; overflow: hidden;
      border-bottom: 4px solid var(--energy);
      h1 { font-size: clamp(30px, 4.4vw, 48px); line-height: 1.1; letter-spacing: -.02em; margin: 6px 0 14px; max-width: 720px; }
      .lead { font-size: 17px; line-height: 1.6; color: #C9DDE0; max-width: 680px; margin: 0; } }
    .eyebrow { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #9EE8C2; }
    .cta { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 28px; a { text-decoration: none; } }
    .btn-p, .btn-g { display: inline-flex; align-items: center; gap: 8px; height: 46px; padding: 0 20px; border-radius: 12px; font-weight: 600; font-size: 15px; }
    .btn-p { background: #fff; color: var(--sidebar); }
    .btn-g { color: #fff; border: 1px solid rgba(255,255,255,.45); }
    .features { padding: 48px 0 8px; h2 { font-size: 26px; margin: 0 0 20px; letter-spacing: -.01em; } }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .f { background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 20px;
      h3 { font-size: 16px; margin: 12px 0 6px; } p { margin: 0; color: var(--muted); line-height: 1.55; font-size: 14px; } }
    .ic { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--green-100); color: var(--green-700); }
    .band { margin: 40px 0; background: #fff; border: 1px solid var(--border); border-radius: 20px; padding: 28px;
      h2 { font-size: 22px; margin: 0 0 18px; } }
    .steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; counter-reset: s;
      li { counter-increment: s; display: flex; flex-direction: column; gap: 4px; padding-top: 34px; position: relative; font-size: 14px;
        &::before { content: counter(s); position: absolute; top: 0; left: 0; width: 26px; height: 26px; border-radius: 50%; background: var(--green-700); color: #fff;
          display: grid; place-items: center; font-size: 13px; font-weight: 700; }
        span { color: var(--muted); line-height: 1.5; } } }
    .foot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 22px 0 32px; border-top: 1px solid var(--border); font-size: 13px; color: var(--muted); }
    @media (max-width: 860px) {
      .grid { grid-template-columns: 1fr 1fr; } .steps { grid-template-columns: 1fr 1fr; }
      .hero { padding: 36px 24px; } .top-links a:not(.btn-o) { display: none; }
    }
    @media (max-width: 560px) { .wrap { padding: 0 14px; } .grid, .steps { grid-template-columns: 1fr; } }
  `,
})
export class WelcomeComponent {
  protected year = new Date().getFullYear();
  protected features = [
    { i: 'generator', t: 'Generator Service & Management', d: 'Every customer site and generator with model, kVA, engine, serial number, filters and running hours.' },
    { i: 'chart', t: 'Generator Tracking & Operations', d: 'Live status of every generator, service history, next service date and overdue alerts.' },
    { i: 'clipboard', t: 'Digital job cards', d: 'Field service reports and technical checklists filled on site, with photos and customer signatures.' },
    { i: 'alarm', t: 'Maintenance schedules', d: 'Automatic reminders for follow-ups and upcoming services, so no generator is missed.' },
    { i: 'users', t: 'Team and daily work', d: 'Technician tasks, daily work updates and manager approvals in one place.' },
    { i: 'download', t: 'Complete Energy Management', d: 'Daily, weekly and monthly reports, exports to Excel and printable PDF job cards.' },
  ];
}
