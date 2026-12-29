import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { SystemStatus } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';

/** Super Admin: which version is live, and run the database updates that came with a code update. */
@Component({
  selector: 'app-system',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, DtPipe],
  template: `
    <div class="page-head">
      <div><h1>System update</h1><p>After each code update (cPanel → Git Version Control → Deploy), check here and run any database updates.</p></div>
      <div class="actions"><button class="btn" (click)="load()" [disabled]="busy()"><app-icon name="repeat" [size]="16" /> Check again</button></div>
    </div>

    @if (st(); as s) {
      <div class="grid">
        <div class="card">
          <h2>Live version</h2>
          <dl class="dl">
            <dt>Code</dt><dd class="mono">{{ s.version.commit }}</dd>
            <dt>Built</dt><dd>{{ s.version.built_at ? (s.version.built_at | dt) : '—' }}</dd>
            @if (s.version.message) { <dt>Last change</dt><dd>{{ s.version.message }}</dd> }
            <dt>Database updates applied</dt><dd>{{ s.applied }}</dd>
            <dt>PHP</dt><dd>{{ s.php }}</dd>
          </dl>
        </div>

        <div class="card" [class.warn]="s.pending.length">
          <h2>Database</h2>
          @if (s.pending.length) {
            <p class="state warn-t"><app-icon name="alarm" [size]="18" /> {{ s.pending.length }} update{{ s.pending.length === 1 ? '' : 's' }} waiting</p>
            <ul class="files">@for (f of s.pending; track f) { <li class="mono">{{ f }}</li> }</ul>
            <p class="muted small">Export a backup in phpMyAdmin first for big updates. Each update runs once; running again is safe.</p>
            <button class="btn primary" (click)="run()" [disabled]="busy()">{{ busy() ? 'Updating…' : 'Run database updates' }}</button>
          } @else {
            <p class="state ok-t"><app-icon name="check" [size]="18" /> Up to date</p>
            <p class="muted small">Nothing to run. The code and the database match.</p>
          }
          @if (s.ignored.length) {
            <p class="muted small">Ignored copies (delete them in File Manager): <span class="mono">{{ s.ignored.join(', ') }}</span></p>
          }
        </div>
      </div>
    } @else if (!error()) { <div class="card muted">Loading…</div> }

    @if (error()) { <div class="card err">{{ error() }}</div> }

    @if (log().length) {
      <div class="card">
        <h2>Result</h2>
        <pre class="log">{{ log().join('\\n') }}</pre>
      </div>
    }
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; margin-bottom: 14px; }
    h2 { margin: 0 0 10px; font-size: 16px; }
    .card.warn { border-color: #F1D29A; background: #FFFBF2; }
    .state { display: flex; align-items: center; gap: 8px; font-weight: 600; margin: 0 0 8px; }
    .warn-t { color: #8A5A00; } .ok-t { color: var(--teal); }
    .files { margin: 0 0 10px; padding-left: 18px; font-size: 13px; }
    .log { margin: 0; white-space: pre-wrap; font-size: 12.5px; background: var(--green-50); padding: 10px 12px; border-radius: 8px; max-height: 320px; overflow: auto; }
    .err { color: #9B2C2C; margin-bottom: 14px; }
    .dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 14px; margin: 0; dt { color: var(--muted); } dd { margin: 0; } }
  `,
})
export class SystemComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected st = signal<SystemStatus | null>(null);
  protected busy = signal(false);
  protected log = signal<string[]>([]);
  protected error = signal('');

  ngOnInit() { this.load(); }

  protected load() {
    this.error.set('');
    this.api.systemStatus().subscribe({
      next: s => this.st.set(s),
      error: e => this.error.set(e?.error?.message ?? 'Could not read the system status'),
    });
  }

  protected run() {
    this.busy.set(true); this.log.set([]);
    this.api.runMigrations().subscribe({
      next: r => {
        this.busy.set(false); this.log.set(r.log.length ? r.log : ['Nothing to run.']);
        this.toast.success(r.applied.length ? `Database updated (${r.applied.length})` : 'Database already up to date');
        this.load();
      },
      error: e => {
        this.busy.set(false);
        this.log.set(e?.error?.errors?.log ?? []);
        this.error.set(e?.error?.message ?? 'The database update failed');
        this.load();
      },
    });
  }
}
