import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { compressImage } from '../../core/image';
import { ChecklistValue, Employee, JobCard, JobCardPhoto, JobCardTemplate } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';
import { DtPipe } from '../../shared/pipes';
import { CameraCaptureComponent } from '../../shared/camera-capture.component';
import { EmailDialogComponent } from '../../shared/email-dialog.component';
import { SignaturePadComponent } from '../../shared/signature-pad.component';

interface Reading { key: string; label: string; unit?: string; }

@Component({
  selector: 'app-job-card-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent, DtPipe, SignaturePadComponent, CameraCaptureComponent, EmailDialogComponent],
  templateUrl: './job-card-detail.component.html',
  styleUrl: './job-card-detail.component.scss',
})
export class JobCardDetailComponent implements OnInit {
  readonly id = input.required<string>();

  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  protected auth = inject(AuthService);

  protected jc = signal<JobCard | null>(null);
  protected tpl = signal<JobCardTemplate | null>(null);
  protected employees = signal<Employee[]>([]);
  protected saving = signal(false);
  protected uploading = signal(0);
  protected dirty = signal(false);
  protected errors = signal<Record<string, string>>({});
  protected modal = signal<'approve' | 'return' | null>(null);
  protected reviewNotes = '';
  protected openPhoto = signal<JobCardPhoto | null>(null);

  // editable form model
  protected f: Record<string, any> = {};
  protected r: Record<string, number | string | null> = {};
  protected chk: Record<string, ChecklistValue> = {};

  protected readonly partA: Reading[] = [
    { key: 'volts_ll', label: 'Volts L-L', unit: 'V' }, { key: 'volts_ln', label: 'Volts L-N', unit: 'V' },
    { key: 'speed_rpm', label: 'Speed', unit: 'rpm' }, { key: 'frequency_hz', label: 'Frequency', unit: 'Hz' },
    { key: 'load_l1', label: 'Avg load L1', unit: 'A' }, { key: 'load_l2', label: 'Avg load L2', unit: 'A' }, { key: 'load_l3', label: 'Avg load L3', unit: 'A' },
    { key: 'oil_pressure_bar', label: 'Oil pressure', unit: 'bar' }, { key: 'coolant_temp_c', label: 'Coolant temp', unit: '°C' },
  ];
  protected readonly testing: Reading[] = [
    { key: 'v_l1l2', label: 'L1-L2', unit: 'Vac' }, { key: 'v_l1l3', label: 'L1-L3', unit: 'Vac' }, { key: 'v_l3l2', label: 'L3-L2', unit: 'Vac' },
    { key: 'v_l1n', label: 'L1-N', unit: 'Vac' }, { key: 'v_l2n', label: 'L2-N', unit: 'Vac' }, { key: 'v_l3n', label: 'L3-N', unit: 'Vac' },
    { key: 'battery_vdc', label: 'Battery', unit: 'Vdc' },
  ];
  protected readonly loadMins = [0, 10, 20];

  protected editable = computed(() => {
    const j = this.jc();
    if (!j || !['Open', 'In Progress'].includes(j.status)) return false;
    const me = this.auth.user()?.employee_id;
    return this.auth.canEdit(j.assigned_employee_id, j.created_by);
  });
  protected checklistRequired = computed(() => {
    const j = this.jc(); const t = this.tpl();
    return !!j && !!t && t.checklist_required_for.includes(this.f['visit_type'] ?? j.visit_type);
  });
  protected workPhotos = computed(() => (this.jc()?.photos ?? []).filter(p => p.kind === 'Work'));
  protected stampPhotos = computed(() => (this.jc()?.photos ?? []).filter(p => p.kind === 'Stamp'));
  protected answered = signal(0);
  protected totalItems = computed(() => (this.tpl()?.checklist ?? []).reduce((a, s) => a + s.items.length, 0));

  ngOnInit() {
    forkJoin({ jc: this.api.jobCard(Number(this.id())), tpl: this.api.jobCardTemplate() }).subscribe({
      next: ({ jc, tpl }) => { this.tpl.set(tpl); this.apply(jc); },
      error: e => this.toast.fromError(e, 'Job card not found'),
    });
    if (this.auth.isManager()) this.api.employees(true).subscribe(e => this.employees.set(e));
  }

