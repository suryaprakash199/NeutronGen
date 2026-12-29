import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { ServiceStage, ServiceStatusRow } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

/** Open services counted by stage; click a stage to list its enquiries, longest waiting first. */
@Component({
  selector: 'app-service-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BadgeComponent, IconComponent, DtPipe],
  template: `
    <div class="page-head">
      <div><h1>Service Status</h1>
        <p>{{ mine() ? 'Your open work' : 'All open services' }} by stage. Days waiting count from when the enquiry moved into its stage; red after {{ lateDays() }} days.</p></div>
      <div class="actions"><button class="btn" (click)="load()" [disabled]="loading()"><app-icon name="repeat" [size]="16" /> Refresh</button></div>
    </div>

    <div class="stages" role="tablist" aria-label="Service stages">
      @for (s of stages(); track s.key) {
        <button class="stage" role="tab" [class.on]="active() === s.key" [attr.aria-selected]="active() === s.key" [attr.data-stage]="s.key" (click)="pick(s.key)">
          <span class="lbl">{{ s.label }}</span>
          <b class="cnt">{{ s.count }}</b>
          <small [class.late]="s.late > 0">{{ s.late > 0 ? s.late + ' over ' + lateDays() + ' days' : (s.count ? 'All on time' : 'None') }}</small>
        </button>
      }
    </div>

    <div class="card">
      <div class="list-head">
        <h2>{{ activeLabel() }} <span class="muted">({{ list().length }})</span></h2>
        <span class="muted small">Longest waiting first</span>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Enquiry</th><th>Customer</th><th>Category</th><th>Priority</th>
            @if (active() === 'all') { <th>Stage</th> }<th>Engineer</th><th>In this stage since</th><th>Days waiting</th></tr></thead>
          <tbody>
            @for (r of list(); track r.enquiry_id) {
              <tr class="clickable" (click)="open(r)">
                <td><div class="primary-cell">{{ r.enquiry_code }}</div>
                  @if (r.follow_up_date && (r.status === 'Awaiting Approval' || r.status === 'Waiting for Customer')) { <div class="sub">Follow-up {{ r.follow_up_date | dt }}</div> }</td>
                <td><div class="primary-cell">{{ r.customer }}</div><div class="sub">{{ r.phone_number }}</div></td>
                <td><div>{{ r.category }}</div><div class="sub ellipsis">{{ r.reason_for_call }}</div></td>
                <td><app-badge kind="priority" [value]="r.priority" /></td>
                @if (active() === 'all') { <td><app-badge [value]="r.status" /></td> }
                <td class="nowrap">{{ r.engineer ?? '—' }}</td>
                <td class="nowrap">{{ r.stage_since | dt:'date' }}</td>
                <td class="nowrap"><span class="days" [class]="'days ' + ageClass(r.days)">{{ r.days === 0 ? 'Today' : r.days === 1 ? '1 day' : r.days + ' days' }}</span></td>
              </tr>
            } @empty {
              <tr><td [attr.colspan]="active() === 'all' ? 8 : 7"><div class="empty"><app-icon name="inbox" [size]="32" />{{ loading() ? 'Loading…' : 'Nothing in this stage.' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: `
    .stages { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .stage { text-align: left; background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 11px 13px; cursor: pointer; font: inherit; color: var(--text);
      display: flex; flex-direction: column; gap: 2px; transition: border-color .15s, box-shadow .15s;
      &:hover { border-color: var(--teal); }
      &.on { border-color: var(--teal); box-shadow: inset 0 0 0 1px var(--teal); background: var(--green-50); } }
    .lbl { font-size: 12px; color: var(--muted); }
    .cnt { font-size: 26px; font-weight: 600; line-height: 1.15; color: var(--text); }
    small { font-size: 11.5px; color: var(--muted); &.late { color: #9B2C2C; font-weight: 500; } }
    .list-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 8px; h2 { margin: 0; font-size: 16px; } }
    .days { font-weight: 600; &.ok { color: var(--muted); font-weight: 500; } &.warn { color: #8A5A00; } &.late { color: #9B2C2C; } }
  `,
})
export class ServiceStatusComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected stages = signal<ServiceStage[]>([]);
  private rows = signal<ServiceStatusRow[]>([]);
  protected lateDays = signal(3);
  protected mine = signal(false);
  protected loading = signal(false);
  /** Selected stage key, or 'all' */
  protected active = signal('all');

  protected list = computed(() => {
    const a = this.active();
    return a === 'all' ? this.rows() : this.rows().filter(r => r.stage === a);
  });
  protected activeLabel = computed(() => this.stages().find(s => s.key === this.active())?.label ?? 'All open services');

  ngOnInit() {
    const st = this.route.snapshot.queryParamMap.get('stage');
    if (st) this.active.set(st);
    this.load();
  }

  protected load() {
    this.loading.set(true);
    this.api.serviceStatus().subscribe({
      next: r => {
        this.stages.set(r.stages); this.rows.set(r.rows); this.lateDays.set(r.late_days); this.mine.set(r.scope === 'mine');
        if (this.active() !== 'all' && !r.stages.some(s => s.key === this.active())) this.active.set('all');
        this.loading.set(false);
      },
      error: e => { this.loading.set(false); this.toast.error(e?.error?.error ?? 'Could not load service status'); },
    });
  }

  /** Clicking the selected card again shows all stages */
  protected pick(key: string) {
    const next = this.active() === key ? 'all' : key;
    this.active.set(next);
    this.router.navigate([], { queryParams: { stage: next === 'all' ? null : next }, replaceUrl: true });
  }

  protected ageClass(days: number) {
    return days > this.lateDays() ? 'late' : days >= 1 ? 'warn' : 'ok';
  }

  protected open(r: ServiceStatusRow) {
    if (this.auth.isEmployee()) this.router.navigate(['/employees', this.auth.user()?.employee_id], { queryParams: { tab: 'tasks' } });
    else this.router.navigate(['/enquiries', r.enquiry_id]);
  }
}
