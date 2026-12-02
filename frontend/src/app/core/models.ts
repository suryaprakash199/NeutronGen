export type Role = 'Admin' | 'Manager' | 'Staff';
export type Priority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type EnquiryStatus = 'New' | 'Assigned' | 'In Progress' | 'Waiting for Customer' | 'Pending' | 'Completed' | 'Closed';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Overdue' | 'Cancelled';

export const CATEGORIES = [
  'Generator Sales', 'Maintenance', 'Repair', 'Spare Parts', 'Installation', 'Technical Support', 'Other',
] as const;
export const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Urgent'];
export const ENQUIRY_STATUSES: EnquiryStatus[] = ['New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Pending', 'Completed', 'Closed'];
export const EDITABLE_STATUSES: EnquiryStatus[] = ['New', 'Assigned', 'In Progress', 'Waiting for Customer', 'Pending'];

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
  customer_id: number;
  customer_name: string;
  company_name?: string | null;
  phone_number: string;
  email?: string | null;
  location?: string | null;
  address?: string | null;
  created_at: string;
  enquiry_count?: number;
  last_enquiry_at?: string | null;
  enquiries?: Enquiry[];
}

export interface Enquiry {
  enquiry_id: number;
  enquiry_code: string;
  customer_id: number;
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
  };
  by_category: LabelValue[];
  by_status: LabelValue[];
  trend: { day: string; received: number; completed: number }[];
  recent_enquiries: Enquiry[];
  todays_followups: Enquiry[];
  upcoming_reminders: Reminder[];
  overdue_tasks: Task[];
  my_tasks: Task[];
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
