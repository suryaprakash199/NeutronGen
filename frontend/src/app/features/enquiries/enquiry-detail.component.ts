import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { money } from '../../core/money';
import { AuthService } from '../../core/auth.service';
import { toLocalInput, todayISO } from '../../core/download';
import { CATEGORIES, EDITABLE_STATUSES, Employee, Enquiry, PRIORITIES, Task, WAITING_STATUSES, APPROVAL_METHODS, EnquiryStatus } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { BadgeComponent } from '../../shared/badge.component';
import { DeleteEnquiryDialogComponent } from './delete-enquiry-dialog.component';
import { IconComponent } from '../../shared/icon.component';
import { AgoPipe, DtPipe } from '../../shared/pipes';

type ModalKind = 'edit' | 'task' | 'progress' | 'complete' | 'close' | 'reopen' | 'reminder' | 'approve' | 'decline' | null;

@Component({
  selector: 'app-enquiry-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, BadgeComponent, DtPipe, AgoPipe, DeleteEnquiryDialogComponent],
  templateUrl: './enquiry-detail.component.html',
  styleUrl: './enquiry-detail.component.scss',
})
export class EnquiryDetailComponent implements OnInit {
  protected money = money;
  /** Route param bound via withComponentInputBinding() */
  readonly id = input.required<string>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  private router = inject(Router);
  protected deleting = signal(false);

  protected categories = CATEGORIES;
  protected priorities = PRIORITIES;
  protected statuses = EDITABLE_STATUSES;
  protected employees = signal<Employee[]>([]);
  protected enq = signal<Enquiry | null>(null);
  protected loading = signal(true);
  protected modal = signal<ModalKind>(null);
  protected busy = signal(false);
  protected errors = signal<Record<string, string>>({});

  protected isLocked = computed(() => ['Completed', 'Closed'].includes(this.enq()?.status ?? ''));
  /** Waiting for the customer's approval (or declined): no engineer, tasks, job cards or delivery notes yet */
  protected waiting = computed(() => WAITING_STATUSES.includes(this.enq()?.status as EnquiryStatus));
  protected approvalMethods = APPROVAL_METHODS;
  protected today = todayISO(0);
  protected approveForm = { approved_by_name: '', approval_method: 'Phone call', approved_on: '', lpo_number: '', approval_note: '', assigned_employee_id: '' as string | number };
  protected approveFile: File | null = null;
  protected declineForm = { reason: '', follow_up_date: '' };
  protected openTasks = computed(() => (this.enq()?.tasks ?? []).filter(t => ['Pending', 'In Progress', 'Overdue'].includes(t.status)).length);
  protected progressPct = computed(() => {
    const t = this.enq()?.tasks ?? [];
    const active = t.filter(x => x.status !== 'Cancelled');
    return active.length ? Math.round(active.reduce((a, x) => a + Number(x.progress), 0) / active.length) : 0;
  });

  // modal form models
  protected edit: Record<string, any> = {};
  protected taskForm = { title: '', description: '', assigned_employee_id: '' as string | number, priority: 'Medium', deadline: '', follow_up_at: '', notes: '' };
  protected progressTask = signal<Task | null>(null);
  protected progressForm = { progress: 0, status: '', notes: '', work_performed: '', deadline: '' };
  protected completeForm = { work_performed: '', completion_notes: '', actual_completion_date: '' };
  protected closeForm = { confirm: false, notes: '', rating: 0, feedback: '' };
  protected reopenReason = '';
  protected reminderForm = { remind_at: '', message: '', employee_id: '' as string | number };

  ngOnInit() {
    this.api.employees(true).subscribe(e => this.employees.set(e));
    this.load();
  }

  load() {
    this.api.enquiry(Number(this.id())).subscribe({
      next: e => { this.enq.set(e); this.loading.set(false); },
      error: err => { this.loading.set(false); this.toast.fromError(err, 'Enquiry not found'); },
    });
  }

