export type Role = 'Super Admin' | 'Admin' | 'Manager' | 'Employee';
export const ROLES: Role[] = ['Super Admin', 'Admin', 'Manager', 'Employee'];
export type Priority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type EnquiryStatus = 'Awaiting Approval' | 'Declined' | 'New' | 'Assigned' | 'In Progress' | 'Waiting for Customer' | 'Pending' | 'Completed' | 'Closed';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Overdue' | 'Cancelled';

export const CATEGORIES = [
  'Generator Sales', 'Maintenance', 'Repair', 'Spare Parts', 'Installation', 'Technical Support', 'Other',
] as const;
export const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];
export const ENQUIRY_STATUSES: EnquiryStatus[] = ['Awaiting Approval', 'Declined', 'New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Pending', 'Completed', 'Closed'];
export const EDITABLE_STATUSES: EnquiryStatus[] = ['New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Pending'];
/** No engineer, tasks, job cards or delivery notes until the customer approves */
export const WAITING_STATUSES: EnquiryStatus[] = ['Awaiting Approval', 'Declined'];
export const APPROVAL_METHODS = ['Phone call', 'Email', 'WhatsApp', 'LPO', 'In person', 'Other'] as const;

export interface User {
  employee_id: number;
  full_name: string;
  email: string;
  role: Role;
  department?: string;
}

export interface Employee extends User {
  phone?: string;
  is_active: number;
  open_tasks?: number;
  created_at: string;
}

export interface Customer {
  created_by?: number | null;
  customer_id: number;
  customer_type?: 'Private' | 'Company';
  customer_name: string;
  company_name?: string | null;
  kra_pin?: string | null;
  phone_number: string;
  payment_contact_name?: string | null;
  payment_contact_phone?: string | null;
  payment_location?: string | null;
  email?: string | null;
  location?: string | null;
  address?: string | null;
  created_at: string;
  enquiry_count?: number;
  last_enquiry_at?: string | null;
  enquiries?: Enquiry[];
  generators?: Generator[];
  sites?: Site[];
}

export interface Enquiry {
  approved_by_name?: string | null;
  approval_method?: string | null;
  approved_on?: string | null;
  lpo_number?: string | null;
  approval_note?: string | null;
  approval_file_name?: string | null;
  has_approval_file?: boolean;
  approval_recorded_by_name?: string | null;
  approval_recorded_at?: string | null;
  declined_reason?: string | null;
  declined_at?: string | null;
  created_by?: number | null;
  enquiry_id: number;
  enquiry_code: string;
  customer_id: number;
  site_id?: number | null;
  generator_id?: number | null;
  site_name?: string | null;
  generator_name?: string | null;
  generator_kva?: number | string | null;
  job_cards?: JobCardSummary[];
  delivery_notes?: DeliveryNoteSummary[];
  quotations?: QuotationSummary[];
  call_datetime: string;
  category: string;
  reason_for_call: string;
  description?: string | null;
  priority: Priority;
  assigned_employee_id?: number | null;
  assigned_employee?: string | null;
  status: EnquiryStatus;
  expected_completion_date?: string | null;
  follow_up_date?: string | null;
  notes?: string | null;
  work_performed?: string | null;
  completion_notes?: string | null;
  actual_completion_date?: string | null;
  completion_confirmed?: number;
  customer_rating?: number | null;
  customer_feedback?: string | null;
  closed_at?: string | null;
  customer_name: string;
  company_name?: string | null;
  phone_number: string;
  customer_email?: string | null;
  location?: string | null;
  task_count?: number;
  tasks_completed?: number;
  tasks_overdue?: number;
  tasks?: Task[];
  reminders?: Reminder[];
  history?: HistoryEntry[];
}

export interface Task {
  created_by?: number | null;
  task_id: number;
  enquiry_id: number;
  enquiry_code?: string;
  title: string;
  description?: string | null;
  assigned_employee_id?: number | null;
  assigned_employee?: string | null;
  priority: Priority;
  status: TaskStatus;
  progress: number;
  deadline: string;
  follow_up_at?: string | null;
  notes?: string | null;
  work_performed?: string | null;
  completed_at?: string | null;
  customer_name?: string;
  phone_number?: string;
  is_overdue?: number;
  hours_overdue?: number;
}

