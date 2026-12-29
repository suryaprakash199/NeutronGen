import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AppNotification, ScheduleEvent, ServiceStatus, SystemStatus, Contract, ContractPage, UpcomingVisit, Customer, DailyUpdate, DailyUpdatePage, Dashboard, Employee, EmployeeProfile, Enquiry, Generator, GeneratorPage,
  Quotation, QuotationPage, QuotationSettings, DeliveryNote, DeliveryNotePage, DnEnquiryOption, HistoryEntry, JobCard, JobCardPage, JobCardPhoto, JobCardTemplate, Paged, Reminder, Report, Site, Task,
} from './models';

type Query = Record<string, string | number | boolean | null | undefined>;

/** Thin typed wrapper around every PHP API endpoint. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  readonly base = environment.apiUrl;

  private params(q: Query = {}): HttpParams {
    let p = new HttpParams();
    Object.entries(q).forEach(([k, v]) => {
      if (v !== null && v !== undefined && v !== '' && v !== false) p = p.set(k, String(v));
    });
    return p;
  }

  // Dashboard
  dashboard(): Observable<Dashboard> { return this.http.get<Dashboard>(`${this.base}/dashboard`); }

  // Employees
  employees(activeOnly = false) { return this.http.get<Employee[]>(`${this.base}/employees`, { params: this.params({ active: activeOnly }) }); }
  createEmployee(body: Partial<Employee> & { password: string }) { return this.http.post<Employee>(`${this.base}/employees`, body); }
  updateEmployee(id: number, body: Partial<Employee> & { password?: string }) { return this.http.put<Employee>(`${this.base}/employees/${id}`, body); }

  // Customers
  customers(q: Query) { return this.http.get<Paged<Customer>>(`${this.base}/customers`, { params: this.params(q) }); }
  customer(id: number) { return this.http.get<Customer>(`${this.base}/customers/${id}`); }
  lookupCustomer(phone: string) { return this.http.get<Customer | null>(`${this.base}/customers/lookup`, { params: this.params({ phone }) }); }
  createCustomer(body: Partial<Customer>) { return this.http.post<Customer>(`${this.base}/customers`, body); }
  updateCustomer(id: number, body: Partial<Customer>) { return this.http.put<Customer>(`${this.base}/customers/${id}`, body); }

  // Sites
  sites(q: Query) { return this.http.get<Site[]>(`${this.base}/sites`, { params: this.params(q) }); }
  site(id: number) { return this.http.get<Site>(`${this.base}/sites/${id}`); }
  createSite(body: Partial<Site>) { return this.http.post<Site>(`${this.base}/sites`, body); }
  updateSite(id: number, body: Partial<Site>) { return this.http.put<Site>(`${this.base}/sites/${id}`, body); }
  deleteSite(id: number) { return this.http.delete<{ message: string }>(`${this.base}/sites/${id}`); }

  // Job cards
  // E-mail documents (PDF made in the browser)
  emailInfo(docType: string, docId: number) {
    return this.http.get<any>(`${this.base}/documents/email-info`, { params: this.params({ doc_type: docType, doc_id: docId }) });
  }
  emailDocument(f: { doc_type: string; doc_id: number; to: string; cc: string; copy_me: boolean; subject: string; message: string }, pdf: Blob, fileName: string) {
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, typeof v === 'boolean' ? (v ? '1' : '') : String(v)));
    fd.append('pdf', pdf, fileName);
    return this.http.post<{ message: string }>(`${this.base}/documents/email`, fd);
  }

  // Quotations
  quotations(q: Query) { return this.http.get<QuotationPage>(`${this.base}/quotations`, { params: this.params(q) }); }
  quotation(id: number) { return this.http.get<Quotation>(`${this.base}/quotations/${id}`); }
  createQuotation(body: Record<string, unknown>) { return this.http.post<Quotation>(`${this.base}/quotations`, body); }
  saveQuotation(id: number, body: Record<string, unknown>) { return this.http.put<Quotation>(`${this.base}/quotations/${id}`, body); }
  quotationStatus(id: number, status: string, note = '') { return this.http.post<Quotation>(`${this.base}/quotations/${id}/status`, { status, note }); }
  reviseQuotation(id: number) { return this.http.post<Quotation>(`${this.base}/quotations/${id}/revise`, {}); }
  duplicateQuotation(id: number) { return this.http.post<Quotation>(`${this.base}/quotations/${id}/duplicate`, {}); }
  deleteQuotation(id: number) { return this.http.delete<{ message: string }>(`${this.base}/quotations/${id}`); }
  // Schedule calendar
  systemStatus() { return this.http.get<SystemStatus>(`${this.base}/system/status`); }
  runMigrations() { return this.http.post<{ applied: string[]; log: string[]; pending: string[] }>(`${this.base}/system/migrate`, {}); }

  serviceStatus() { return this.http.get<ServiceStatus>(`${this.base}/service-status`); }

  schedule(from: string, to: string, types = 'visit,followup,task') {
    return this.http.get<{ from: string; to: string; events: ScheduleEvent[] }>(`${this.base}/schedule`, { params: this.params({ from, to, types }) });
  }

  // Annual service contracts
  contracts(q: Query) { return this.http.get<ContractPage>(`${this.base}/contracts`, { params: this.params(q) }); }
  contract(id: number) { return this.http.get<Contract>(`${this.base}/contracts/${id}`); }
  contractVisitsDue(days = 30) { return this.http.get<UpcomingVisit[]>(`${this.base}/contracts/visits`, { params: this.params({ days }) }); }
  createContract(body: Record<string, unknown>) { return this.http.post<Contract>(`${this.base}/contracts`, body); }
  saveContract(id: number, body: Record<string, unknown>) { return this.http.put<Contract>(`${this.base}/contracts/${id}`, body); }
  renewContract(id: number, body: Record<string, unknown>) { return this.http.post<Contract>(`${this.base}/contracts/${id}/renew`, body); }
  cancelContract(id: number, reason: string) { return this.http.post<Contract>(`${this.base}/contracts/${id}/cancel`, { reason }); }
  deleteContract(id: number) { return this.http.delete<{ message: string }>(`${this.base}/contracts/${id}`); }
  uploadContractDocument(id: number, file: File) {
    const f = new FormData(); f.append('file', file, file.name);
    return this.http.post<Contract>(`${this.base}/contracts/${id}/document`, f);
  }
  deleteContractDocument(id: number) { return this.http.delete<Contract>(`${this.base}/contracts/${id}/document`); }
  contractDocumentUrl(id: number, token: string | null) { return `${this.base}/contracts/${id}/document?token=${token ?? ''}`; }
  createVisitJobs(visitId: number) { return this.http.post<Contract>(`${this.base}/contract-visits/${visitId}/create-jobs`, {}); }
  setVisitStatus(visitId: number, body: { status: string; done_date?: string; notes?: string }) { return this.http.post<Contract>(`${this.base}/contract-visits/${visitId}/status`, body); }
  saveBilling(billingId: number, body: Record<string, unknown>) { return this.http.put<Contract>(`${this.base}/contract-billings/${billingId}`, body); }

  quotationSettings() { return this.http.get<QuotationSettings>(`${this.base}/settings/quotations`); }
  saveQuotationSettings(body: Record<string, unknown>) { return this.http.put<QuotationSettings>(`${this.base}/settings/quotations`, body); }
  uploadQuotationImage(kind: 'signature' | 'stamp', file: Blob) {
    const fd = new FormData(); fd.append('photo', file, kind + '.png');
    return this.http.post<QuotationSettings>(`${this.base}/settings/quotations/${kind}`, fd);
  }
  deleteQuotationImage(kind: 'signature' | 'stamp') { return this.http.delete<QuotationSettings>(`${this.base}/settings/quotations/${kind}`); }
  quotationImageUrl(kind: 'signature' | 'stamp', token: string | null, v = '') { return `${this.base}/settings/quotations/${kind}?token=${token ?? ''}${v ? '&v=' + v : ''}`; }

  // Delivery notes
  deliveryNotes(q: Query) { return this.http.get<DeliveryNotePage>(`${this.base}/delivery-notes`, { params: this.params(q) }); }
  deliveryNote(id: number) { return this.http.get<DeliveryNote>(`${this.base}/delivery-notes/${id}`); }
  dnEnquiryOptions(search = '') { return this.http.get<DnEnquiryOption[]>(`${this.base}/delivery-notes/enquiry-options`, { params: this.params({ search }) }); }
  createDeliveryNote(body: Record<string, unknown>) { return this.http.post<DeliveryNote>(`${this.base}/delivery-notes`, body); }
  saveDeliveryNote(id: number, body: Record<string, unknown>) { return this.http.put<DeliveryNote>(`${this.base}/delivery-notes/${id}`, body); }
  deliverDeliveryNote(id: number) { return this.http.post<DeliveryNote>(`${this.base}/delivery-notes/${id}/deliver`, {}); }
  reopenDeliveryNote(id: number) { return this.http.post<DeliveryNote>(`${this.base}/delivery-notes/${id}/reopen`, {}); }
  deleteDeliveryNote(id: number) { return this.http.delete<{ message: string }>(`${this.base}/delivery-notes/${id}`); }
  uploadDnStamp(id: number, file: Blob) {
    const fd = new FormData(); fd.append('photo', file, 'stamp.jpg');
    return this.http.post<DeliveryNote>(`${this.base}/delivery-notes/${id}/stamp`, fd);
  }
  deleteDnStamp(id: number) { return this.http.delete<DeliveryNote>(`${this.base}/delivery-notes/${id}/stamp`); }
  dnStampUrl(id: number, token: string | null, v = '') { return `${this.base}/delivery-notes/${id}/stamp?token=${token ?? ''}${v ? '&v=' + v : ''}`; }

  jobCardTemplate() { return this.http.get<JobCardTemplate>(`${this.base}/job-cards/template`); }
  jobCards(q: Query) { return this.http.get<JobCardPage>(`${this.base}/job-cards`, { params: this.params(q) }); }
  jobCard(id: number) { return this.http.get<JobCard>(`${this.base}/job-cards/${id}`); }
  createJobCard(body: Record<string, unknown>) { return this.http.post<JobCard>(`${this.base}/job-cards`, body); }
  saveJobCard(id: number, body: Record<string, unknown>) { return this.http.put<JobCard>(`${this.base}/job-cards/${id}`, body); }
  uploadJobCardPhoto(id: number, file: Blob, kind: 'Work' | 'Stamp', caption = '') {
    const fd = new FormData();
    fd.append('photo', file, 'photo.jpg');
    fd.append('kind', kind);
    fd.append('caption', caption);
    return this.http.post<JobCardPhoto>(`${this.base}/job-cards/${id}/photos`, fd);
  }
  deleteJobCardPhoto(id: number, photoId: number) { return this.http.delete(`${this.base}/job-cards/${id}/photos/${photoId}`); }
  completeJobCard(id: number) { return this.http.post<JobCard>(`${this.base}/job-cards/${id}/complete`, {}); }
  approveJobCard(id: number, notes = '') { return this.http.post<JobCard>(`${this.base}/job-cards/${id}/approve`, { notes }); }
  returnJobCard(id: number, notes: string) { return this.http.post<JobCard>(`${this.base}/job-cards/${id}/return`, { notes }); }
  deleteJobCard(id: number) { return this.http.delete<{ message: string }>(`${this.base}/job-cards/${id}`); }
  /** <img> URL for a protected photo (token in query string; images can't send headers). */
  jobCardPhotoUrl(photoId: number, token: string | null) { return `${this.base}/job-cards/photos/${photoId}?token=${token ?? ''}`; }

  // Daily work updates
  dailyUpdates(q: Query) { return this.http.get<DailyUpdatePage>(`${this.base}/daily-updates`, { params: this.params(q) }); }
  postDailyUpdate(body: Record<string, string>, photo?: Blob | null) {
    if (photo) {
      const fd = new FormData();
      Object.entries(body).forEach(([k, v]) => fd.append(k, v ?? ''));
      fd.append('photo', photo, 'photo.jpg');
      return this.http.post<DailyUpdate>(`${this.base}/daily-updates`, fd);
    }
    return this.http.post<DailyUpdate>(`${this.base}/daily-updates`, body);
  }
  deleteDailyUpdate(id: number) { return this.http.delete<{ message: string }>(`${this.base}/daily-updates/${id}`); }
  deleteCustomer(id: number) { return this.http.delete<{ message: string }>(`${this.base}/customers/${id}`); }
  editDailyUpdate(id: number, body: Record<string, string>) { return this.http.put<DailyUpdate>(`${this.base}/daily-updates/${id}`, body); }
  replyDailyUpdate(id: number, comment: string) { return this.http.post<DailyUpdate>(`${this.base}/daily-updates/${id}/replies`, { comment }); }
  dailyPhotoUrl(id: number, token: string | null) { return `${this.base}/daily-updates/photos/${id}?token=${token ?? ''}`; }
  employeeProfile(id: number) { return this.http.get<EmployeeProfile>(`${this.base}/employees/${id}/profile`); }

  // Customer generators
  generators(q: Query) { return this.http.get<GeneratorPage>(`${this.base}/generators`, { params: this.params(q) }); }
  generator(id: number) { return this.http.get<Generator>(`${this.base}/generators/${id}`); }
  createGenerator(body: Partial<Generator>) { return this.http.post<Generator>(`${this.base}/generators`, body); }
  updateGenerator(id: number, body: Partial<Generator>) { return this.http.put<Generator>(`${this.base}/generators/${id}`, body); }
  deleteGenerator(id: number) { return this.http.delete<{ message: string }>(`${this.base}/generators/${id}`); }

  // Enquiries
  enquiries(q: Query) { return this.http.get<Paged<Enquiry>>(`${this.base}/enquiries`, { params: this.params(q) }); }
  enquiry(id: number) { return this.http.get<Enquiry>(`${this.base}/enquiries/${id}`); }
  createEnquiry(body: unknown) { return this.http.post<Enquiry>(`${this.base}/enquiries`, body); }
  updateEnquiry(id: number, body: Partial<Enquiry>) { return this.http.put<Enquiry>(`${this.base}/enquiries/${id}`, body); }
  completeEnquiry(id: number, body: { work_performed: string; completion_notes?: string; actual_completion_date?: string }) {
    return this.http.post<Enquiry>(`${this.base}/enquiries/${id}/complete`, body);
  }
  closeEnquiry(id: number, notes = '', customer_rating: number | null = null, customer_feedback = '') {
    return this.http.post<Enquiry>(`${this.base}/enquiries/${id}/close`, { confirm: true, notes, customer_rating, customer_feedback });
  }
  approveEnquiry(id: number, body: Record<string, unknown>, file: File | null) {
    const f = new FormData();
    for (const [k, v] of Object.entries(body)) if (v !== null && v !== undefined && v !== '') f.append(k, String(v));
    if (file) f.append('file', file, file.name);
    return this.http.post<Enquiry>(`${this.base}/enquiries/${id}/approve`, f);
  }
  declineEnquiry(id: number, reason: string, follow_up_date: string) { return this.http.post<Enquiry>(`${this.base}/enquiries/${id}/decline`, { reason, follow_up_date }); }
  approvalFileUrl(id: number, token: string | null) { return `${this.base}/enquiries/${id}/approval-file?token=${token ?? ''}`; }
  reopenEnquiry(id: number, reason: string) { return this.http.post<Enquiry>(`${this.base}/enquiries/${id}/reopen`, { reason }); }
  deleteEnquiry(id: number, confirm_code: string) {
    return this.http.delete<{ message: string }>(`${this.base}/enquiries/${id}`, { body: { confirm_code } });
  }
  enquiryHistory(id: number) { return this.http.get<HistoryEntry[]>(`${this.base}/enquiries/${id}/history`); }

  // Tasks
  tasks(q: Query) { return this.http.get<Task[]>(`${this.base}/tasks`, { params: this.params(q) }); }
  createTask(body: Partial<Task>) { return this.http.post<Task>(`${this.base}/tasks`, body); }
  updateTask(id: number, body: Partial<Task>) { return this.http.put<Task>(`${this.base}/tasks/${id}`, body); }
  taskProgress(id: number, body: { progress?: number; status?: string; notes?: string; work_performed?: string }) {
    return this.http.patch<Task>(`${this.base}/tasks/${id}/progress`, body);
  }
  deleteTask(id: number) { return this.http.delete(`${this.base}/tasks/${id}`); }

  // Reminders
  reminders(q: Query) { return this.http.get<Reminder[]>(`${this.base}/reminders`, { params: this.params(q) }); }
  createReminder(body: Partial<Reminder>) { return this.http.post<Reminder>(`${this.base}/reminders`, body); }
  dismissReminder(id: number) { return this.http.patch(`${this.base}/reminders/${id}/dismiss`, {}); }

  // Notifications
  notifications(q: Query = {}) {
    return this.http.get<{ unread_count: number; data: AppNotification[] }>(`${this.base}/notifications`, { params: this.params(q) });
  }
  markRead(id: number) { return this.http.patch(`${this.base}/notifications/${id}/read`, {}); }
  markAllRead() { return this.http.patch(`${this.base}/notifications/read-all`, {}); }
  runReminderEngine() { return this.http.post<Record<string, number>>(`${this.base}/notifications/process`, {}); }

  // Reports
  report(q: Query) { return this.http.get<Report>(`${this.base}/reports`, { params: this.params(q) }); }

  /** Downloads an .xlsx from an export endpoint (auth header added by interceptor). */
  download(path: 'reports/export' | 'enquiries/export' | 'generators/export' | 'daily-updates/export', q: Query, fallbackName: string) {
    return this.http.get(`${this.base}/${path}`, { params: this.params(q), responseType: 'blob', observe: 'response' });
  }
}
