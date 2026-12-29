import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ApiService } from '../../core/api.service';
import { Generator, JobCard } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

/** Read-only spec sheet for one generator (modal). */
@Component({
  selector: 'app-generator-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, DtPipe],
  template: `
    @let g = generator();
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal wide" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div>
            <h3>{{ g.generator_name }} <span class="badge" [class]="'badge g-' + g.status.toLowerCase().replace(' ', '-')">{{ g.status }}</span></h3>
            <span class="muted small">{{ g.brand }} {{ g.model }}{{ g.kva_rating ? ' · ' + (+g.kva_rating) + ' kVA' : '' }}{{ g.serial_number ? ' · S/N ' + g.serial_number : '' }}</span>
          </div>
          <button class="btn ghost icon" (click)="closed.emit()" aria-label="Close"><app-icon name="close" /></button>
        </div>
        <div class="modal-body">
          @if (+(g.service_overdue ?? 0)) { <div class="alert danger"><app-icon name="alert" [size]="16" />Service overdue since {{ g.next_service_date | dt:'date' }}.</div> }
          @else if (+(g.service_due_soon ?? 0)) { <div class="alert warn"><app-icon name="clock" [size]="16" />Service due on {{ g.next_service_date | dt:'date' }}.</div> }

          <div class="flist">
            <h5>Filters</h5>
            @for (f of g.filters ?? []; track $index) {
              <div class="frow"><span class="fl">{{ f.label }}</span>
                <span class="fp"><b>{{ f.part_no }}</b>@if (f.equivalents.length) { <small>= {{ f.equivalents.join(', ') }}</small> }</span>
                <b class="fq">× {{ f.quantity }}</b></div>
            } @empty { <p class="muted small">No filters recorded.</p> }
          </div>
          <div class="caps">
            <div><app-icon name="zap" [size]="16" /><span>Oil</span><b>{{ lit(g.oil_capacity_litres) }}</b></div>
            <div><app-icon name="refresh" [size]="16" /><span>Coolant</span><b>{{ lit(g.coolant_capacity_litres) }}</b></div>
            <div><app-icon name="inbox" [size]="16" /><span>Fuel tank</span><b>{{ lit(g.fuel_tank_capacity_litres) }}</b></div>
            <div><app-icon name="generator" [size]="16" /><span>Battery</span><b>{{ g.battery_spec || '—' }}</b></div>
          </div>
          <dl class="dl">
            <dt>Customer</dt><dd>@if (auth.isEmployee()) { <b>{{ g.customer_name }}</b> } @else { <a [routerLink]="['/customers', g.customer_id]" (click)="closed.emit()">{{ g.customer_name }}</a> }>
              <span class="muted small"> · {{ g.phone_number }}{{ g.company_name ? ' · ' + g.company_name : '' }}</span></dd>
            <dt>Engine</dt><dd>{{ g.engine_model || '—' }}</dd>
            <dt>Site</dt><dd>{{ g.site_name || g.site_location || '—' }}{{ g.site_town ? ', ' + g.site_town : '' }}</dd>
            <dt>Year of manufacture</dt><dd>{{ g.year_of_manufacture || '—' }}</dd>
            <dt>Installed</dt><dd>{{ g.installation_date | dt:'date' }}</dd>
            <dt>Running hours</dt><dd>{{ g.running_hours ?? '—' }}</dd>
            <dt>Last service</dt><dd>{{ g.last_service_date | dt:'date' }}</dd>
            <dt>Next service</dt><dd>{{ g.next_service_date | dt:'date' }}</dd>
            <dt>Warranty expiry</dt><dd>{{ g.warranty_expiry | dt:'date' }}</dd>
            <dt>Other details</dt><dd class="pre">{{ g.notes || '—' }}</dd>
          </dl>
          <div class="jc-head"><b>Job card history</b><span class="muted small">{{ jobCards().length }} visit(s)</span></div>
          <ul class="jcs">
            @for (j of jobCards(); track j.job_card_id) {
              <li><a [routerLink]="['/job-cards', j.job_card_id]" (click)="closed.emit()">
                <b>{{ j.job_no }}</b><span>{{ j.job_date | dt:'date' }} · {{ j.visit_type }} · {{ j.assigned_employee || '—' }}</span>
                <span class="badge" [class]="'badge jc-' + j.status.toLowerCase().replace(' ', '-')">{{ j.status }}</span></a></li>
            } @empty { <li class="muted small">No job cards yet for this generator.</li> }
          </ul>
        </div>
        <div class="modal-foot">
          @if (auth.canDelete()) { <button class="btn danger" (click)="deleteClicked.emit()"><app-icon name="trash" [size]="15" /> Delete</button> }
          <span class="spacer"></span>
          @if (!auth.isEmployee()) { <a class="btn" routerLink="/enquiries/new" [queryParams]="{ customer: g.customer_id }" (click)="closed.emit()"><app-icon name="phone" [size]="15" /> New enquiry</a> }
          <a class="btn" routerLink="/job-cards/new" [queryParams]="{ generator: g.generator_id }" (click)="closed.emit()"><app-icon name="doc" [size]="15" /> New job card</a>
          @if (auth.canEdit(generator().created_by)) { <button class="btn primary" (click)="editClicked.emit()"><app-icon name="edit" [size]="15" /> Edit</button> }
        </div>
      </div>
    </div>`,
  styles: `
    .flist { margin-bottom: 14px; h5 { margin: 0 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--green-700); } }
    .frow { display: grid; grid-template-columns: 1.1fr 1.6fr auto; gap: 10px; align-items: baseline; padding: 6px 0; border-bottom: 1px dashed var(--border); font-size: 13px;
      .fl { color: var(--muted); } .fp b { font-family: var(--mono, ui-monospace, monospace); } small { display: block; color: var(--muted); font-size: 11.5px; } .fq { white-space: nowrap; } }
    .modal.wide { max-width: 760px; } h3 { display: flex; align-items: center; gap: 10px; }
    .parts, .caps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    @media (max-width: 640px) { .parts, .caps { grid-template-columns: 1fr 1fr; } }
    .parts div { padding: 10px 12px; border-radius: 11px; background: var(--green-50); border: 1px solid #D3EBE8; display: flex; flex-direction: column; gap: 3px;
      span { font-size: 11.5px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; } b { font-family: ui-monospace, 'SF Mono', Consolas, monospace; font-size: 14px; color: var(--green-900); } }
    .caps div { padding: 10px 12px; border-radius: 11px; border: 1px solid var(--border); display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; align-items: center;
      app-icon { color: var(--green-600); grid-row: span 2; } span { font-size: 12px; color: var(--muted); } b { font-size: 15px; } }
    .pre { white-space: pre-wrap; } .spacer { flex: 1; }
    .jc-head { display: flex; justify-content: space-between; align-items: baseline; margin-top: 4px; }
    .jcs { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto;
      a { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; color: var(--text); text-decoration: none;
        &:hover { background: var(--green-50); } span:not(.badge) { flex: 1; color: var(--muted); font-size: 13px; } } }
    .modal-foot { flex-wrap: wrap; }`,
})
export class GeneratorViewComponent implements OnInit {
  readonly generator = input.required<Generator>();
  readonly closed = output<void>();
  readonly editClicked = output<void>();
  readonly deleteClicked = output<void>();
  protected auth = inject(AuthService);
  private api = inject(ApiService);
  protected jobCards = signal<JobCard[]>([]);
  ngOnInit() {
    this.api.jobCards({ generator_id: this.generator().generator_id, page_size: 50 }).subscribe({ next: r => this.jobCards.set(r.data), error: () => {} });
  }
  protected lit(v?: number | string | null) { return v === null || v === undefined || v === '' ? '—' : `${+v} L`; }
}