  // ---------- modals ----------
  openModal(kind: ModalKind, task?: Task) {
    const e = this.enq()!;
    this.errors.set({});
    if (kind === 'edit') {
      this.edit = {
        category: e.category, reason_for_call: e.reason_for_call, description: e.description ?? '', priority: e.priority,
        status: e.status, assigned_employee_id: e.assigned_employee_id ?? '', expected_completion_date: e.expected_completion_date ?? '',
        follow_up_date: toLocalInput(e.follow_up_date), notes: e.notes ?? '',
      };
    }
    if (kind === 'task') {
      this.taskForm = { title: '', description: '', assigned_employee_id: e.assigned_employee_id ?? '', priority: e.priority,
        deadline: '', follow_up_at: '', notes: '' };
    }
    if (kind === 'progress' && task) {
      this.progressTask.set(task);
      this.progressForm = { progress: Number(task.progress), status: task.status === 'Overdue' ? 'In Progress' : task.status,
        notes: task.notes ?? '', work_performed: task.work_performed ?? '', deadline: toLocalInput(task.deadline) };
    }
    if (kind === 'complete') this.completeForm = { work_performed: '', completion_notes: '', actual_completion_date: '' };
    if (kind === 'close') this.closeForm = { confirm: false, notes: '', rating: 0, feedback: '' };
    if (kind === 'reopen') this.reopenReason = '';
    if (kind === 'approve') {
      this.approveFile = null;
      this.approveForm = { approved_by_name: e.customer_name ?? '', approval_method: 'Phone call', approved_on: this.today, lpo_number: '', approval_note: '', assigned_employee_id: '' };
    }
    if (kind === 'decline') {
      const n = new Date(Date.now() + 7 * 86400000);
      const at10 = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}T10:00`;
      this.declineForm = { reason: e.declined_reason ?? '', follow_up_date: e.status === 'Declined' && e.follow_up_date ? toLocalInput(e.follow_up_date) : at10 };
    }
    if (kind === 'reminder') this.reminderForm = { remind_at: '', message: `Follow up with ${e.customer_name} (${e.enquiry_code})`, employee_id: e.assigned_employee_id ?? '' };
    this.modal.set(kind);
  }

  close() { this.modal.set(null); }

  clearErr(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  approvalFileUrl() { return this.api.approvalFileUrl(this.enq()!.enquiry_id, this.auth.token); }

  pickApproveFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    if (f && f.size > 10 * 1024 * 1024) { this.errors.set({ file: 'The file must be 10 MB or smaller' }); input.value = ''; return; }
    this.approveFile = f;
  }

  saveApprove() {
    const f = this.approveForm;
    const err: Record<string, string> = {};
    if (!f.approved_by_name.trim()) err['approved_by_name'] = 'Who approved?';
    if (!f.approved_on) err['approved_on'] = 'Choose the date';
    else if (f.approved_on > this.today) err['approved_on'] = 'The date cannot be in the future';
    if (f.approval_method === 'LPO' && !f.lpo_number.trim() && !this.approveFile) err['lpo_number'] = 'Enter the LPO number or attach the LPO';
    if (Object.keys(err).length) { this.errors.set(err); return; }
    this.busy.set(true);
    this.api.approveEnquiry(this.enq()!.enquiry_id, { ...f, assigned_employee_id: f.assigned_employee_id ? Number(f.assigned_employee_id) : '' }, this.approveFile)
      .subscribe({ next: () => this.done(f.assigned_employee_id ? 'Approval recorded and engineer assigned' : 'Approval recorded. You can assign an engineer now'), error: e => this.fail(e) });
  }

  saveDecline() {
    const f = this.declineForm;
    const err: Record<string, string> = {};
    if (!f.reason.trim()) err['reason'] = 'Give the reason';
    if (!f.follow_up_date) err['follow_up_date'] = 'Choose when to call again';
    else if (new Date(f.follow_up_date) < new Date()) err['follow_up_date'] = 'Choose a time from now on';
    if (Object.keys(err).length) { this.errors.set(err); return; }
    this.busy.set(true);
    this.api.declineEnquiry(this.enq()!.enquiry_id, f.reason.trim(), f.follow_up_date.replace('T', ' ') + (f.follow_up_date.length === 16 ? ':00' : ''))
      .subscribe({ next: () => this.done('Saved. You will be reminded to call the customer'), error: e => this.fail(e) });
  }

  private done(msg: string) {
    this.busy.set(false);
    this.modal.set(null);
    this.toast.success(msg);
    this.load();
  }

  private fail(err: unknown) {
    this.busy.set(false);
    this.errors.set(this.toast.fromError(err));
  }

  saveEdit() {
    const body = { ...this.edit,
      assigned_employee_id: this.edit['assigned_employee_id'] ? Number(this.edit['assigned_employee_id']) : null,
      follow_up_date: this.edit['follow_up_date'] || null, expected_completion_date: this.edit['expected_completion_date'] || null };
    this.busy.set(true);
    this.api.updateEnquiry(this.enq()!.enquiry_id, body).subscribe({ next: () => this.done('Enquiry updated'), error: e => this.fail(e) });
  }

  saveTask() {
    const f = this.taskForm;
    const err: Record<string, string> = {};
    if (!f.title.trim()) err['title'] = 'Title is required';
    if (!f.deadline) err['deadline'] = 'Deadline is required';
    if (Object.keys(err).length) { this.errors.set(err); return; }
    this.busy.set(true);
    this.api.createTask({ ...f, enquiry_id: this.enq()!.enquiry_id,
      assigned_employee_id: f.assigned_employee_id ? Number(f.assigned_employee_id) : null,
      follow_up_at: f.follow_up_at || null } as Partial<Task>).subscribe({ next: () => this.done('Task created'), error: e => this.fail(e) });
  }

  saveProgress() {
    const t = this.progressTask()!;
    const f = this.progressForm;
    if (f.status === 'Completed' && !f.work_performed.trim()) {
      this.errors.set({ work_performed: 'Describe the work performed before completing' });
      return;
    }
    this.busy.set(true);
    const deadlineChanged = f.deadline && f.deadline !== toLocalInput(t.deadline);
    const after = () => this.api.taskProgress(t.task_id, {
      progress: Number(f.progress), status: f.status, notes: f.notes, work_performed: f.work_performed || undefined,
    }).subscribe({ next: () => this.done(f.status === 'Completed' ? 'Task completed' : 'Progress updated'), error: e => this.fail(e) });
    if (deadlineChanged) {
      this.api.updateTask(t.task_id, { deadline: f.deadline }).subscribe({ next: after, error: e => this.fail(e) });
    } else after();
  }

  deleteTask(t: Task) {
    if (!confirm(`Delete task "${t.title}"?`)) return;
    this.api.deleteTask(t.task_id).subscribe({ next: () => { this.toast.success('Task deleted'); this.load(); }, error: e => this.toast.fromError(e) });
  }

  saveComplete() {
    if (!this.completeForm.work_performed.trim()) { this.errors.set({ work_performed: 'Work performed is required' }); return; }
    this.busy.set(true);
    this.api.completeEnquiry(this.enq()!.enquiry_id, { ...this.completeForm,
      actual_completion_date: this.completeForm.actual_completion_date || undefined })
      .subscribe({ next: () => this.done('Enquiry marked as completed'), error: e => this.fail(e) });
  }

  saveClose() {
    if (!this.closeForm.confirm) { this.errors.set({ confirm: 'Please confirm the work is complete' }); return; }
    this.busy.set(true);
    this.api.closeEnquiry(this.enq()!.enquiry_id, this.closeForm.notes, this.closeForm.rating || null, this.closeForm.feedback).subscribe({ next: () => this.done('Enquiry closed'), error: e => this.fail(e) });
  }

  saveReopen() {
    if (!this.reopenReason.trim()) { this.errors.set({ reason: 'A reason is required' }); return; }
    this.busy.set(true);
    this.api.reopenEnquiry(this.enq()!.enquiry_id, this.reopenReason).subscribe({ next: () => this.done('Enquiry reopened'), error: e => this.fail(e) });
  }

  saveReminder() {
    const f = this.reminderForm;
    const err: Record<string, string> = {};
    if (!f.remind_at) err['remind_at'] = 'Date & time is required';
    if (!f.message.trim()) err['message'] = 'Message is required';
    if (Object.keys(err).length) { this.errors.set(err); return; }
    this.busy.set(true);
    this.api.createReminder({ enquiry_id: this.enq()!.enquiry_id, reminder_type: 'Follow-up', remind_at: f.remind_at, message: f.message,
      employee_id: f.employee_id ? Number(f.employee_id) : undefined } as never)
      .subscribe({ next: () => this.done('Reminder scheduled'), error: e => this.fail(e) });
  }

  dismissReminder(id: number) {
    this.api.dismissReminder(id).subscribe({ next: () => { this.toast.success('Reminder dismissed'); this.load(); }, error: e => this.toast.fromError(e) });
  }

  onDeleted() {
    this.deleting.set(false);
    this.router.navigate(['/enquiries']);
  }

  historyIcon(action: string): string {
    if (action.includes('Overdue')) return 'alert';
    if (action.includes('Task')) return 'tasks';
    if (action === 'Closed') return 'lock';
    if (action === 'Reopened') return 'unlock';
    if (action === 'Completed') return 'checkCircle';
    if (action.includes('Assign')) return 'user';
    return 'history';
  }
}
