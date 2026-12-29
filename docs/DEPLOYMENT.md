# Going live: deploy, update, back up and maintain NeutronGen

This guide takes you from "running on my PC" to "running on a server my team uses every day".
Every command here was tested on Ubuntu with Apache 2.4 and PHP 8.3, the same setup you'll rent.

**The big picture**

```
 Your PC (XAMPP)                 GitHub                        Server (Ubuntu)
 ───────────────                 ──────                        ───────────────
 change & test code  ──git push──▶  NeutronGen repo  ──git pull──▶  ./deploy/update.sh
                                                                   • backs up database
                                                                   • applies DB migrations
                                                                   • rebuilds the site
                                                                   Daily: ./deploy/backup.sh
```

| Part | What | How often |
|------|------|-----------|
| A | First-time server setup | Once (about 1–2 hours) |
| B | Updating the live app | Every time you release changes (2 minutes) |
| C | Backups & restore | Automatic daily; test a restore monthly |
| D | Maintenance checklist | Weekly / monthly |

---

## What you need

1. **A server (VPS)** running **Ubuntu 24.04 LTS**, with **2 GB RAM**, 1–2 CPU and 25 GB or more of disk. Any provider is fine:
   DigitalOcean, Hetzner, Vultr, Linode/Akamai, AWS Lightsail, Contabo, or a Kenyan provider offering Ubuntu VPS.
   A *VPS* gives you full control. Shared cPanel hosting can work (see the end of this guide), but cron jobs, Node builds and backups are harder there.
2. **A domain or sub-domain**, for example `crm.yourcompany.co.ke`. You can start with the server's IP address and add the domain later.
3. **Access to the GitHub repo** `suryaprakash199/NeutronGen`.

In the commands below, replace:
- `crm.yourcompany.co.ke` with your domain
- `SERVER_IP` with your server's IP address
- `STRONG_DB_PASSWORD` with a long random password (save it in a password manager)

---

## Part A: First-time server setup

### A1. Connect to the server
From Windows (PowerShell or Command Prompt) or Mac/Linux:
```bash
ssh root@SERVER_IP
```
Create your own admin user instead of working as root:
```bash
adduser deploy
usermod -aG sudo deploy
exit
ssh deploy@SERVER_IP
```

### A2. Install the software
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y apache2 libapache2-mod-php php-cli php-mysql php-zip php-mbstring php-xml \
                    mysql-server git curl unzip
# Node.js 22 (needed to build the Angular frontend)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
# Check versions
php -v && node -v && mysql --version && apache2 -v
```
You need PHP **8.1 or newer** (Ubuntu 24.04 gives 8.3) and Node **22.12 or newer**.

### A3. Firewall
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Apache Full'
sudo ufw enable
```
MySQL stays private: it only listens on the server itself. Never open port 3306.

### A4. Database and its own user
```bash
sudo mysql_secure_installation        # answer Y to the security questions
sudo mysql
```
In the MySQL prompt:
```sql
CREATE DATABASE neutrongen CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ngapp'@'localhost' IDENTIFIED BY 'STRONG_DB_PASSWORD';
GRANT ALL PRIVILEGES ON neutrongen.* TO 'ngapp'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```
The app uses `ngapp`, never `root`. Any database name works (set it as `DB_NAME` in `.env`): `schema.sql` and the migrations build tables in whichever database is selected.

### A5. Get the code
```bash
sudo mkdir -p /var/www/neutrongen
sudo chown deploy:deploy /var/www/neutrongen
git clone https://github.com/suryaprakash199/NeutronGen.git /var/www/neutrongen
cd /var/www/neutrongen
```
**If the repo is private**, GitHub asks for a username and password. Use your GitHub username, and as the password a **personal access token** with *read-only* access to this repo (GitHub → Settings → Developer settings → Fine-grained tokens). Then save it so `update.sh` can pull without asking:
```bash
git config credential.helper store   # stores the token in ~/.git-credentials (readable only by you)
```

### A6. Configure the backend
```bash
cd /var/www/neutrongen/backend
cp .env.example .env
nano .env
```
Set these values (`Ctrl+O` to save, `Ctrl+X` to exit):
```ini
APP_ENV=production
APP_DEBUG=false
APP_TIMEZONE=Africa/Nairobi
APP_URL=https://crm.yourcompany.co.ke

DB_HOST=127.0.0.1
DB_NAME=neutrongen
DB_USER=ngapp
DB_PASS=STRONG_DB_PASSWORD

CORS_ORIGINS=https://crm.yourcompany.co.ke
```
Protect the file: Apache can read it, other users can't.
```bash
sudo chgrp www-data .env && chmod 640 .env
```