export interface Reminder {
  reminder_id: number;
  enquiry_id?: number | null;
  task_id?: number | null;
  employee_id: number;
  employee_name?: string;
  reminder_type: 'Follow-up' | 'Due Date' | 'Overdue' | 'Custom';
  remind_at: string;
  message: string;
  status: 'Scheduled' | 'Sent' | 'Dismissed';
  sent_at?: string | null;
  enquiry_code?: string | null;
  customer_name?: string | null;
  task_title?: string | null;
}

export interface AppNotification {
  notification_id: number;
  type: 'Assignment' | 'Reminder' | 'Due' | 'Overdue' | 'Follow-up' | 'Status' | 'System';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
  enquiry_id?: number | null;
  task_id?: number | null;
  enquiry_code?: string | null;
  link?: string | null;
}

export interface HistoryEntry {
  history_id: number;
  action: string;
  old_status?: string | null;
  new_status?: string | null;
  details?: string | null;
  changed_by_name?: string | null;
  changed_at: string;
}

export interface LabelValue { label: string; value: number; }

export interface Paged<T> { data: T[]; total: number; page: number; page_size: number; }

export interface Dashboard {
  summary: {
    total_enquiries: number; today_new: number; pending: number; in_progress_enquiries: number;
    completed: number; today_followups: number; in_progress_tasks: number; overdue_tasks: number;
    upcoming_reminders: number; total_customers: number;
    awaiting_approval?: number; declined?: number;
  };
  by_category: LabelValue[];
  by_status: LabelValue[];
  trend: { day: string; received: number; completed: number }[];
  recent_enquiries: Enquiry[];
  todays_followups: Enquiry[];
  upcoming_reminders: Reminder[];
  overdue_tasks: Task[];
  periods: Record<PeriodKey, { received: number; new_customers: number; completed: number; closed: number }>;
  trend_monthly: { month: string; received: number; completed: number }[];
  activities: Activity[];
  open_tasks: Task[];
  followups: Enquiry[];
  reviews: Review[];
  rating: { average: number | null; count: number };
}

export type PeriodKey = 'today' | 'week' | 'month' | 'last_month' | 'all';
export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: 'Today', week: 'This Week', month: 'This Month', last_month: 'Last Month', all: 'All Time',
};

export interface Activity {
  history_id: number;
  action: string;
  details?: string | null;
  new_status?: string | null;
  changed_at: string;
  enquiry_id: number;
  enquiry_code: string;
  customer_name: string;
  actor?: string | null;
}

export interface Review {
  enquiry_id: number;
  enquiry_code: string;
  customer_rating: number;
  customer_feedback?: string | null;
  closed_at: string;
  category: string;
  customer_name: string;
  company_name?: string | null;
  assigned_employee?: string | null;
}

export interface Report {
  period: 'daily' | 'weekly' | 'monthly';
  from: string;
  to: string;
  label: string;
  summary: Record<string, number>;
  by_category: LabelValue[];
  by_status: LabelValue[];
  by_priority: LabelValue[];
  by_employee: { label: string; assigned: number; completed: number; open_count: number }[];
  enquiries: Enquiry[];
}

export type GeneratorStatus = 'Active' | 'Standby' | 'Under Repair' | 'Decommissioned';
export const GENERATOR_STATUSES: GeneratorStatus[] = ['Active', 'Standby', 'Under Repair', 'Decommissioned'];

export interface Generator {
  created_by?: number | null;
  generator_id: number;
  customer_id: number;
  site_id?: number | null;
  site_name?: string | null;
  site_town?: string | null;
  site_address?: string | null;
  year_of_manufacture?: number | null;
  job_card_count?: number;
  generator_name: string;
  brand?: string | null;
  model?: string | null;
  kva_rating?: number | string | null;
  serial_number?: string | null;
  engine_model?: string | null;
  filters?: GeneratorFilter[];
  /** "Air ×4 · Oil ×6 · Fuel ×2" */
  filters_summary?: string;
  oil_capacity_litres?: number | string | null;
  coolant_capacity_litres?: number | string | null;
  fuel_tank_capacity_litres?: number | string | null;
  battery_spec?: string | null;
  site_location?: string | null;
  installation_date?: string | null;
  running_hours?: number | null;
  last_service_date?: string | null;
  next_service_date?: string | null;
  warranty_expiry?: string | null;
  status: GeneratorStatus;
  notes?: string | null;
  created_at?: string;
  customer_name?: string;
  company_name?: string | null;
  phone_number?: string;
  service_overdue?: number;
  service_due_soon?: number;
}

