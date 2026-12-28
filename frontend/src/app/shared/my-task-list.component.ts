import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { Task } from '../core/models';
import { BadgeComponent } from './badge.component';
import { IconComponent } from './icon.component';
import { DtPipe } from './pipes';
import { TaskProgressDialogComponent } from './task-progress-dialog.component';

/** An employee's own tasks: update progress or open a job card, without going to the enquiry. */
@Component({
  selector: 'app-my-task-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent, BadgeComponent, DtPipe, TaskProgressDialogComponent],
  template: `
    <ul class="mt">
      @for (t of tasks(); track t.task_id) {
        <li [class.overdue]="t.is_overdue">
          <div class="info">
            <b>{{ t.title }}</b>
            <span class="muted small">{{ t.customer_name }}{{ t.enquiry_code ? ' · ' + t.enquiry_code : '' }} · due {{ t.deadline | dt }}</span>
            <div class="bar"><span [style.width.%]="t.progress"></span></div>
          </div>
          <app-badge [value]="t.is_overdue && t.status !== 'Overdue' && t.status !== 'Completed' ? 'Overdue' : t.status" />
          @if (t.status !== 'Completed' && t.status !== 'Cancelled') {
            <div class="acts">
              @if (auth.canEdit(t.created_by, t.assigned_employee_id)) { <button class="btn sm" (click)="editing.set(t)">Update</button> }
              <a class="btn ghost sm" routerLink="/job-cards/new" [queryParams]="{ task: t.task_id, enquiry: t.enquiry_id }"><app-icon name="clipboard" [size]="14" /> Job card</a>
              <a class="btn ghost sm" routerLink="/delivery-notes/new" [queryParams]="{ enquiry: t.enquiry_id }"><app-icon name="truck" [size]="14" /> Delivery note</a>
            </div>
          }
        </li>
      } @empty {
        <li class="empty">{{ emptyText() }}</li>
      }
    </ul>
    @if (editing(); as t) {
      <app-task-progress-dialog [task]="t" (saved)="editing.set(null); changed.emit($event)" (cancelled)="editing.set(null)" />
    }`,
  styles: `
    .mt { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    li:not(.empty) { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 12px; background: #fff; flex-wrap: wrap; }
    li.overdue { border-color: #f3c0bd; background: #fff8f7; }
    .info { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 3px; b { font-size: 14px; } }
    .bar { height: 5px; background: var(--green-50); border-radius: 9px; overflow: hidden; max-width: 260px; span { display: block; height: 100%; background: var(--green-600); } }
    .acts { display: flex; gap: 6px; }`,
})
export class MyTaskListComponent {
  readonly tasks = input<Task[]>([]);
  readonly emptyText = input('No open tasks.');
  readonly changed = output<Task>();
  protected auth = inject(AuthService);
  protected editing = signal<Task | null>(null);
}