  private apply(jc: JobCard) {
    this.jc.set(jc);
    this.f = {
      visit_type: jc.visit_type, job_date: jc.job_date, assigned_employee_id: jc.assigned_employee_id,
      customer_complaint: jc.customer_complaint ?? '', hours_run: jc.hours_run ?? null, next_service_hours: jc.next_service_hours ?? null,
      next_service_date: jc.next_service_date ?? '', work_done: jc.work_done ?? '', technical_comments: jc.technical_comments ?? '',
      customer_comments: jc.customer_comments ?? '', customer_contact_name: jc.customer_contact_name ?? '',
      customer_contact_phone: jc.customer_contact_phone ?? '', customer_signature: jc.customer_signature ?? null,
      engineer_signature: jc.engineer_signature ?? null,
    };
    this.r = { ...(jc.readings ?? {}) };
    this.chk = { ...(jc.checklist ?? {}) };
    this.countAnswered();
    this.dirty.set(false);
  }

  protected touch() { this.dirty.set(true); }
  private countAnswered() { this.answered.set(Object.keys(this.chk).length); }

  setCheck(key: string, v: ChecklistValue) {
    if (!this.editable()) return;
    if (this.chk[key] === v) delete this.chk[key]; else this.chk[key] = v;
    this.countAnswered(); this.touch(); this.clearErr('checklist');
  }

  markSection(keys: { key: string }[], v: ChecklistValue) {
    keys.forEach(k => { if (!this.chk[k.key]) this.chk[k.key] = v; });
    this.countAnswered(); this.touch(); this.clearErr('checklist');
  }

  sectionDone(items: { key: string }[]) { return items.filter(i => this.chk[i.key]).length; }

  setSig(which: 'customer_signature' | 'engineer_signature', v: string | null) {
    this.f[which] = v; this.touch(); this.clearErr(which);
  }

  clearErr(k: string) { if (this.errors()[k]) { const e = { ...this.errors() }; delete e[k]; this.errors.set(e); } }

  private body() {
    const readings: Record<string, number> = {};
    Object.entries(this.r).forEach(([k, v]) => { if (v !== null && v !== '' && v !== undefined) readings[k] = Number(v); });
    return {
      ...this.f,
      assigned_employee_id: this.auth.isManager() ? this.f['assigned_employee_id'] : undefined,
      hours_run: this.f['hours_run'] === '' ? null : this.f['hours_run'],
      next_service_hours: this.f['next_service_hours'] === '' ? null : this.f['next_service_hours'],
      next_service_date: this.f['next_service_date'] || null,
      readings, checklist: this.chk,
    };
  }

  save(then?: () => void) {
    const j = this.jc(); if (!j) return;
    this.saving.set(true);
    this.api.saveJobCard(j.job_card_id, this.body()).subscribe({
      next: saved => {
        this.saving.set(false); this.apply(saved);
        if (then) then(); else this.toast.success('Job card saved');
      },
      error: e => { this.saving.set(false); this.errors.set(this.toast.fromError(e)); },
    });
  }

