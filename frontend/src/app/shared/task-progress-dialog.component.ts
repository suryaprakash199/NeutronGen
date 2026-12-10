import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { Task } from '../core/models';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';

/** Update a task's progress (used by employees from Dashboard / My work, without opening the enquiry). */
@Component({
  selector: 'app-task-progress-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent],
  template: `
    <div class="modal-backdrop" (click)="cancelled.emit()">
      <div class="modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <div class="modal-head"><h3>Update task · {{ task().title }}</h3>
          <button class="btn ghost icon" (click)="cancelled.emit()" aria-label="Close"><app-icon name="close" /></button></div>
        <div class="modal-body">
          @if (task().description) { <p class="muted small">{{ task().description }}</p> }
          <div class="form-grid">
            <div class="field full"><label>Progress: <b>{{ f.progress }}%</b></label>
              <input type="range" min="0" max="100" step="5" [(ngModel)]="f.progress" class="range" /></div>
            <div class="field"><label>Status</label>
              <select class="input" [(ngModel)]="f.status">
                <option>Pending</option><option>In Progress</option><option>Completed</option>
              </select></div>
            <div class="field full"><label>Work performed @if (f.status === 'Completed' || f.progress === 100) { <span class="req">*</span> }</label>
              <textarea class="input" rows="3" [(ngModel)]="f.work_performed" [class.invalid]="err()"></textarea>
              @if (err()) { <span class="error">{{ err() }}</span> }</div>
            <div class="field full"><label>Notes</label><textarea class="input" rows="2" [(ngModel)]="f.notes"></textarea></div>
          </div>
        </div>
        <div class="modal-foot"><button class="btn" (click)="cancelled.emit()">Cancel</button>
          <button class="btn primary" [disabled]="busy()" (click)="save()">Save progress</button></div>
      </div>
    </div>`,
})
export class TaskProgressDialogComponent implements OnInit {
  readonly task = input.required<Task>();
  readonly saved = output<Task>();
  readonly cancelled = output<void>();
  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected busy = signal(false);
  protected err = signal('');
  protected f = { progress: 0, status: 'Pending', work_performed: '', notes: '' };

  ngOnInit() {
    const t = this.task();
    this.f = { progress: t.progress, status: t.status === 'Overdue' ? 'In Progress' : t.status, work_performed: t.work_performed ?? '', notes: t.notes ?? '' };
  }

  save() {
    const done = this.f.status === 'Completed' || +this.f.progress === 100;
    if (done && !this.f.work_performed.trim()) { this.err.set('Describe the work performed before completing the task'); return; }
    this.busy.set(true);
    this.api.taskProgress(this.task().task_id, { ...this.f, progress: +this.f.progress }).subscribe({
      next: t => { this.busy.set(false); this.toast.success(done ? 'Task completed' : 'Progress saved'); this.saved.emit(t); },
      error: e => { this.busy.set(false); const fe = this.toast.fromError(e); this.err.set(fe['work_performed'] ?? ''); },
    });
  }
}
