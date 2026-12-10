import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { DailyUpdate } from '../core/models';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';
import { AgoPipe, DtPipe, InitialsPipe } from './pipes';

/** Timeline of daily work updates with replies and same-day editing. Used on Daily Work and employee profile pages. */
@Component({
  selector: 'app-daily-feed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, DtPipe, AgoPipe, InitialsPipe],
  template: `
    <ol class="feed">
      @for (u of items(); track u.update_id; let i = $index) {
        @if (i === 0 || items()[i - 1].work_date !== u.work_date) {
          <li class="day"><span>{{ u.work_date | dt:'date' }}</span></li>
        }
        <li class="post">
          <span class="av">{{ u.employee_name | initials }}</span>
          <div class="bubble">
            <div class="meta">
              @if (showName()) { <b>{{ u.employee_name }}</b> }
              <span class="muted small">{{ u.created_at | ago }}{{ u.updated_at && u.updated_at !== u.created_at ? ' · edited' : '' }}</span>
              @if (u.can_edit && editing() !== u.update_id) {
                <button class="btn ghost sm" (click)="startEdit(u)"><app-icon name="edit" [size]="13" /> Edit</button>
              }
              @if (u.can_delete) {
                <button class="btn ghost sm icon del" (click)="remove(u)" title="Delete update" aria-label="Delete update"><app-icon name="trash" [size]="13" /></button>
              }
            </div>
            @if (editing() === u.update_id) {
              <div class="edit">
                <label>Sites visited<input class="input" [(ngModel)]="draft['sites_visited']" /></label>
                <label>Work done *<textarea class="input" rows="3" [(ngModel)]="draft['work_done']"></textarea></label>
                <label>Issues / problems<textarea class="input" rows="2" [(ngModel)]="draft['issues']"></textarea></label>
                <label>Plan for tomorrow<textarea class="input" rows="2" [(ngModel)]="draft['plan_tomorrow']"></textarea></label>
                <div class="row"><button class="btn sm" (click)="editing.set(null)">Cancel</button>
                  <button class="btn sm primary" (click)="saveEdit(u)" [disabled]="!draft['work_done'].trim()">Save</button></div>
              </div>
            } @else {
              @if (u.sites_visited) { <p class="sites"><app-icon name="mapPin" [size]="13" /> {{ u.sites_visited }}</p> }
              <p class="work">{{ u.work_done }}</p>
              @if (u.issues) { <p class="issue"><b>Issues:</b> {{ u.issues }}</p> }
              @if (u.plan_tomorrow) { <p class="plan"><b>Tomorrow:</b> {{ u.plan_tomorrow }}</p> }
              @if (+u.has_photo) { <a [href]="photoUrl(u)" target="_blank" rel="noopener"><img class="photo" [src]="photoUrl(u)" alt="Work photo" loading="lazy" /></a> }
            }
            @if (u.replies.length) {
              <ul class="replies">
                @for (r of u.replies; track r.reply_id) {
                  <li [class.mgr]="r.role !== 'Employee'"><b>{{ r.full_name }}</b> <span class="muted small">{{ r.created_at | ago }}</span><p>{{ r.comment }}</p></li>
                }
              </ul>
            }
            @if (u.can_reply) {
              <form class="reply" (ngSubmit)="reply(u)">
                <input class="input" [name]="'r' + u.update_id" [(ngModel)]="replyText[u.update_id]"
                  [placeholder]="auth.isManager() ? 'Reply to ' + u.employee_name.split(' ')[0] + '…' : 'Add a comment…'" />
                <button class="btn sm" type="submit" [disabled]="!replyText[u.update_id]?.trim()">Send</button>
              </form>
            }
          </div>
        </li>
      } @empty {
        <li class="empty"><app-icon name="tasks" [size]="30" />{{ emptyText() }}</li>
      }
    </ol>`,
  styles: `
    .feed { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
    .day { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
      &::before, &::after { content: ''; flex: 1; height: 1px; background: var(--border); } }
    .post { display: flex; gap: 10px; align-items: flex-start; }
    .av { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; font-size: 12px; font-weight: 700;
      background: var(--green-100); color: var(--green-800); }
    .bubble { flex: 1; min-width: 0; background: #fff; border: 1px solid var(--border); border-radius: 4px 14px 14px 14px; padding: 10px 14px; }
    .meta { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; .btn:first-of-type { margin-left: auto; } }
    p { margin: 4px 0; font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; }
    .sites { color: var(--green-700); font-size: 12.5px; display: flex; gap: 4px; align-items: center; }
    .issue { background: var(--amber-bg); color: #7a4f10; padding: 6px 10px; border-radius: 8px; }
    .plan { color: var(--muted); }
    .photo { max-width: 220px; max-height: 160px; border-radius: 10px; margin-top: 6px; display: block; object-fit: cover; }
    .replies { list-style: none; margin: 10px 0 0; padding: 0 0 0 12px; border-left: 3px solid var(--green-100); display: flex; flex-direction: column; gap: 6px;
      li { font-size: 13px; } li.mgr b { color: var(--green-800); } p { margin: 2px 0 0; font-size: 13px; } }
    .reply { display: flex; gap: 6px; margin-top: 10px; .input { height: 34px; } }
    .edit { display: flex; flex-direction: column; gap: 8px; label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--muted); }
      .row { display: flex; justify-content: flex-end; gap: 6px; } }
    .empty { list-style: none; }`,
})
export class DailyFeedComponent {
  readonly items = input<DailyUpdate[]>([]);
  readonly showName = input(true);
  readonly emptyText = input('No updates yet.');
  readonly changed = output<DailyUpdate>();
  readonly removed = output<number>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected editing = signal<number | null>(null);
  protected draft: Record<string, string> = {};
  protected replyText: Record<number, string> = {};

  photoUrl(u: DailyUpdate) { return this.api.dailyPhotoUrl(u.update_id, this.auth.token); }

  startEdit(u: DailyUpdate) {
    this.draft = { sites_visited: u.sites_visited ?? '', work_done: u.work_done, issues: u.issues ?? '', plan_tomorrow: u.plan_tomorrow ?? '' };
    this.editing.set(u.update_id);
  }

  saveEdit(u: DailyUpdate) {
    this.api.editDailyUpdate(u.update_id, this.draft).subscribe({
      next: x => { this.editing.set(null); this.toast.success('Update saved'); this.changed.emit(x); },
      error: e => this.toast.fromError(e),
    });
  }

  remove(u: DailyUpdate) {
    if (!confirm(`Delete this update by ${u.employee_name}? This can't be undone.`)) return;
    this.api.deleteDailyUpdate(u.update_id).subscribe({
      next: () => { this.toast.success('Update deleted'); this.removed.emit(u.update_id); },
      error: e => this.toast.fromError(e),
    });
  }

  reply(u: DailyUpdate) {
    const text = this.replyText[u.update_id]?.trim();
    if (!text) return;
    this.api.replyDailyUpdate(u.update_id, text).subscribe({
      next: x => { this.replyText[u.update_id] = ''; this.changed.emit(x); },
      error: e => this.toast.fromError(e),
    });
  }
}