export interface GeneratorPage extends Paged<Generator> {
  stats: { total: number; active: number; under_repair: number; service_overdue: number; service_due_30: number };
  brands: string[];
}

export interface Site {
  created_by?: number | null;
  site_id: number;
  customer_id: number;
  site_name: string;
  address?: string | null;
  town?: string | null;
  maps_url?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  notes?: string | null;
  payment_contact_name?: string | null;
  payment_contact_phone?: string | null;
  payment_location?: string | null;
  generator_count?: number;
  generators?: Generator[];
  customer_name?: string;
  created_at?: string;
}

export type JobCardStatus = 'Open' | 'In Progress' | 'Completed' | 'Approved';
export const JOB_CARD_STATUSES: JobCardStatus[] = ['Open', 'In Progress', 'Completed', 'Approved'];
export type ChecklistValue = 'SAT' | 'UNSAT' | 'NA';

export interface JobCardSummary {
  job_card_id: number;
  job_no: string;
  job_date: string;
  visit_type: string;
  status: JobCardStatus;
  generator_name?: string;
  assigned_employee?: string | null;
}

export interface JobCardPhoto {
  photo_id: number;
  kind: 'Work' | 'Stamp';
  caption?: string | null;
  width?: number;
  height?: number;
  size_bytes?: number;
  created_at: string;
  uploaded_by_name?: string | null;
}

export interface JobCard extends JobCardSummary {
  contract?: { contract_id: number; contract_no: string; visit_no: number; visit_count: number | string; planned_date: string } | null;
  generator_id: number;
  site_id?: number | null;
  customer_id: number;
  enquiry_id?: number | null;
  task_id?: number | null;
  assigned_employee_id?: number | null;
  customer_complaint?: string | null;
  readings: Record<string, number>;
  checklist: Record<string, ChecklistValue>;
  hours_run?: number | null;
  next_service_hours?: number | null;
  next_service_date?: string | null;
  work_done?: string | null;
  technical_comments?: string | null;
  customer_comments?: string | null;
  customer_contact_name?: string | null;
  customer_contact_phone?: string | null;
  customer_signature?: string | null;
  engineer_signature?: string | null;
  completed_at?: string | null;
  approved_at?: string | null;
  approved_by_name?: string | null;
  review_notes?: string | null;
  created_by?: number | null;
  created_by_name?: string | null;
  created_at?: string;
  photo_count?: number;
  photos?: JobCardPhoto[];
  // denormalised details
  brand?: string | null; model?: string | null; kva_rating?: number | string | null; serial_number?: string | null;
  engine_model?: string | null; year_of_manufacture?: number | null;
  filters?: GeneratorFilter[];
  generator_running_hours?: number | null;
  customer_name?: string; company_name?: string | null; customer_phone?: string; customer_address?: string | null; customer_email?: string | null;
  site_name?: string | null; site_address?: string | null; site_town?: string | null; site_contact?: string | null; site_phone?: string | null;
  enquiry_code?: string | null; task_title?: string | null;
}

export interface JobCardTemplate {
  visit_types: string[];
  checklist_required_for: string[];
  max_work_photos: number;
  checklist: { key: string; title: string; items: { key: string; label: string }[] }[];
}

export interface JobCardPage extends Paged<JobCard> { counts: LabelValue[]; }

export interface DailyReply {
  reply_id: number;
  update_id: number;
  employee_id: number;
  full_name: string;
  role: Role;
  comment: string;
  created_at: string;
}

export interface DailyUpdate {
  can_delete?: boolean;
  update_id: number;
  employee_id: number;
  employee_name: string;
  department?: string | null;
  work_date: string;
  sites_visited?: string | null;
  work_done: string;
  issues?: string | null;
  plan_tomorrow?: string | null;
  has_photo: number;
  created_at: string;
  updated_at?: string | null;
  replies: DailyReply[];
  can_edit: boolean;
  can_reply: boolean;
}

export interface DailyUpdatePage extends Paged<DailyUpdate> { posted_today: number; }

export interface EmployeeProfile extends Employee {
  stats: {
    updates_this_month: number; days_reported_this_month: number; updates_today: number;
    job_cards_open: number; job_cards_awaiting_approval: number; job_cards_done_this_month: number;
    tasks_open: number; tasks_overdue: number;
  };
  last_update_at?: string | null;
}

// ---------------- Delivery notes ----------------
export type DeliveryNoteStatus = 'Draft' | 'Delivered';

