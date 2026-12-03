import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  AppNotification, Customer, Dashboard, Employee, Enquiry, Generator, GeneratorPage, HistoryEntry, Paged, Reminder, Report, Task,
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
  download(path: 'reports/export' | 'enquiries/export' | 'generators/export', q: Query, fallbackName: string) {
    return this.http.get(`${this.base}/${path}`, { params: this.params(q), responseType: 'blob', observe: 'response' });
  }
}
