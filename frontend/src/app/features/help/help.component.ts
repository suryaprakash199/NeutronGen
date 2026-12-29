import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon.component';

/** In-app guide to the enquiry workflow and status rules. */
@Component({
  selector: 'app-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IconComponent],
  template: `
    <div class="page-head"><div><h1>Help &amp; Workflow</h1><p>How an incoming call moves through NeutronGen.</p></div>
      <a class="btn primary" routerLink="/enquiries/new"><app-icon name="phone" [size]="16" /> Log a call now</a></div>

    <ol class="steps">
      @for (s of steps; track s.t; let i = $index) {
        <li class="card"><span class="n">{{ i + 1 }}</span><div><h3>{{ s.t }}</h3><p>{{ s.d }}</p></div></li>
      }
    </ol>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-head"><h3>Enquiry statuses</h3></div>
        <ul class="kv">
          <li><span class="badge s-awaiting-approval">Awaiting Approval</span> Just logged; waiting for the customer to approve the work. A manager presses <b>Record approval</b> (who, how, date, LPO) and then assigns the engineer. Tick <b>Customer already approved on this call</b> on the new enquiry form to skip this.</li>
          <li><span class="badge s-declined">Declined</span> The customer said no for now; stays open with a follow-up call reminder. Record the approval later if they agree.</li>
          <li><span class="badge s-new">New</span> Approved, nobody assigned yet</li>
          <li><span class="badge s-assigned">Assigned</span> An employee owns it</li>
          <li><span class="badge s-in-progress">In Progress</span> Tasks are being worked on</li>
          <li><span class="badge s-waiting-for-customer">Waiting for Customer</span> Waiting on a reply, payment or access</li>
          <li><span class="badge s-pending">Pending</span> On hold (parts, approval…)</li>
          <li><span class="badge s-completed">Completed</span> Work done, waiting for confirmation</li>
          <li><span class="badge s-closed">Closed</span> Confirmed and closed (managers can reopen)</li>
        </ul>
      </div>
      <div class="card">
        <div class="card-head"><h3>Rules worth knowing</h3></div>
        <ul class="rules">
          <li><app-icon name="alert" [size]="16" /> Tasks that miss their deadline become <b>Overdue</b>. They are never closed automatically; the assignee and managers are notified.</li>
          <li><app-icon name="tasks" [size]="16" /> An enquiry can only be completed after all its tasks are completed or cancelled.</li>
          <li><app-icon name="lock" [size]="16" /> Closing needs an explicit completion confirmation. You can add the customer's rating and feedback.</li>
          <li><app-icon name="users" [size]="16" /> Customers are matched by phone number (local or +254 format) so the same customer is never registered twice.</li>
          <li><app-icon name="alarm" [size]="16" /> Follow-up reminders fire at the follow-up time; task reminders fire 2 hours before the deadline.</li>
          <li><app-icon name="download" [size]="16" /> Enquiry lists and daily / weekly / monthly reports export to Excel.</li>
          <li><app-icon name="users" [size]="16" /> <b>Employees</b> see Dashboard, Generators, Job Cards, Daily Work, Notifications and My work. They update their tasks from <b>My work</b>.</li>
          <li><app-icon name="lock" [size]="16" /> <b>Permissions:</b> you can edit only the records you created (and the work assigned to you). Only the <b>Super Admin</b> can delete, and can edit everyone's data.</li>
          <li><app-icon name="mapPin" [size]="16" /> A customer can have several <b>sites</b>; every generator belongs to one site.</li>
          <li><app-icon name="clipboard" [size]="16" /> A <b>job card</b> can only be marked completed with the work done, at least one photo, the engineer's signature and the customer's signature or stamp photo. Service and Maintenance visits also need the full checklist. A manager then approves it or returns it for correction.</li>
          <li><app-icon name="quote" [size]="16" /> <b>Quotations</b> (managers): create from the enquiry or job card. Use <b>Copy as new</b> for another option, and <b>Revise</b> to change a sent quotation (R1, R2). Press <b>Email</b> to send it to the customer with the PDF attached (a draft is marked Sent first). Mark it Accepted or Rejected when the customer answers.</li>
          <li><app-icon name="chart" [size]="16" /> <b>Service Status</b>: how many services are awaiting approval, approved, assigned, in progress, waiting for the customer or pending. Click a card to see the list, longest waiting first; red means over 3 days in that stage. Engineers see their own work.</li>
          <li><app-icon name="calendar" [size]="16" /> <b>Schedule</b> (managers): a month calendar of contract services, follow-ups and task deadlines. Red means overdue; click an entry to open it.</li>
          <li><app-icon name="repeat" [size]="16" /> <b>Contracts</b> (managers): for customers with an annual service contract, add a contract for each generator (each with its own frequency, e.g. every 3 or 6 months). GenTrack creates the job cards a week before each visit, marks the visit done when the job cards are approved (the next visits then follow that date), and reminds you about overdue visits, invoices and renewal. Press <b>Renew</b> 30 days before the end: next year's first service follows the last service done.</li>
          <li><app-icon name="truck" [size]="16" /> When you hand parts to a customer, make a <b>Delivery Note</b> (from the enquiry, job card or your task). The customer and you sign on screen; after <b>Mark delivered</b> it is locked. Job cards and delivery notes also have an <b>Email</b> button that sends the PDF to the customer.</li>
          <li><app-icon name="generator" [size]="16" /> The job card shows the generator's <b>filters to bring</b> (part numbers, equivalents and how many). New customer with no generator recorded yet? On the new job card press <b>Add generator</b> and fill it in from the nameplate. If the enquiry already has the site, the generator is saved there; otherwise press <b>Add site</b> first. You can edit the generators and sites you added.</li>
          <li><app-icon name="edit" [size]="16" /> Post your <b>Daily Work</b> update every working day. You can edit it the same day only. If you haven't posted by 6:00 PM you get a reminder.</li>
        </ul>
      </div>
    </div>`,
  styles: `
    .steps { list-style: none; padding: 0; margin: 0 0 16px; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px;
      li { display: flex; gap: 12px; padding: 16px; } p { margin: 4px 0 0; color: var(--muted); font-size: 13px; line-height: 1.5; } }
    .n { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; font-weight: 700; font-size: 13px;
      background: linear-gradient(135deg, var(--green-700), var(--green-900)); color: #9EE8C2; }
    .kv, .rules { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: 13.5px; }
    .kv li { display: flex; align-items: center; gap: 10px; color: var(--muted); } .kv .badge { min-width: 160px; }
    .rules li { display: flex; gap: 10px; line-height: 1.5; app-icon { color: var(--green-600); margin-top: 2px; } }`,
})
export class HelpComponent {
  protected steps = [
    { t: 'Receive the call', d: 'Click "New Call / Enquiry". Search the caller by name or phone number.' },
    { t: 'Register or select customer', d: 'Existing customers are reused. New callers are registered with a duplicate check on phone number.' },
    { t: 'Record the enquiry', d: 'Reason for call, category (Sales, Maintenance, Repair, Spare Parts, Installation, Support, Other) and priority.' },
    { t: 'Assign & schedule', d: 'Assign an employee, set the expected completion date and a follow-up time. The employee is notified.' },
    { t: 'Create tasks', d: 'Break the work into tasks with deadlines. Employees update progress and record work performed.' },
    { t: 'Track to completion', d: 'Dashboard, reminders and overdue alerts keep every enquiry moving until all tasks are done.' },
    { t: 'Job card on site', d: 'For generator visits, open a job card from the enquiry or task, fill it on your phone, add photos and signatures, then mark it completed.' },
    { t: 'Complete & close', d: 'Record work performed, confirm completion, capture the customer rating and close the enquiry.' },
  ];
}