export interface DeliveryNoteItem {
  item_id?: number;
  line_no?: number;
  description: string;
  part_number?: string | null;
  quantity: number | string;
  unit: string;
  remarks?: string | null;
}

export interface DeliveryNoteSummary {
  dn_id: number;
  dn_no: string;
  dn_date: string;
  status: DeliveryNoteStatus;
  received_by_name?: string | null;
  delivered_by?: number | null;
  created_by?: number | null;
  delivered_by_name?: string | null;
  item_count?: number;
}

export interface DeliveryNote extends DeliveryNoteSummary {
  enquiry_id: number;
  enquiry_code: string;
  enquiry_category?: string;
  reason_for_call?: string;
  job_card_id?: number | null;
  job_no?: string | null;
  customer_id: number;
  customer_type?: 'Private' | 'Company';
  customer_name: string;
  company_name?: string | null;
  kra_pin?: string | null;
  customer_phone?: string;
  customer_address?: string | null;
  customer_location?: string | null;
  site_id?: number | null;
  site_name?: string | null;
  site_address?: string | null;
  site_town?: string | null;
  generator_id?: number | null;
  generator_name?: string | null;
  brand?: string | null;
  model?: string | null;
  kva_rating?: number | string | null;
  serial_number?: string | null;
  vehicle_no?: string | null;
  received_by_phone?: string | null;
  notes?: string | null;
  customer_signature?: string | null;
  employee_signature?: string | null;
  has_stamp?: boolean;
  delivered_at?: string | null;
  created_by_name?: string | null;
  created_at?: string;
  items?: DeliveryNoteItem[];
  suggestions?: DnSuggestion[];
}

export interface DeliveryNotePage extends Paged<DeliveryNote> { counts: LabelValue[]; }

export interface DnEnquiryOption {
  enquiry_id: number;
  enquiry_code: string;
  category: string;
  reason_for_call: string;
  status: string;
  customer_id: number;
  customer_name: string;
  company_name?: string | null;
  customer_type?: 'Private' | 'Company';
  site_id?: number | null;
  site_name?: string | null;
  generator_id?: number | null;
  generator_name?: string | null;
}

// ---------------- Quotations ----------------
export type QuotationStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Superseded';

export interface QuotationItem {
  item_id?: number;
  line_no?: number;
  description: string;
  quantity: number | string | null;
  unit: string | null;
  unit_price: number | string;
  line_total?: number | string;
}

export interface QuotationSummary {
  quotation_id: number;
  quote_no: string;
  revision: number;
  quote_date: string;
  subject: string;
  currency: 'KES' | 'USD';
  vat_mode: 'Excluded' | 'Added';
  total: number | string;
  status: QuotationStatus;
  created_by?: number | null;
}

export interface Quotation extends QuotationSummary {
  quote_year: number;
  quote_seq: number;
  parent_id?: number | null;
  enquiry_id: number;
  enquiry_code: string;
  enquiry_category?: string;
  job_card_id?: number | null;
  job_no?: string | null;
  customer_id: number;
  customer_type?: 'Private' | 'Company';
  customer_name: string;
  company_name?: string | null;
  kra_pin?: string | null;
  site_name?: string | null;
  generator_name?: string | null;
  vat_rate: number | string;
  to_block?: string | null;
  attn_name?: string | null;
  attn_email?: string | null;
  attn_phone?: string | null;
  salutation: string;
  notes_title: string;
  notes?: string | null;
  delivery?: string | null;
  payment_terms?: string | null;
  validity?: string | null;
  exclusions?: string | null;
  closing?: string | null;
  signatory_name?: string | null;
  signatory_title?: string | null;
  subtotal: number | string;
  vat_amount: number | string;
  sent_at?: string | null;
  decided_at?: string | null;
  decision_note?: string | null;
  created_by_name?: string | null;
  items?: QuotationItem[];
  versions?: { quotation_id: number; quote_no: string; revision: number; status: QuotationStatus; quote_date: string; total: number | string }[];
  has_signature?: boolean;
  has_stamp?: boolean;
}

export interface QuotationPage extends Paged<Quotation> { counts: LabelValue[]; }

export interface QuotationSettings {
  quote_signatory_name: string;
  quote_signatory_title: string;
  quote_closing: string;
  quote_payment_terms: string;
  quote_delivery: string;
  quote_validity: string;
  quote_exclusions: string;
  quote_start_seq: string;
  has_signature: boolean;
  has_stamp: boolean;
  next_number: string;
}