  complete() {
    const j = this.jc(); if (!j) return;
    // quick checks before asking the server
    const err: Record<string, string> = {};
    if (!String(this.f['work_done'] ?? '').trim()) err['work_done'] = 'Describe the work done';
    if (!String(this.f['customer_contact_name'] ?? '').trim()) err['customer_contact_name'] = "Enter the customer's contact person";
    if (!this.workPhotos().length) err['photos'] = 'Add at least one photo of the completed work';
    if (!this.f['engineer_signature']) err['engineer_signature'] = 'The engineer must sign';
    if (!this.f['customer_signature'] && !this.stampPhotos().length) err['customer_signature'] = "Get the customer's signature or add a photo of their stamp";
    if (this.checklistRequired() && this.answered() < this.totalItems()) err['checklist'] = `Answer all checklist items (${this.totalItems() - this.answered()} left)`;
    if (Object.keys(err).length) {
      this.errors.set(err);
      this.toast.error('Not ready to complete: ' + Object.values(err)[0]);
      document.getElementById('err-' + Object.keys(err)[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!confirm('Mark this job card as completed? You will not be able to change it after this.')) return;
    this.save(() => {
      this.saving.set(true);
      this.api.completeJobCard(j.job_card_id).subscribe({
        next: done => { this.saving.set(false); this.apply(done); this.toast.success('Job card completed. Sent to your manager for approval'); },
        error: e => { this.saving.set(false); this.errors.set(this.toast.fromError(e)); },
      });
    });
  }

  /** Which camera is open (Work photos or customer Stamp), if any. */
  protected camera = signal<'Work' | 'Stamp' | null>(null);
  protected emailing = signal(false);

  protected remainingFor(kind: 'Work' | 'Stamp') {
    return kind === 'Work' ? (this.tpl()?.max_work_photos ?? 10) - this.workPhotos().length : 2 - this.stampPhotos().length;
  }

  openCamera(kind: 'Work' | 'Stamp') {
    if (this.remainingFor(kind) <= 0) { this.toast.error(kind === 'Work' ? 'This job card already has the maximum number of photos' : 'Two stamp photos already added'); return; }
    this.camera.set(kind);
  }

  async addPhotos(ev: Event, kind: 'Work' | 'Stamp') {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    await this.uploadFiles(files, kind);
  }

  async uploadFiles(files: File[], kind: 'Work' | 'Stamp') {
    const j = this.jc(); if (!j || !files.length) return;
    const max = kind === 'Work' ? (this.tpl()?.max_work_photos ?? 10) - this.workPhotos().length : 2 - this.stampPhotos().length;
    if (files.length > max) { this.toast.error(`You can add ${Math.max(0, max)} more ${kind === 'Work' ? 'photo(s)' : 'stamp photo(s)'}`); return; }
    for (const file of files) {
      this.uploading.update(n => n + 1);
      try {
        const blob = await compressImage(file);
        await new Promise<void>((res, rej) => this.api.uploadJobCardPhoto(j.job_card_id, blob, kind).subscribe({
          next: p => { this.jc.update(x => x ? { ...x, status: x.status === 'Open' ? 'In Progress' : x.status, photos: [...(x.photos ?? []), p] } : x); res(); },
          error: e => { this.toast.fromError(e, 'Upload failed'); rej(e); },
        }));
        this.clearErr(kind === 'Work' ? 'photos' : 'customer_signature');
      } catch (e) {
        if (e instanceof Error) this.toast.error(e.message);
      } finally {
        this.uploading.update(n => n - 1);
      }
    }
  }

  removePhoto(p: JobCardPhoto) {
    const j = this.jc(); if (!j || !confirm('Remove this photo?')) return;
    this.api.deleteJobCardPhoto(j.job_card_id, p.photo_id).subscribe({
      next: () => { this.jc.update(x => x ? { ...x, photos: (x.photos ?? []).filter(y => y.photo_id !== p.photo_id) } : x); this.openPhoto.set(null); },
      error: e => this.toast.fromError(e),
    });
  }

  photoUrl(p: JobCardPhoto) { return this.api.jobCardPhotoUrl(p.photo_id, this.auth.token); }

  review(kind: 'approve' | 'return') { this.reviewNotes = ''; this.modal.set(kind); }

  submitReview() {
    const j = this.jc(); if (!j) return;
    if (this.modal() === 'return' && !this.reviewNotes.trim()) { this.errors.set({ notes: 'Tell the technician what to correct' }); return; }
    const req = this.modal() === 'approve' ? this.api.approveJobCard(j.job_card_id, this.reviewNotes) : this.api.returnJobCard(j.job_card_id, this.reviewNotes);
    this.saving.set(true);
    req.subscribe({
      next: x => { this.saving.set(false); this.modal.set(null); this.apply(x);
        this.toast.success(x.status === 'Approved' ? 'Job card approved' : 'Returned to the technician for correction'); },
      error: e => { this.saving.set(false); this.toast.fromError(e); },
    });
  }

  remove() {
    const j = this.jc(); if (!j) return;
    if (!confirm(`Delete job card ${j.job_no} and its photos? This can't be undone.`)) return;
    this.api.deleteJobCard(j.job_card_id).subscribe({
      next: r => { this.toast.success(r.message); this.router.navigate(['/job-cards'], { replaceUrl: true }); },
      error: e => this.toast.fromError(e),
    });
  }

  print() {
    const j = this.jc(); if (!j) return;
    const go = () => window.open(`/job-cards/${j.job_card_id}/print`, '_blank');
    if (this.dirty() && this.editable()) this.save(go); else go();
  }

  kva(v?: number | string | null) { return v === null || v === undefined || v === '' ? '—' : `${+v} kVA`; }
}
