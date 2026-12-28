import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { ScheduleEvent } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

type Kind = ScheduleEvent['type'];
interface Day { date: string; num: number; inMonth: boolean; today: boolean; events: ScheduleEvent[]; }

const KINDS: { key: Kind; label: string }[] = [
  { key: 'visit', label: 'Contract visits' }, { key: 'followup', label: 'Follow-ups' }, { key: 'task', label: 'Tasks' },
];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const STORE = 'gt_schedule_kinds';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Month calendar of contract service visits, enquiry follow-ups and task deadlines (managers). */
@Component({
  selector: 'app-schedule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <div class="page-head">
      <div><h1>Schedule</h1><p>Contract services, follow-ups and task deadlines. When a service is done, the next visits move to follow that date.</p></div>
      <div class="actions"><button class="btn" (click)="router.navigate(['/contracts'])"><app-icon name="repeat" [size]="16" /> Contracts</button></div>
    </div>

    <div class="card cal">
      <div class="bar">
        <div class="nav">
          <button class="btn icon" (click)="move(-1)" aria-label="Previous month"><app-icon name="chevronLeft" [size]="16" /></button>
          <h2 aria-live="polite">{{ title() }}</h2>
          <button class="btn icon" (click)="move(1)" aria-label="Next month"><app-icon name="chevronRight" [size]="16" /></button>
          <button class="btn sm" (click)="goToday()">Today</button>
        </div>
        <div class="kinds">
          @for (k of kinds; track k.key) {
            <button class="kind" [class]="'kind k-' + k.key" [class.off]="!shown().has(k.key)" [attr.aria-pressed]="shown().has(k.key)" (click)="toggle(k.key)">
              <i></i>{{ k.label }} <em>{{ countOf(k.key) }}</em></button>
          }
        </div>
      </div>

      <div class="legend">
        <span><i class="e-visit-planned"></i>Planned</span><span><i class="e-visit-scheduled"></i>Job cards made</span>
        <span><i class="e-visit-done"></i>Done</span><span><i class="e-visit-overdue"></i>Overdue</span>
        <span><i class="e-followup-planned"></i>Follow-up</span><span><i class="e-task-planned"></i>Task</span>
        @if (loading()) { <span class="muted">Loading…</span> }
      </div>

      <div class="calgrid" role="grid" [attr.aria-label]="title()">
        @for (w of weekdays; track w) { <div class="wd" role="columnheader">{{ w }}</div> }
        @for (d of days(); track d.date) {
          <div class="day" role="gridcell" [class.out]="!d.inMonth" [class.today]="d.today" [class.has]="d.events.length">
            <button class="num" (click)="openDay(d)" [attr.aria-label]="d.date + ', ' + d.events.length + ' items'">{{ d.num }}</button>
            <div class="evs">
              @for (e of d.events.slice(0, 3); track e.type + e.id) {
                <button class="ev" [class]="'ev e-' + e.type + '-' + e.state" (click)="go(e)" [title]="e.title + ' — ' + e.sub">
                  @if (e.time && e.type !== 'visit') { <b>{{ e.time }}</b> }{{ e.title }}</button>
              }
              @if (d.events.length > 3) { <button class="more" (click)="openDay(d)">+{{ d.events.length - 3 }} more</button> }
            </div>
            <div class="dots">@for (e of d.events.slice(0, 4); track e.type + e.id) { <i [class]="'e-' + e.type + '-' + e.state"></i> }</div>
          </div>
        }
      </div>
    </div>

    @if (dayOpen(); as d) {
      <div class="modal-backdrop" (click)="dayOpen.set(null)">
        <div class="modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="dayTitle(d)">
          <div class="modal-head"><h3>{{ dayTitle(d) }}</h3><button class="btn ghost icon" (click)="dayOpen.set(null)" aria-label="Close"><app-icon name="close" /></button></div>
          <div class="modal-body">
            @for (e of d.events; track e.type + e.id) {
              <button class="row" (click)="go(e)">
                <i [class]="'e-' + e.type + '-' + e.state"></i>
                <span class="grow"><b>{{ e.title }}</b><small>{{ e.time && e.type !== 'visit' ? e.time + ' · ' : '' }}{{ e.sub }}</small></span>
                <span class="st" [class]="'st s-' + e.state">{{ stateLabel(e) }}</span>
              </button>
            } @empty { <p class="muted">Nothing planned on this day.</p> }
          </div>
        </div>
      </div>
    }`,
  styles: `
    .cal { padding: 14px; }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
    .nav { display: flex; align-items: center; gap: 8px; h2 { margin: 0 6px; font-size: 18px; min-width: 150px; text-align: center; } }
    .kinds { display: flex; gap: 6px; flex-wrap: wrap; }
    .kind { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 6px 12px; font: 500 12.5px var(--font); cursor: pointer; color: var(--text);
      i { width: 9px; height: 9px; border-radius: 99px; } em { font-style: normal; font-size: 11px; color: var(--muted); }
      &.off { opacity: .45; } }
    .k-visit i { background: #1F5FA8; } .k-followup i { background: #6A4BC4; } .k-task i { background: #C88A12; }
    .legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin: 4px 0 12px;
      span { display: inline-flex; align-items: center; gap: 5px; } i { width: 12px; height: 10px; border-radius: 3px; display: inline-block; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); } }
    .calgrid { display: grid; gap: 0; grid-template-columns: repeat(7, minmax(0, 1fr)); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: #fff; }
    .wd { padding: 8px; font-size: 12px; font-weight: 600; color: var(--muted); text-align: center; border-bottom: 1px solid var(--border); background: var(--green-50); }
    .day { min-height: 112px; padding: 4px 5px 6px; border-right: 1px solid #EEF2F2; border-bottom: 1px solid #EEF2F2; display: flex; flex-direction: column; gap: 3px; min-width: 0;
      &:nth-child(7n) { border-right: 0; }
      &.out { background: #FAFBFB; .num { color: var(--faint); } }
      &.today .num { background: var(--green-600); color: #fff; } }
    .num { align-self: flex-start; border: 0; background: none; font: 600 12px var(--font); color: var(--muted); border-radius: 99px; padding: 2px 7px; cursor: pointer;
      &:hover { background: var(--green-50); } }
    .evs { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .ev { text-align: left; border: 0; border-radius: 6px; padding: 3px 6px; font: 500 11.5px/1.3 var(--font); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      b { font-weight: 700; margin-right: 4px; } &:hover { filter: brightness(.96); } }
    .more { border: 0; background: none; text-align: left; font: 500 11.5px var(--font); color: var(--green-700); cursor: pointer; padding: 1px 6px; }
    .dots { display: none; gap: 3px; flex-wrap: wrap; padding: 0 4px; i { width: 7px; height: 7px; border-radius: 99px; background: currentColor !important; box-shadow: none !important; } }
    .e-visit-planned { background: #E8EEF0; color: #3F555B; }
    .e-visit-scheduled { background: #E3EEFB; color: #1F5FA8; }
    .e-visit-done { background: #E3F4EA; color: #1D6B3F; }
    .e-visit-overdue { background: #FDE4E4; color: #9B2C2C; }
    .e-followup-planned { background: #EEE9FB; color: #5B3FA8; }
    .e-followup-overdue { background: #EEE9FB; color: #9B2C2C; box-shadow: inset 3px 0 0 #D64545; }
    .e-task-planned { background: #FFF1D6; color: #7A4F00; }
    .e-task-overdue { background: #FFF1D6; color: #9B2C2C; box-shadow: inset 3px 0 0 #D64545; }
    .row { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 10px; border: 1px solid var(--border); border-radius: 10px; background: #fff; cursor: pointer; margin-bottom: 8px; font: inherit;
      &:hover { background: var(--green-50); }
      > i { width: 10px; height: 34px; border-radius: 4px; flex-shrink: 0; }
      .grow { flex: 1; display: flex; flex-direction: column; min-width: 0; small { color: var(--muted); font-size: 12px; } } }
    .st { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 99px; background: var(--gray-bg); color: var(--gray); white-space: nowrap; }
    .st.s-overdue { background: var(--red-bg); color: var(--red); } .st.s-done { background: var(--ok-bg); color: #17663F; } .st.s-scheduled { background: var(--blue-bg); color: var(--blue); }
    @media (max-width: 760px) {
      .day { min-height: 58px; } .evs { display: none; } .dots { display: flex; }
      .nav h2 { min-width: 0; font-size: 16px; } }`,
})
export class ScheduleComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private route = inject(ActivatedRoute);
  protected router = inject(Router);

  protected kinds = KINDS;
  protected weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  protected month = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  protected events = signal<ScheduleEvent[]>([]);
  protected loading = signal(false);
  protected shown = signal<Set<Kind>>(new Set(KINDS.map(k => k.key)));
  protected dayOpen = signal<Day | null>(null);
  private todayIso = iso(new Date());

  protected title = computed(() => `${MONTHS[this.month().getMonth()]} ${this.month().getFullYear()}`);

  /** 6 weeks, Monday first, covering the month */
  private range = computed(() => {
    const m = this.month();
    const start = new Date(m); start.setDate(1 - ((m.getDay() + 6) % 7));
    const end = new Date(start); end.setDate(start.getDate() + 41);
    return { start, end };
  });

  protected days = computed<Day[]>(() => {
    const { start } = this.range();
    const m = this.month().getMonth();
    const on = this.shown();
    const byDate = new Map<string, ScheduleEvent[]>();
    for (const e of this.events()) {
      if (!on.has(e.type)) continue;
      (byDate.get(e.date) ?? byDate.set(e.date, []).get(e.date)!).push(e);
    }
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = iso(d);
      return { date: key, num: d.getDate(), inMonth: d.getMonth() === m, today: key === this.todayIso, events: byDate.get(key) ?? [] };
    });
  });

  ngOnInit() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (Array.isArray(saved)) this.shown.set(new Set(saved.filter((k: string) => KINDS.some(x => x.key === k)) as Kind[]));
    } catch { /* storage unavailable */ }
    const q = this.route.snapshot.queryParamMap.get('month');
    if (q && /^\d{4}-\d{2}$/.test(q)) this.month.set(new Date(Number(q.slice(0, 4)), Number(q.slice(5)) - 1, 1));
    this.load();
  }

  countOf(k: Kind) {
    const m = this.month().getMonth();
    return this.events().filter(e => e.type === k && Number(e.date.slice(5, 7)) - 1 === m).length;
  }

  move(n: number) {
    const m = this.month(); this.month.set(new Date(m.getFullYear(), m.getMonth() + n, 1)); this.syncUrl(); this.load();
  }
  goToday() { const t = new Date(); this.month.set(new Date(t.getFullYear(), t.getMonth(), 1)); this.syncUrl(); this.load(); }

  private syncUrl() {
    const m = this.month();
    this.router.navigate([], { queryParams: { month: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}` }, replaceUrl: true });
  }

  toggle(k: Kind) {
    const s = new Set(this.shown()); if (s.has(k)) s.delete(k); else s.add(k); this.shown.set(s);
    try { localStorage.setItem(STORE, JSON.stringify([...s])); } catch { /* storage unavailable */ }
  }

  load() {
    const { start, end } = this.range();
    this.loading.set(true);
    this.api.schedule(iso(start), iso(end)).subscribe({
      next: r => { this.events.set(r.events); this.loading.set(false); },
      error: e => { this.loading.set(false); this.toast.fromError(e); },
    });
  }

  openDay(d: Day) { this.dayOpen.set(d); }
  dayTitle(d: Day) { return new Date(d.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  stateLabel(e: ScheduleEvent) {
    if (e.state === 'overdue') return 'Overdue';
    if (e.type !== 'visit') return e.type === 'task' ? 'Due' : 'Follow-up';
    return e.state === 'done' ? 'Done' : e.state === 'scheduled' ? 'Job cards made' : 'Planned';
  }
  go(e: ScheduleEvent) { this.dayOpen.set(null); this.router.navigateByUrl(e.link); }
}
