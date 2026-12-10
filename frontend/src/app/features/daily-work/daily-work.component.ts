import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { saveBlob, todayISO } from '../../core/download';
import { compressImage } from '../../core/image';
import { DailyUpdate, Employee } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { DailyFeedComponent } from '../../shared/daily-feed.component';
import { IconComponent } from '../../shared/icon.component';
import { InitialsPipe } from '../../shared/pipes';

@Component({
  selector: 'app-daily-work',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DailyFeedComponent, InitialsPipe],
  template: `
    <div class="page-head">
      <div><h1>Daily Work</h1><p>{{ auth.isManager() ? "Your team's daily work updates. Reply to give instructions." : 'Post what you did today. Your manager can see and reply.' }}</p></div>
      @if (auth.isManager()) {
        <button class="btn" (click)="export()"><app-icon name="download" [size]="16" /> Export to Excel</button>
      }
    </div>

    <div class="layout" [class.solo]="!auth.isManager()">
      <div class="col">
        <!-- Post form -->
        <form class="card post" (ngSubmit)="post()" novalidate>
          <div class="card-head"><h2><app-icon name="edit" [size]="18" /> {{ postedToday() ? 'Add another update' : "Today's work update" }}</h2>
            @if (!postedToday() && !auth.isManager()) { <span class="due">Not posted yet today</span> }</div>
          <div class="form-grid">
            <div class="field"><label for="d-date">Date</label>
              <input id="d-date" class="input" type="date" name="date" [(ngModel)]="d.work_date" [max]="today" [min]="minDate" /></div>
            <div class="field"><label for="d-sites">Sites / customers visited</label>
              <input id="d-sites" class="input" name="sites" [(ngModel)]="d.sites_visited" placeholder="e.g. Sunrise Hospital, Thika Rd" /></div>
            <div class="field full"><label for="d-work">Work done <span class="req">*</span></label>
              <textarea id="d-work" class="input" name="work" rows="4" [(ngModel)]="d.work_done" (input)="err.set('')" [class.invalid]="err()"
                placeholder="What did you do today? Services, repairs, deliveries, quotations…"></textarea>
              @if (err()) { <span class="error">{{ err() }}</span> }</div>
            <div class="field"><label for="d-iss">Issues / problems</label>
              <textarea id="d-iss" class="input" name="iss" rows="2" [(ngModel)]="d.issues" placeholder="Parts needed, customer issues…"></textarea></div>
            <div class="field"><label for="d-plan">Plan for tomorrow</label>
              <textarea id="d-plan" class="input" name="plan" rows="2" [(ngModel)]="d.plan_tomorrow"></textarea></div>
          </div>
          <div class="foot">
            <label class="btn ghost sm"><app-icon name="plus" [size]="14" /> {{ photo() ? 'Photo added ✓' : 'Add photo' }}
              <input type="file" accept="image/*" (change)="pickPhoto($event)" hidden /></label>
            @if (photo()) { <button type="button" class="btn ghost sm" (click)="photo.set(null)">Remove photo</button> }
            <span class="grow"></span>
            <button class="btn primary" type="submit" [disabled]="busy()"><app-icon name="check" [size]="15" /> {{ busy() ? 'Posting…' : 'Post update' }}</button>
          </div>
        </form>

        <!-- Filters + feed -->
        <div class="card">
          <div class="filters">
            @if (auth.isManager()) {
              <select class="input" [(ngModel)]="f.employee_id" (change)="load()"><option value="">Everyone</option>
                @for (e of employees(); track e.employee_id) { <option [value]="e.employee_id">{{ e.full_name }}</option> }</select>
            }
            <input class="input" type="date" [(ngModel)]="f.from" (change)="load()" title="From" />
            <input class="input" type="date" [(ngModel)]="f.to" (change)="load()" title="To" />
            <div class="search"><app-icon name="search" [size]="16" />
              <input class="input" placeholder="Search updates" [(ngModel)]="f.search" (ngModelChange)="search$.next($event)" /></div>
          </div>
          <app-daily-feed [items]="items()" [showName]="auth.isManager()" (changed)="replace($event)" (removed)="dropUpdate($event)"
            [emptyText]="auth.isManager() ? 'No updates for these filters.' : 'You have no updates yet. Post your first one above.'" />
          @if (items().length < total()) {
            <div class="more"><button class="btn" (click)="more()">Show older updates</button></div>
          }
        </div>
      </div>

      @if (auth.isManager()) {
        <div class="col side">
          <div class="card">
            <div class="card-head"><h3><app-icon name="users" [size]="17" /> Today</h3>
              <span class="muted small">{{ postedCount() }}/{{ staff().length }} posted</span></div>
            <ul class="team">
              @for (e of staff(); track e.employee_id) {
                <li><a [routerLink]="['/employees', e.employee_id]">
                  <span class="av">{{ e.full_name | initials }}</span>
                  <span class="nm"><b>{{ e.full_name }}</b><small>{{ e.department || e.role }}</small></span>
                  @if (todayBy()[e.employee_id]) { <span class="ok">✓ {{ todayBy()[e.employee_id] }}</span> } @else { <span class="miss">Not yet</span> }
                </a></li>
              }
            </ul>
            <p class="hint small">Employees who haven't posted get a reminder at 6:00 PM.</p>
          </div>
        </div>
      }
    </div>`,
  styles: `
    .layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; align-items: start; }
    .layout.solo { grid-template-columns: minmax(0, 860px); }
    @media (max-width: 1000px) { .layout { grid-template-columns: 1fr; } }
    .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    .post .foot { display: flex; align-items: center; gap: 8px; margin-top: 12px; label { cursor: pointer; } }
    .grow { flex: 1; }
    .due { font-size: 12px; font-weight: 600; color: var(--amber); background: var(--amber-bg); padding: 3px 10px; border-radius: 99px; }
    .more { text-align: center; margin-top: 12px; }
    .team { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px;
      a { display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: 10px; color: var(--text); text-decoration: none; &:hover { background: var(--green-50); } } }
    .av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 11.5px; font-weight: 700; background: var(--green-100); color: var(--green-800); flex-shrink: 0; }
    .nm { flex: 1; display: flex; flex-direction: column; line-height: 1.2; b { font-size: 13px; } small { color: var(--muted); font-size: 11.5px; } }
    .ok { font-size: 11.5px; font-weight: 700; color: var(--green-700); }
    .miss { font-size: 11.5px; font-weight: 700; color: var(--amber); }`,
})
export class DailyWorkComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);

  protected today = todayISO();
  protected minDate = todayISO(-7);
  protected d = this.blank();
  protected photo = signal<Blob | null>(null);
  protected busy = signal(false);
  protected err = signal('');
  protected items = signal<DailyUpdate[]>([]);
  protected total = signal(0);
  protected postedToday = signal(0);
  protected employees = signal<Employee[]>([]);
  protected todayBy = signal<Record<number, number>>({});
  protected staff = computed(() => this.employees().filter(e => e.role === 'Employee'));
  protected postedCount = computed(() => this.staff().filter(e => this.todayBy()[e.employee_id]).length);
  protected f = { employee_id: '', from: '', to: '', search: '' };
  protected search$ = new Subject<string>();
  private page = 1;

  ngOnInit() {
    this.search$.pipe(debounceTime(300)).subscribe(() => this.load());
    if (this.auth.isManager()) {
      this.api.employees(true).subscribe(e => this.employees.set(e));
      this.loadToday();
    }
    this.load();
  }

  private blank() { return { work_date: todayISO(), sites_visited: '', work_done: '', issues: '', plan_tomorrow: '' }; }

  load() {
    this.page = 1;
    this.api.dailyUpdates({ ...this.f, page: 1, page_size: 20 }).subscribe({
      next: r => { this.items.set(r.data); this.total.set(r.total); this.postedToday.set(r.posted_today); },
      error: e => this.toast.fromError(e),
    });
  }

  more() {
    this.page++;
    this.api.dailyUpdates({ ...this.f, page: this.page, page_size: 20 }).subscribe(r => this.items.update(l => [...l, ...r.data]));
  }

  private loadToday() {
    this.api.dailyUpdates({ from: todayISO(), to: todayISO(), page_size: 100 }).subscribe(r => {
      const by: Record<number, number> = {};
      r.data.forEach(u => (by[u.employee_id] = (by[u.employee_id] ?? 0) + 1));
      this.todayBy.set(by);
    });
  }

  dropUpdate(id: number) { this.items.update(l => l.filter(x => x.update_id !== id)); this.total.update(n => n - 1); }

  replace(u: DailyUpdate) { this.items.update(l => l.map(x => (x.update_id === u.update_id ? u : x))); }

  async pickPhoto(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    try { this.photo.set(await compressImage(file)); } catch (e) { this.toast.error((e as Error).message); }
  }

  post() {
    if (!this.d.work_done.trim()) { this.err.set('Describe the work you did'); return; }
    this.busy.set(true);
    this.api.postDailyUpdate(this.d, this.photo()).subscribe({
      next: () => {
        this.busy.set(false); this.toast.success('Daily update posted');
        this.d = this.blank(); this.photo.set(null); this.load();
        if (this.auth.isManager()) this.loadToday();
      },
      error: e => { this.busy.set(false); const fe = this.toast.fromError(e); this.err.set(fe['work_done'] ?? fe['work_date'] ?? ''); },
    });
  }

  export() {
    this.api.download('daily-updates/export', this.f, 'daily-work.xlsx').subscribe({
      next: res => { saveBlob(res, 'daily-work.xlsx'); this.toast.success('Excel file downloaded'); },
      error: e => this.toast.fromError(e, 'Export failed'),
    });
  }
}
