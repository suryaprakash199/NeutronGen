# NeutronGen — Generator Customer Enquiry & Follow-up Management

A web application for a generator sales & service business: log every incoming customer call, assign it to an employee, set follow-up reminders, track tasks until the work is done, and close the enquiry only after completion is confirmed.

| Layer    | Technology |
|----------|------------|
| Frontend | Angular 22 (standalone components, signals), TypeScript, SCSS |
| Backend  | PHP 8.1+ REST API (no framework, PDO, PSR-4 autoload) |
| Database | MySQL 8 / MariaDB 10.6+ |
| Exports  | Native `.xlsx` writer (PHP `ext-zip`) |

---

## Features

- **Incoming-call workflow**: search an existing customer by name/phone or register a new one. Duplicates are blocked by phone number, and `0712 345 601` and `+254712345601` are treated as the same number.
- **Enquiries**: category, reason, priority, assignee, status, expected completion date, follow-up date, notes.
- **Customer approval**: a new enquiry starts **Awaiting Approval**. A manager presses *Record approval* (who approved, how: phone, email, WhatsApp, LPO or in person, the date, LPO number and file, optional engineer to assign), or *Customer declined* (reason and a follow-up call date; the enquiry stays open as **Declined** with a reminder). Until it is approved no engineer can be assigned and no tasks, job cards or delivery notes can be added; quotations can. Tick *Customer already approved on this call* on the new enquiry form to skip the step. Contract service visits are approved by their contract. Enquiries list: *Awaiting approval* and *Declined* tabs; the dashboard shows how many are waiting.
- **Tasks**: assignee, deadline, progress %, work performed, notes. A reminder fires 2 hours before each deadline.
- **Reminder engine**: fires follow-up reminders, sends "due within 24 h" alerts, and flags tasks past their deadline as **Overdue**. Overdue tasks are **never closed automatically**; the assignee and the managers are notified instead.
- **Completion & closure**: every task must be completed or cancelled, then the enquiry is marked *Completed* (work performed + completion date), then closed with an explicit confirmation checkbox. Admins and Managers can **reopen** a closed enquiry (a reason is required).
- **Full history**: every create, assign, status change, task update, overdue flag, closure and reopen is written to `enquiry_history`.
- **Dashboard** (laid out like the reference design): 8 summary cards, some with a Today / This Week / This Month / Last Month / All Time selector; **Recent Activities** feed; **Tasks** checklist (tick to complete, priority flags, "+ Add New"); **Follow-ups** cards with a "⋯" menu; striped **Enquiry Trend** chart (last 6 months / 30 days, hover pill); **Customer Reviews** with average star rating.
- **Customer ratings**: when closing an enquiry you can record a 1–5 star rating and the customer's feedback. They appear in Customer Reviews and on the enquiry.
- **Notifications**: in-app bell with unread count, read/unread state, toast pop-ups for new alerts, full history page, and optional email.
- **Search & reports**: search by name, phone or enquiry ID; filter by date, category, employee, priority and status; customer enquiry history; daily, weekly and monthly reports; **Excel export**.
- **Generators module** (left panel → Generators): register each customer's generators with brand/model/kVA/serial, a **filter list** (air, oil, bypass oil, fuel, fuel/water separator, coolant, crankcase breather or any other named filter; each row with the part number, any number of **equivalent part numbers** and the **quantity**, e.g. 6 oil filters), **oil, coolant and fuel tank capacities**, battery, site, running hours, last/next service, warranty and notes. You can search by any part number or equivalent, filter by brand, status or service due/overdue, and export to Excel. Each customer's page lists their generators too. Serial numbers can't be duplicated.
- **Customer details**: every customer is **Type A · Private** (name of client) or **Type B · Company** (company name, optional contact person), with a required **KRA / iTax PIN** (checked as 1 letter + 9 digits + 1 letter, e.g. `A123456789Z`; searchable), and **payment details**: contact person for payment, payment phone and location to collect payment. A site can override the payment contact and collection place.
- **Customer sites** (Customers → open a customer → *Sites & generators*): one customer can have several sites (branches, plant rooms). Each site has an address, town, Google Maps link, contact person and phone. Every generator now belongs to a site.
- **Job Cards** (left panel → Job Cards): one job card per generator visit, following the Field Service Report and Technical Service Checklist forms. The technician fills it in on their phone: readings, work done, a 35-point SAT/UNSAT/N/A checklist (required for Service and Maintenance visits), test and load readings, **1–10 work photos** (taken with the built-in camera on phone or laptop, or picked from the gallery), and an optional customer stamp photo. The customer and the engineer sign on screen. *Mark completed* checks that everything is there, updates the generator's running hours and next service, completes the linked task, and notifies the managers. A manager then **approves** it or **returns it for correction**. **Print / PDF** produces the card on the NEK letterhead (A4: report, checklist, photos).
- **System update** (Super Admin; left panel → System update): the live code version and the database updates still to run, with a **Run database updates** button, for hosting without a Terminal. A yellow bar appears for the Super Admin when updates are waiting. See *docs/DEPLOYMENT.md → One-click updates on cPanel*.
- **Service Status** (left panel → Service Status): open services counted by stage (Awaiting approval, Approved not assigned, Assigned, In progress, Waiting for customer, Pending). Click a card to list those enquiries, longest waiting first, with the days each has been in its stage (amber after 1 day, red after 3; each card shows how many are over 3 days). Managers see all; an engineer sees only their own work (assigned to them or with a task for them).
- **Schedule** (Managers, Admin, Super Admin; left panel → Schedule): month calendar of contract service visits (planned, job cards made, done, overdue), enquiry follow-ups and task deadlines. Switch each kind on or off; click an entry to open it.
- **Job card filters**: the job card and its PDF (checklist page) list the generator's filters to bring, with part numbers, equivalents and quantities. A checklist page that runs longer than A4 is scaled to fit one page when printed.
- **Generators from the job card**: anyone creating a job card (engineers included) can press *Add generator* when the customer's generator isn't recorded yet. If the enquiry has a site, the generator is saved at that site; otherwise *Add site* first. The new generator is selected on the job card and linked to the enquiry. Engineers can edit the generators and sites they added.
- **Annual service contracts** (Managers, Admin, Super Admin; left panel → Contracts, or *New contract* on the customer page): one contract per generator (`NEK/AMC/001/2027`), each with its own price, billing and service frequency (every 3 or 6 months, or any 1–12). *Save and add another generator* makes the customer's next one quickly; a generator can't have two contracts for the same period. GenTrack plans the year's visits and the billing (yearly, half-yearly, quarterly or monthly). A week before each visit (adjustable) it creates a Maintenance enquiry and a Service job card for the generator, assigns the chosen engineer and tells the managers. Approving the job cards marks the visit done, and the next visits then follow the date it was actually done (done 7 Jan, every 3 months → next 7 Apr); the number of visits is kept, even if the last one falls after the end date. Reminders for overdue visits, invoices due and contracts ending in 30 days. **Renew** makes next year's contract (`NEK/AMC/001/2028`) in one step; its first service follows the last service of the old contract (last done 12 Oct, every 3 months → 12 Jan), and if that last service isn't done yet, next year's dates move again once it is. The signed contract (PDF or photo) can be attached.
- **Quotations** (Managers, Admin, Super Admin; left panel → Quotations, or *Create quotation* on an enquiry or job card): quotations in the NEK format (letterhead, To / Kind Attn, Subject, No. / Description / Qty / Unit Price / Total, NOTE or Features, Delivery, Payment Terms, Validity, Exclusive of our offer, signature and company stamp). Numbered `NEK/Q291/2026`; **several per enquiry** (*Copy as new*) and **revisions** `NEK/Q291R1/2026` (*Revise*; older versions are kept and become Superseded when the revision is sent). KES or USD, and either "+VAT" or 16% VAT calculated. Draft → Sent (locked) → Accepted / Rejected. **Email** sends it to the customer with the PDF attached. The Super Admin uploads the signature and stamp once and sets default terms and the starting number under *Quotation settings*.
- **Delivery Notes** (left panel → Delivery Notes, or from an enquiry, job card or task): a numbered delivery note (DN-2026-00001) for the parts handed to the customer for a service, maintenance or repair enquiry. Parts list (description, part number, quantity, unit, remarks; the generator's filters are suggested with their quantities and equivalents), receiver's name and phone, **customer and employee signatures** on screen and an optional stamp photo. *Mark delivered* locks it (no prices, no approval step); only the Super Admin can reopen or delete it. **Print / PDF** on the NEK letterhead.
- **Daily Work** (left panel → Daily Work): staff post short updates (sites visited, work done, issues, plan for tomorrow, optional photo). They can post several a day and edit only on the same day. Managers see the whole team, reply, can see who hasn't posted today, and can export to Excel. Staff who haven't posted get a reminder at 6:00 PM (Mon–Sat).
- **Employee work page** (Employees → click a name; staff: *My work*): stats, plus the employee's daily-update timeline, job cards and open tasks.
- **Delete enquiry** (Admin/Manager): from the enquiry page or the trash icon in the list. You must type the enquiry ID to confirm. It removes the enquiry with its tasks, reminders and history, and keeps the customer.
- **Roles & permissions**:
  | | Super Admin | Admin | Manager | Employee |
  |---|---|---|---|---|
  | Edit records | everyone's | only own | only own | only own |
  | Delete anything | ✓ | ✗ | ✗ | ✗ |
  | Add / edit users | all roles, (de)activate | Managers & Employees | ✗ | ✗ |
  | Team view, approve job cards, reply to daily work, reopen enquiries | ✓ | ✓ | ✓ | ✗ |

  **Employee menu:** Employees only see Dashboard (their own job cards, tasks and a reminder to post today's update), Generators (view only), Job Cards, Daily Work, Notifications, My work and Help. Enquiries, Customers, Tasks, Reminders and Reports are hidden from them (menu and pages); they update their assigned tasks and open job cards from *My work*. This is a menu restriction: the API itself is unchanged.

  *Own* means records you created; work assigned to you (enquiries, tasks, job cards) can also be updated by the assignee. Records with no known creator (customers and sites from before update 005) can only be changed by the Super Admin. Users are never deleted, only deactivated, and there is always at least one active Super Admin.
- **Public welcome page and SEO**: `https://crm.nek.co.ke/` is a public page (Generator Service & Management, Tracking & Operations, Complete Energy Management) with a Sign in button; search titles and descriptions, link previews, Google business data, `robots.txt` (only the welcome page is indexed) and `sitemap.xml`. Signed-in users go straight to the dashboard. See *docs/DEPLOYMENT.md → SEO*.
- **Branding**: app name **GenTrack** (Neutron Energy Kenya), NEK logo (vector) as the app logo and favicon.
- Responsive layout (desktop sidebar, mobile drawer), status colours, validation errors and confirmation messages.

---

## Folder structure

```
NeutronGen/
├── README.md
├── docs/
│   ├── DEPLOYMENT.md          # go-live, updates, backups, maintenance
│   ├── ARCHITECTURE.md        # layers, workflow, status rules
│   ├── DATABASE.md            # tables, keys, relationships
│   └── API.md                 # every endpoint with examples
├── backend/                   # PHP REST API
│   ├── .env.example           # copy to .env
│   ├── routes.php             # all routes + role restrictions
│   ├── public/
│   │   ├── index.php          # front controller (CORS, errors, dispatch)
│   │   └── .htaccess          # Apache rewrite
│   ├── src/
│   │   ├── autoload.php
│   │   ├── Core/              # Env, Database, Router, Request, Response, Auth, Validator, HttpException
│   │   ├── Controllers/       # Auth, Employee, Customer, Enquiry, Task, Reminder, Notification, Dashboard, Report
│   │   └── Services/          # History, Notification, Reminder engine, Mail, XlsxWriter
│   ├── database/
│   │   ├── schema.sql         # all tables (import into any database you choose)
│   │   ├── seed.php           # demo data (6 months of history, ratings)
│   │   └── migrations/        # upgrades for existing databases
│   └── cron/
│       └── process_reminders.php
├── deploy/                    # server scripts: update, backup, restore, Apache config
└── frontend/                  # Angular app
    └── src/
        ├── environments/      # apiUrl for dev / prod
        ├── styles.scss        # design system (colours, cards, tables, forms, badges, modals)
        └── app/
            ├── core/          # models, ApiService, AuthService, interceptor, guards, toasts, notification polling
            ├── shared/        # icon, badge, charts (donut / bars / trend), date pipes
            ├── layout/        # shell: left sidebar + top bar + notification dropdown
            └── features/
                ├── auth/          login
                ├── dashboard/     dashboard
                ├── enquiries/     list · new-call form · detail (tasks, completion, closure, history)
                ├── customers/     list · detail (generators + enquiry history) · form
                ├── generators/    generator register: list · view · add/edit form
                ├── tasks/         task list (open / today / week / overdue)
                ├── reminders/     upcoming · today · history
                ├── notifications/ notification centre
                ├── reports/       daily / weekly / monthly + Excel export
                ├── employees/     admin user management
                └── help/          in-app workflow guide
```

---

## Setup (local development)

### Requirements
- PHP **8.1+** with extensions `pdo_mysql`, `zip`, `mbstring`
- MySQL 8 or MariaDB 10.6+
- Node.js **20.19+ / 22+** and npm

### 1. Database
```bash
# from the project root
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS neutrongen CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql -u root -p neutrongen < backend/database/schema.sql
# XAMPP / phpMyAdmin: create the database (utf8mb4_unicode_ci), click it, Import -> schema.sql

# create an app user (recommended)
mysql -u root -p -e "CREATE USER 'neutrongen'@'localhost' IDENTIFIED BY 'StrongPassword!'; \
  GRANT ALL ON neutrongen.* TO 'neutrongen'@'localhost'; FLUSH PRIVILEGES;"
```

> **Already have a database and just pulled new code?** Bring it up to date with one command
> (it applies only what's missing, and skips anything you already imported by hand):
> `php database/migrate.php`  (Windows/XAMPP: `C:\xampp\php\php.exe database\migrate.php`, run inside `backend`)

### 2. Backend API
```bash
cd backend
cp .env.example .env          # Windows: copy .env.example .env
# edit .env -> DB_USER / DB_PASS (and APP_TIMEZONE)

php database/seed.php         # optional: demo data + demo logins
php -S localhost:8000 -t public public/index.php
```
Check it: open <http://localhost:8000/api/health>; you should see `{"status":"ok"}`.

### 3. Frontend
```bash
cd frontend
npm install
npm start                     # = ng serve -> http://localhost:4200
```

### 4. Sign in (demo data)
| Email | Role | Password |
|-------|------|----------|
| admin@neutrongen.com   | Super Admin | Password@123 |
| office@neutrongen.com  | Admin   | Password@123 |
| manager@neutrongen.com | Manager | Password@123 |
| brian@neutrongen.com   | Employee | Password@123 |

Change these passwords (Employees page) before going live.

### 5. Reminder engine (cron)
The app runs the reminder check automatically when users load the dashboard or notifications (at most once per minute). For reliable reminders when nobody is signed in, schedule it:
```bash
# Linux crontab -e
*/5 * * * * php /var/www/NeutronGen/backend/cron/process_reminders.php >> /var/log/neutrongen-cron.log 2>&1
```
Windows: Task Scheduler → every 5 minutes → `php.exe C:\path\NeutronGen\backend\cron\process_reminders.php`.

### 6. E-mail (send quotations, job cards and delivery notes)
The **Email** button on a quotation, job card or delivery note sends it to the customer with the PDF attached, from the company mailbox (e.g. `quotes@nek.co.ke`). Replies go to the user who sent it. Every send is listed under *Sent before* in the dialog and in the enquiry history. A draft quotation is marked **Sent** (locked) automatically when e-mailed.
Settings in `backend/.env`:
```ini
MAIL_ENABLED=true
MAIL_FROM=quotes@nek.co.ke
MAIL_FROM_NAME="Neutron Energy Kenya Ltd"
MAIL_TRANSPORT=smtp          # or "mail" for PHP mail()
SMTP_HOST=mail.nek.co.ke
SMTP_PORT=465
SMTP_SECURE=ssl              # ssl (465), tls (587, STARTTLS) or none
SMTP_USER=quotes@nek.co.ke
SMTP_PASS=the-mailbox-password
```
The same settings also send the reminder/notification e-mails.

---

## Deployment

**Full step-by-step guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**, covering server setup, HTTPS, one-command updates, automatic backups, restore and a maintenance checklist.

| Script | Purpose |
|--------|---------|
| `deploy/update.sh` | Back up the database, pull the code, apply migrations, rebuild the site with no downtime |
| `deploy/backup.sh` | Compressed, verified database backup (keeps 14 days) |
| `deploy/restore.sh` | Restore a backup (asks for confirmation and backs up the current data first) |
| `deploy/apache-neutrongen.conf` | Apache site config |
| `backend/database/migrate.php` | Apply new database migrations (`--status` to list them) |
| `backend/database/create_admin.php` | Create the first Admin on a live server, or reset a password |

### Quick reference (single server, Apache)

1. Build the frontend: `cd frontend && npm run build` → output in `frontend/dist/frontend/browser/`.
2. Copy that folder's contents to your web root, e.g. `/var/www/html/`.
3. Put `backend/` outside the web root, e.g. `/var/www/neutrongen-api/`, and point an Apache alias at its `public/` folder:
   ```apache
   Alias /api /var/www/neutrongen-api/public
   <Directory /var/www/neutrongen-api/public>
       AllowOverride All
       Require all granted
   </Directory>
   ```
4. In the web root add an `.htaccess` that sends Angular routes to `index.html`:
   ```apache
   RewriteEngine On
   RewriteCond %{REQUEST_URI} !^/api
   RewriteCond %{REQUEST_FILENAME} !-f
   RewriteRule ^ index.html [L]
   ```
5. Production `environment.prod.ts` already uses `apiUrl: '/api'`. Set `APP_DEBUG=false` and `CORS_ORIGINS=https://your-domain` in `.env`.

---

## Useful commands
| Task | Command |
|------|---------|
| Run API | `cd backend && php -S localhost:8000 -t public public/index.php` |
| Reset demo data | `mysql -u root -p neutrongen < backend/database/schema.sql && php backend/database/seed.php` |
| Run reminder check now | `php backend/cron/process_reminders.php` |
| Run frontend | `cd frontend && npm start` |
| Production build | `cd frontend && npm run build` |

See **docs/API.md** for every endpoint.
