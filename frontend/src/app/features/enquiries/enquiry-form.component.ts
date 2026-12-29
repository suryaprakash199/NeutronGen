import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CUSTOMER_TYPES, CustomerModel, blankCustomer, normaliseKra, validateCustomer } from '../../core/customer-rules';
import { toLocalInput, todayISO } from '../../core/download';
import { CATEGORIES, Customer, Employee, Generator, PRIORITIES, Site } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

/**
 * "New call" workflow:
 *  1. Find existing customer (by name/phone) or register a new one (duplicate-checked by phone)
 *  2. Record reason & category, priority, assignee, expected completion
 *  3. Optional follow-up reminder + first task
 */
@Component({
  selector: 'app-enquiry-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, IconComponent],
  templateUrl: './enquiry-form.component.html',
  styleUrl: './enquiry-form.component.scss',
})
export class EnquiryFormComponent implements OnInit {
  private api = inject(ApiService);
  private toast = inject(ToastService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  protected categories = CATEGORIES;
  protected priorities = PRIORITIES;
  protected employees = signal<Employee[]>([]);

  // Step 1 — customer
  protected mode = signal<'existing' | 'new'>('existing');
  protected customerSearch = '';
  protected results = signal<Customer[]>([]);
  protected selected = signal<Customer | null>(null);
  protected phoneMatch = signal<Customer | null>(null);
  protected customer: CustomerModel = blankCustomer();
  protected customerTypes = CUSTOMER_TYPES;
  protected kra = normaliseKra;
  private search$ = new Subject<string>();
  private phone$ = new Subject<string>();

  // Step 2 — enquiry
  protected e = {
    call_datetime: toLocalInput(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString()),
    category: '', reason_for_call: '', description: '', priority: 'Medium',
    assigned_employee_id: '' as string | number, expected_completion_date: todayISO(3), follow_up_date: '', notes: '',
  };
  // Approval: work is assigned only after the customer approves
  protected approvedOnCall = signal(false);
  protected approvedBy = '';
  // Step 3 — first task
  protected addTask = signal(true);
  protected task = { title: '', description: '', deadline: '' };

  protected errors = signal<Record<string, string>>({});
  protected saving = signal(false);

  ngOnInit() {
    this.api.employees(true).subscribe(e => this.employees.set(e));
    this.search$.pipe(debounceTime(250), distinctUntilChanged(),
      switchMap(q => (q.trim().length >= 2 ? this.api.customers({ search: q, page_size: 8 }) : of({ data: [] as Customer[] }))),
    ).subscribe(r => this.results.set(r.data));
    this.phone$.pipe(debounceTime(350), distinctUntilChanged(),
      switchMap(p => (p.replace(/\D/g, '').length >= 7 ? this.api.lookupCustomer(p) : of(null))),
    ).subscribe(c => this.phoneMatch.set(c));

    const cid = Number(this.route.snapshot.queryParamMap.get('customer'));
    const gid = Number(this.route.snapshot.queryParamMap.get('generator'));
    if (cid) this.api.customer(cid).subscribe(c => { this.selected.set(c); this.applyCustomerDetails(c, gid || null); });
  }

  onSearch(q: string) { this.search$.next(q); }
  onPhone(p: string) { this.phone$.next(p); }

  // ---- site & generator (optional) ----
  protected sites = signal<Site[]>([]);
  protected generators = signal<Generator[]>([]);
  protected siteId: number | null = null;
  protected generatorId: number | null = null;
  protected siteFilter = signal<number | null>(null);
  protected genPick = signal<number | null>(null);
  protected siteGenerators = computed(() => this.generators().filter(g => !this.siteFilter() || g.site_id === this.siteFilter()));
  protected chosenGenerator = computed(() => this.generators().find(g => g.generator_id === this.genPick()) ?? null);

  private applyCustomerDetails(c: Customer, generatorId: number | null = null) {
    this.sites.set(c.sites ?? []);
    this.generators.set(c.generators ?? []);
    this.siteId = null; this.generatorId = null; this.siteFilter.set(null); this.genPick.set(null);
    if (generatorId) { this.generatorId = generatorId; this.onGenerator(); }
  }
  onSite() {
    this.siteFilter.set(this.siteId);
    if (this.generatorId && this.chosenGenerator()?.site_id !== this.siteId) { this.generatorId = null; this.genPick.set(null); }
  }
  onGenerator() {
    this.genPick.set(this.generatorId);
    const g = this.chosenGenerator();
    if (g?.site_id) { this.siteId = g.site_id; this.siteFilter.set(g.site_id); }
  }

  pick(c: Customer) {
    this.selected.set(c);
    this.api.customer(c.customer_id).subscribe(full => this.applyCustomerDetails(full));
    this.results.set([]);
    this.customerSearch = '';
    this.phoneMatch.set(null);
    this.clearError('customer_id');
  }

  useMatch() {
    const m = this.phoneMatch();
    if (m) { this.mode.set('existing'); this.pick(m); this.toast.info(`Using existing customer ${m.customer_name}`); }
  }

  setMode(m: 'existing' | 'new') {
    this.mode.set(m);
    if (m === 'new') {
      // Pre-fill from search text (phone or name)
      const s = this.customerSearch.trim();
      if (s && /^[+\d\s()-]{6,}$/.test(s)) { this.customer.phone_number = s; this.onPhone(s); }
      else if (s) this.customer.customer_name = s;
      this.selected.set(null);
    }
  }

  clearError(k: string) {
    if (this.errors()[k]) { const x = { ...this.errors() }; delete x[k]; this.errors.set(x); }
  }

  private validate(): boolean {
    const err: Record<string, string> = {};
    if (this.mode() === 'existing' && !this.selected()) err['customer_id'] = 'Select a customer or register a new one';
    if (this.mode() === 'new') {
      Object.assign(err, validateCustomer(this.customer));
    }
    if (!this.e.category) err['category'] = 'Choose a category';
    if (!this.e.reason_for_call.trim()) err['reason_for_call'] = 'Reason for call is required';
    if (this.e.follow_up_date && new Date(this.e.follow_up_date) < new Date(Date.now() - 60000)) err['follow_up_date'] = 'Follow-up must be in the future';
    if (this.approvedOnCall() && this.addTask() && this.task.title.trim() && !this.task.deadline) err['task_deadline'] = 'Set a deadline for the task';
    this.errors.set(err);
    return Object.keys(err).length === 0;
  }

  toggleApproved() {
    this.approvedOnCall.set(!this.approvedOnCall());
    if (!this.approvedOnCall()) this.e.assigned_employee_id = '';
    this.clearError('assigned_employee_id');
  }

  save() {
    if (!this.validate()) { this.toast.error('Please correct the highlighted fields'); return; }
    this.saving.set(true);
    const body: Record<string, unknown> = {
      ...this.e,
      assigned_employee_id: this.approvedOnCall() && this.e.assigned_employee_id ? Number(this.e.assigned_employee_id) : null,
      approved_on_call: this.approvedOnCall(),
      approved_by_name: this.approvedOnCall() ? this.approvedBy.trim() : null,
      follow_up_date: this.e.follow_up_date || null,
      expected_completion_date: this.e.expected_completion_date || null,
    };
    if (this.mode() === 'existing') {
      body['customer_id'] = this.selected()!.customer_id;
      body['site_id'] = this.siteId;
      body['generator_id'] = this.generatorId;
    }
    else body['customer'] = this.customer;
    if (this.approvedOnCall() && this.addTask() && this.task.title.trim()) body['create_task'] = this.task;

    this.api.createEnquiry(body).subscribe({
      next: enq => {
        this.toast.success(enq.status === 'Awaiting Approval' ? `Enquiry ${enq.enquiry_code} created. It now waits for the customer's approval` : `Enquiry ${enq.enquiry_code} created`);
        this.router.navigate(['/enquiries', enq.enquiry_id], { replaceUrl: true });
      },
      error: err => {
        this.saving.set(false);
        const fe = this.toast.fromError(err, 'Could not save the enquiry');
        this.errors.set(fe);
      },
    });
  }
}