### A7. Create the tables and your Admin account
```bash
cd /var/www/neutrongen
sudo mysql neutrongen < backend/database/schema.sql
php backend/database/migrate.php --status          # every line should say [applied]
php backend/database/create_admin.php              # asks for your name, email and password
```
⚠️ **Run `schema.sql` only this once.** It drops and recreates every table, so running it again on a live server deletes all data. Future database changes come as migrations (Part B).
⚠️ **Don't run `seed.php` on the server.** It deletes everything and loads demo data, and with `APP_ENV=production` it refuses to run anyway.
Sign in with the admin account you just created, then add your real employees on the **Employees** page.

### A8. Build the frontend
```bash
cd /var/www/neutrongen/frontend
npm ci
npm run build          # output: frontend/dist/frontend/browser
```

### A9. Apache
```bash
cd /var/www/neutrongen
sudo cp deploy/apache-neutrongen.conf /etc/apache2/sites-available/neutrongen.conf
sudo nano /etc/apache2/sites-available/neutrongen.conf     # change ServerName to your domain (or the IP)
sudo a2enmod rewrite headers
sudo a2dissite 000-default
sudo a2ensite neutrongen
sudo apache2ctl configtest          # must print "Syntax OK"
sudo systemctl reload apache2
```
Open `http://SERVER_IP` (or your domain): you should see the login page.

What the config does: it serves the built Angular app, maps `/api` to `backend/public`, makes deep links like `/enquiries/12` work after a refresh, and passes the login token to PHP. Only `backend/public` is reachable from the web; `.env`, source code and `.git` are not.

### A10. Domain + HTTPS
1. At your domain registrar (DNS settings), add an **A record**: `crm` → `SERVER_IP`. Wait 5–30 minutes for it to take effect.
2. Install a free certificate (it renews itself):
   ```bash
   sudo apt install -y certbot python3-certbot-apache
   sudo certbot --apache -d crm.yourcompany.co.ke
   ```
   Choose to **redirect HTTP to HTTPS**.
3. Make sure `APP_URL` and `CORS_ORIGINS` in `backend/.env` use `https://`.

### A11. Scheduled jobs (reminders + backups)
```bash
sudo mkdir -p /var/backups/neutrongen && sudo chown deploy:deploy /var/backups/neutrongen
sudo touch /var/log/neutrongen-cron.log /var/log/neutrongen-backup.log
sudo chown deploy:deploy /var/log/neutrongen-cron.log /var/log/neutrongen-backup.log
crontab -e
```
Add these lines at the bottom:
```cron
# Reminder engine: follow-ups, due-soon and overdue alerts (every 5 minutes)
*/5 * * * * php /var/www/neutrongen/backend/cron/process_reminders.php >> /var/log/neutrongen-cron.log 2>&1
# Database backup every night at 01:30, kept 14 days
30 1 * * * /var/www/neutrongen/deploy/backup.sh >> /var/log/neutrongen-backup.log 2>&1
```

### A12. Go-live check ✅
- [ ] `https://crm.yourcompany.co.ke` shows the login page with a padlock (HTTPS)
- [ ] `https://crm.yourcompany.co.ke/api/health` shows `"status":"ok"`
- [ ] You can sign in with your admin account
- [ ] Create a test customer and enquiry, refresh the enquiry page (it must not 404), then delete the test enquiry
- [ ] Export to Excel downloads a file
- [ ] `./deploy/backup.sh` prints `backup OK`
- [ ] After 5 minutes, `/var/log/neutrongen-cron.log` has a line with `reminders_sent`
- [ ] Every employee has their own account; nobody shares logins

---

## Part B: Updating the live application