// ---- Annual service contracts ----
export type ContractState = 'Upcoming' | 'Active' | 'Expiring' | 'Expired' | 'Renewed' | 'Cancelled';
export interface ContractSummary {
  contract_id: number;
  contract_no: string;
  contract_seq: number;
  contract_year: number;
  customer_id: number;
  customer: string;
  customer_name: string;
  company_name?: string | null;
  customer_phone?: string;
  title: string;
  start_date: string;
  end_date: string;
  interval_months: number;
  lead_days: number;
  currency: 'KES' | 'USD';
  contract_value: number | string;
  vat_mode: 'Excluded' | 'Included';
  billing_cycle: 'Yearly' | 'Half-yearly' | 'Quarterly' | 'Monthly';
  status: 'Active' | 'Cancelled' | 'Renewed';
  state: ContractState;
  default_employee_id?: number | null;
  default_employee_name?: string | null;
  notes?: string | null;
  document_name?: string | null;
  generator_id: number;
  generator_name: string;
  generator_status?: string;
  brand?: string | null;
  model?: string | null;
  kva_rating?: number | string | null;
  serial_number?: string | null;
  site_name?: string | null;
  visit_count: number | string;
  visits_done: number | string;
  next_visit?: string | null;
  overdue_visits: number | string;
  renewed_from_id?: number | null;
  renewed_from_no?: string | null;
  renewed_to_id?: number | null;
  renewed_to_no?: string | null;
  created_by_name?: string | null;
  created_at: string;
}
export interface ContractVisitJob { job_card_id: number; job_no: string; status: string; job_date: string; generator_name: string; engineer?: string | null; }
export interface ContractVisit {
  after_end?: number | string;
  visit_id: number; visit_no: number; planned_date: string; status: 'Planned' | 'Scheduled' | 'Done' | 'Skipped';
  enquiry_id?: number | null; enquiry_code?: string | null; done_date?: string | null; notes?: string | null; overdue: number | string;
  job_cards: ContractVisitJob[];
}
export interface ContractBilling {
  billing_id: number; bill_no: number; due_date: string; amount: number | string; status: 'Due' | 'Invoiced' | 'Paid';
  invoice_ref?: string | null; invoiced_at?: string | null; paid_at?: string | null;
}
export interface Contract extends ContractSummary {
  visits: ContractVisit[];
  billings: ContractBilling[];
  has_document: boolean;
}
export interface ContractPage extends Paged<ContractSummary> { counts: { label: string; value: number | string }[]; }
export interface UpcomingVisit {
  visit_id: number; visit_no: number; planned_date: string; status: string; enquiry_id?: number | null;
  contract_id: number; contract_no: string; customer: string; generator_name?: string | null; visit_count: number | string; overdue: number | string;
}

// ---- Schedule calendar ----
export interface ScheduleEvent {
  type: 'visit' | 'followup' | 'task';
  id: number;
  date: string;
  time: string | null;
  title: string;
  sub: string;
  state: 'planned' | 'scheduled' | 'done' | 'overdue';
  link: string;
}

// ---- Generator filters ----
export const FILTER_TYPES = ['Air', 'Oil', 'Bypass oil', 'Fuel', 'Fuel/water separator', 'Coolant', 'Crankcase breather', 'Other'] as const;
export interface GeneratorFilter {
  filter_id?: number;
  filter_type: typeof FILTER_TYPES[number] | '';
  other_name?: string | null;
  part_no: string;
  equivalents: string[];
  quantity: number;
  /** "Air filter", "Hydraulic filter" */
  label?: string;
}

export interface DnSuggestion { description: string; part_number: string; unit: string; quantity?: number; remarks?: string | null; }

/** Service status overview (GET /service-status) */
export interface ServiceStage { key: string; label: string; status: EnquiryStatus; count: number; late: number; }
export interface ServiceStatusRow {
  enquiry_id: number; enquiry_code: string; status: EnquiryStatus; stage: string; category: string; priority: string;
  reason_for_call: string | null; follow_up_date: string | null; customer: string; phone_number: string | null;
  engineer: string | null; stage_since: string; days: number;
}
export interface ServiceStatus { stages: ServiceStage[]; rows: ServiceStatusRow[]; late_days: number; scope: 'all' | 'mine'; }

/** Super Admin system update (GET /system/status) */
export interface SystemStatus {
  version: { commit: string; built_at: string | null; message: string | null };
  pending: string[]; ignored: string[]; applied: number; php: string;
}