### Your routine for every change
1. **On your PC**, make the change and test it locally (XAMPP + `npm start`).
2. If the change needs a database change, it comes as a new file in `backend/database/migrations/` (I'll always include one).
3. Push it to GitHub: `git add -A`, `git commit -m "what changed"`, `git push`.
4. **On the server**:
   ```bash
   cd /var/www/neutrongen
   ./deploy/update.sh
   ```
That's it. `update.sh`:
1. **backs up** the database
2. pulls the new code (`git pull`)
3. applies any new **database migrations** automatically
4. builds the new frontend in a separate folder and switches over at the end, so **the site stays online** during the update. If the build fails, the old version keeps running.
5. checks `/api/health`

Users may need to refresh their browser once to get the new version.

### Update 008: quotations (December 2026)
Migration `008_quotations.sql` adds `quotations`, `quotation_items` and `app_settings`. After updating, the Super Admin should open **Quotations → Quotation settings** to upload the signature and company stamp (PNG with transparent background works best) and set **Start numbers from** to continue after the last paper quotation (e.g. 291).

### Update 007: delivery notes (December 2026)
Migration `007_delivery_notes.sql` adds the `delivery_notes` and `delivery_note_items` tables. Stamp photos are saved in `backend/storage/delivery-notes/`, so keep backing up the storage folder.

### Update 014: customer approval before work is assigned (December 2026)
Run migration `014_customer_approval.sql` (`migrate.php`, or phpMyAdmin *Import* after deleting the `USE` line). From now on every new enquiry starts **Awaiting Approval**; a manager records the customer's approval (or that they declined) on the enquiry page before an engineer is assigned. Enquiries that are already open keep their status and are not blocked. Approval files (LPOs) are saved in `backend/storage/approvals/`.

### Update 013: filter position removed (December 2026)
Run migration `013_remove_filter_position.sql` (`migrate.php`, or phpMyAdmin *Import* after deleting the `USE` line). It removes the Position field from generator filters; everything else in the filter list stays.

### Update 012: filter list per generator (December 2026)
Run migration `012_generator_filters.sql` (`migrate.php`, or phpMyAdmin *Import* after deleting the `USE` line). The air/oil/fuel/separator part numbers already saved on each generator move into the new filter list with quantity 1; open a generator and set the real quantities, add equivalents and the other filters (coolant, bypass oil …).

### Update 011: one contract per generator (December 2026)
Run migration `011_contract_per_generator.sql` (`migrate.php`, or phpMyAdmin *Import* after deleting the `USE` line). Each contract now covers one generator, with its own frequency and price. If a contract covered several generators, it keeps the first one and the others are written in its notes: open those customers and make a contract for each remaining generator (*Save and add another generator*).

### Update 010: annual service contracts (December 2026)
1. Run migration `010_service_contracts.sql` (`migrate.php`, or import it in phpMyAdmin after deleting the `USE` line).
2. **Make sure the reminder cron job runs** (cPanel → *Cron Jobs*, every 15 minutes is enough):
   ```
   */15 * * * * php /home/YOURUSER/neutrongen-backend/cron/process_reminders.php >/dev/null 2>&1
   ```
   It now also creates the contract job cards before each planned visit and sends the overdue, invoice and renewal reminders. (Without cron this still happens, but only when someone opens the dashboard or notifications.)
3. Signed contracts are saved in `backend/storage/contracts/`. Include the storage folder in your backups.
4. Try it: *Contracts* → **New Contract**, choose a customer, a start date and "Service every 3 months", and save. The visit plan and billing appear on the contract page.

### Update 009: e-mail quotations, job cards and delivery notes (December 2026)
1. **Create the mailbox** in cPanel: *Email Accounts* → **Create** → `quotes@nek.co.ke`, with a strong password.
2. In the same list click **Connect Devices** next to it and note the **Outgoing server**, its **SMTP port** (465 = SSL) and the user name.
3. Run migration `009_document_emails.sql` (`migrate.php`, or import it in phpMyAdmin after deleting the `USE` line).
4. Add to `backend/.env` on the server (not in git):
   ```ini
   MAIL_ENABLED=true
   MAIL_FROM=quotes@nek.co.ke
   MAIL_FROM_NAME="Neutron Energy Kenya Ltd"
   MAIL_TRANSPORT=smtp
   SMTP_HOST=mail.nek.co.ke
   SMTP_PORT=465
   SMTP_SECURE=ssl
   SMTP_USER=quotes@nek.co.ke
   SMTP_PASS=the-mailbox-password
   SMTP_ALLOW_SELF_SIGNED=false
   ```
   If the server's certificate name doesn't match `mail.nek.co.ke`, use the outgoing server name that *Connect Devices* shows (often the cPanel server's own name).
5. The frontend has two new packages (`html2canvas`, `jspdf`): run `npm install` before `npm run build`.
6. Test: open a job card → **Email** → send it to your own address. If it fails, the dialog shows the mail server's reason (wrong password, port blocked, …) and the attempt is listed under *Sent before*.
7. To help customers' mail systems trust the mails, check in cPanel *Email Deliverability* that SPF and DKIM for nek.co.ke show **Valid**.

### Update 006: customer type, KRA PIN and payment details (December 2026)
Migration `006_customer_type_kra_payment.sql` (run `migrate.php`, or import it in phpMyAdmin after deleting the `USE` line):
- adds Customer type (Private/Company), KRA PIN and payment contact/phone/collection place to customers, and payment fields to sites;
- existing customers with a company name become **Company**, the rest **Private**.
The KRA PIN is now **required**: existing customers keep working, but must get a PIN the next time someone edits them, and an enquiry for a *new* customer needs the PIN.

### SEO: getting GenTrack into Google (December 2026)
GenTrack now has a public welcome page at `https://crm.nek.co.ke/`, the only page search engines may index. Every other page is private and marked `noindex`, and `robots.txt` blocks it.
Files in `frontend/public/`: `robots.txt`, `sitemap.xml`, `og-image.png` (link preview for WhatsApp, Facebook and LinkedIn). Search title, description and business details are in `frontend/src/index.html`.

After uploading the new build:
1. Check `https://crm.nek.co.ke/robots.txt` and `https://crm.nek.co.ke/sitemap.xml` open in the browser.
2. Go to **Google Search Console** (search.google.com/search-console), click **Add property**, choose **URL prefix**, and enter `https://crm.nek.co.ke/`.
3. Verify ownership with the **HTML tag** method: copy the `<meta name="google-site-verification" ...>` tag Google gives you into `frontend/src/index.html` (inside `<head>`), rebuild, upload, then click **Verify**. Or, if `nek.co.ke` is already verified as a **Domain** property, crm.nek.co.ke is covered automatically.
4. In Search Console, open **Sitemaps**, enter `sitemap.xml`, and click **Submit**.
5. Open **URL inspection**, enter `https://crm.nek.co.ke/`, then click **Request indexing**.
6. Optional: do the same in **Bing Webmaster Tools** (bing.com/webmasters). It can import from Google Search Console.
7. Ask whoever manages **www.nek.co.ke** to add a link to `https://crm.nek.co.ke/` (e.g. "Customer & service portal: GenTrack"). Links from your main site help Google trust and rank the page.

Google usually shows a new page within **2–6 weeks**. Positions for broad phrases depend on competition and on links from other sites, so the main website www.nek.co.ke should also mention these services.

### Update 005: user permissions (December 2026)
Migration `005_user_permissions.sql` (applied by `update.sh` / `migrate.php`, or imported in phpMyAdmin after deleting the `USE` line):
- turns every existing **Admin** into **Super Admin** and **Staff** into **Employee**;
- adds `created_by` to customers and sites. Customers and sites that already exist have no creator, so **only the Super Admin can edit or delete them**.
After updating, sign out and back in (or press Ctrl+F5) so the new role names show.

### Update 004: sites, job cards, daily work (December 2026)
This update adds a database migration (`004_sites_jobcards_daily.sql`) and a **photo folder**.
- `update.sh` applies the migration automatically. It moves every existing generator into a site named after its old *site location* (or "Main Site"), so nothing is lost.
- Photos are stored in `backend/storage/`. It must be **writable by the web server** and **backed up**:
  ```bash
  sudo chown -R www-data:www-data /var/www/neutrongen/backend/storage
  ```
  `backup.sh` now also saves a `neutrongen-files-*.tar.gz` of the photos next to the database backup. Copy both off the server.
- Allow phone photos to upload: in `php.ini`, set `upload_max_filesize = 10M` and `post_max_size = 12M` (the app shrinks photos to about 300 KB before sending, so this is only a safety margin).

### On your Windows PC after `git pull`
Instead of importing SQL files in phpMyAdmin, run:
```
cd %USERPROFILE%\Desktop\NeutronGen\backend
C:\xampp\php\php.exe database\migrate.php
```
It applies only what your local database is missing. If you already imported 002/003 by hand, it detects that and skips them.

### Rolling back a bad release
```bash
cd /var/www/neutrongen
git log --oneline -5                  # find the last good version, e.g. 9dd4f64
git checkout 9dd4f64                  # switch code to that version
cd frontend && npm ci && npm run build && cd ..
# only if the database was changed by the bad release:
./deploy/restore.sh /var/backups/neutrongen/<backup taken just before the update>.sql.gz
```
When the fix is ready on GitHub, run `git checkout main`, then `./deploy/update.sh`.

---

## Part C: Your data, backups and restore

**Where the data is:** all business data (customers, generators, enquiries, tasks, reminders, history, users) lives in the MySQL database `neutrongen` on the server. The code on GitHub contains **no** customer data, and `.env` (passwords) is never committed.

### Automatic backups
- `deploy/backup.sh` runs every night (A11). It writes a compressed, verified file to `/var/backups/neutrongen/` and keeps 14 days. To keep 30 days, use `KEEP_DAYS=30` in the cron line.
- `update.sh` and `restore.sh` also take a backup before changing anything.
- Take one by hand any time: `./deploy/backup.sh`

### Keep a copy OFF the server (important)
If the server is lost, backups stored on it are lost too. At least weekly, copy them somewhere else.

**From your Windows PC** (PowerShell):
```powershell
scp deploy@SERVER_IP:/var/backups/neutrongen/*.sql.gz D:\NeutronGen-backups\
```
Or turn on your VPS provider's **automatic snapshots** (usually a small monthly cost). Ideally do both.

### Restore
```bash
cd /var/www/neutrongen
ls -lt /var/backups/neutrongen | head          # pick a file
./deploy/restore.sh /var/backups/neutrongen/neutrongen-20261203-013000.sql.gz
```
It asks you to type `RESTORE`, takes a safety backup of the current data first, restores the file, then brings the database up to the current code version.

**Test a restore once a month**, for example on your PC: import the backup into XAMPP and check that the data is there. An untested backup isn't a backup.

---

## Part D: Maintenance checklist

| When | Task | Command / where |
|------|------|-----------------|
| Weekly | Check that last night's backup worked | `tail -3 /var/log/neutrongen-backup.log` |
| Weekly | Copy backups off the server | `scp …` (Part C) |
| Weekly | Look for errors | `sudo tail -50 /var/log/apache2/neutrongen-error.log` |
| Monthly | Install security updates | `sudo apt update && sudo apt upgrade -y`, then `sudo reboot` if asked |
| Monthly | Check disk space (keep it under 80%) | `df -h` |
| Monthly | Test a restore | Part C |
| Monthly | Review users: deactivate people who left | App → Employees → Edit → untick **Active** |
| Quarterly | Check HTTPS auto-renewal | `sudo certbot renew --dry-run` |
| Anytime | Check reminders run | `tail -5 /var/log/neutrongen-cron.log` |

**Forgot the admin password?** On the server: `php backend/database/create_admin.php`, enter the same email, and answer `y` to reset it.

---

## Troubleshooting

| Symptom | Likely cause → fix |
|---------|--------------------|
| Login page says "Cannot reach the server" | Apache is down: `sudo systemctl status apache2`, then `sudo systemctl restart apache2` |
| "A database error occurred" | Wrong DB settings in `backend/.env`, or MySQL is down (`sudo systemctl status mysql`). The exact error is in `/var/log/apache2/neutrongen-error.log` |
| `Table ... doesn't exist` after an update | A migration didn't run: `php backend/database/migrate.php` |
| Refreshing a page gives 404 | The Apache site is missing `FallbackResource`. Re-copy `deploy/apache-neutrongen.conf` |
| Everything returns "Authentication required" | The `SetEnvIf Authorization` line is missing from the Apache config |
| `update.sh`: "Not possible to fast-forward" | Someone edited files on the server. Run `git status`, then `git stash`, then rerun |
| A page shows *The database needs updating* (or the browser console shows 500/503 errors on new pages) | The code was updated but not the database: run `php backend/database/migrate.php` (Windows XAMPP: `C:\xampp\php\php.exe database\migrate.php` in the backend folder). The message lists the pending migration files |
| Reminders never arrive | The cron line is missing or failing: `crontab -l` and `tail /var/log/neutrongen-cron.log` |
| Site shows the old version after an update | Hard-refresh the browser (`Ctrl+F5`) |

---

## Alternative: shared hosting (cPanel)

This is possible but more manual:
1. Build the frontend **on your PC** (`npm run build`) and upload the contents of `frontend/dist/frontend/browser/` to `public_html/`.
2. Upload `backend/` **outside** `public_html` (e.g. `~/neutrongen-backend/`), and put `backend/public/` content in `public_html/api/`. Then edit `public_html/api/index.php` so it points to the backend folder: `require '/home/USER/neutrongen-backend/src/autoload.php'`, and `routes.php` the same way.
3. Create the database in cPanel → MySQL Databases (cPanel adds your prefix, e.g. `nekcoke_neutrongen`). In phpMyAdmin click that database, then **Import** → `schema.sql`. The file never creates or switches databases, so shared hosting accepts it.
4. Add the reminder cron in cPanel → Cron Jobs.
5. Use cPanel's backup tools for the database **and** the `neutrongen-backend/storage/` folder (job card and daily work photos).

### One-click updates on cPanel (Git Version Control)

Every push to `main` runs the GitHub workflow *Build for cPanel* (`.github/workflows/build-deploy.yml`). It checks the PHP files, builds the frontend and pushes the ready-to-run files to the private repo **NeutronGen-deploy**:

```
site/           built website      → copied to ~/gentrack.nek.co.ke
backend/        API code           → copied to ~/neutrongen/backend   (no .env, storage/, seed.php, public/.htaccess)
.cpanel.yml     tells cPanel to run deploy.sh
deploy.sh       copies the files, removes old build files and seed.php, runs migrate.php if PHP is found
```
`.env`, uploaded files (`storage/`), the website's `.htaccess` and `api/` folder are never in the build, so they stay as they are. Each deploy is logged in `~/gentrack-deploy.log`.

**One-time setup**
1. GitHub: repo **NeutronGen-deploy** (private, empty). A fine-grained token *GitHub build* (only NeutronGen-deploy, *Contents: Read and write*) saved in NeutronGen → Settings → Secrets and variables → Actions → *New repository secret* as `DEPLOY_TOKEN`.
2. GitHub → Settings → Developer settings → Fine-grained tokens → *Generate*: repository access *Only NeutronGen-deploy*, permission *Contents: Read-only*.
3. cPanel → Git Version Control → **Create**: turn on *Clone a Repository*, Clone URL `https://suryaprakash199:TOKEN@github.com/suryaprakash199/NeutronGen-deploy.git`, Repository Path `/home/nekcoke/repositories/NeutronGen-deploy` (not inside the website folder), name `GenTrack`.

**Every update**
1. Push to `main` and wait until the *Build for cPanel* run in GitHub → Actions is green (2–3 minutes).
2. cPanel → Git Version Control → GenTrack → **Manage** → **Pull or Deploy** → **Update from Remote**, then **Deploy HEAD Commit**.
3. Sign in to GenTrack as Super Admin. If a yellow bar says database updates are waiting, open **System update** and press **Run database updates** (needed when the account has no Terminal; otherwise deploy.sh already ran them).
4. Press `Ctrl+F5`.

**Updating a cPanel install by hand (without Git):**
1. **Database:** in cPanel → Terminal run `php ~/neutrongen-backend/database/migrate.php`, or sign in as Super Admin → **System update** → **Run database updates**. Otherwise: open phpMyAdmin, select your database, then *Import* each new file from `backend/database/migrations/` (e.g. `004_sites_jobcards_daily.sql`, then `005_user_permissions.sql`, then `006_customer_type_kra_payment.sql`, then `007_delivery_notes.sql`, then `008_quotations.sql`, `009_document_emails.sql`, `010_service_contracts.sql`, `011_contract_per_generator.sql`, `012_generator_filters.sql`, `013_remove_filter_position.sql`, `014_customer_approval.sql`, `015_utf8mb4_everywhere.sql`). (Afterwards press **Run database updates** once so they are recorded.)
2. **Backend:** upload the changed `backend/src/`, `backend/routes.php` and `backend/database/` to `~/neutrongen-backend/`. Create `~/neutrongen-backend/storage/` (permissions 755) if it doesn't exist.
3. **Frontend:** on your PC run `npm run build`, then upload the contents of `frontend/dist/frontend/browser/` to the subdomain's folder (keep its `.htaccess` and `api/` folder).
4. In cPanel → *Select PHP Version* → *Options*, set `upload_max_filesize` to 10M and `post_max_size` to 12M.
5. Open the site and press `Ctrl+F5`.

Every update then means repeating the upload by hand, which is why a VPS with `update.sh` is recommended.
