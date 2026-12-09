# ShootKaro: audit and Hostinger Business deployment plan

Target: **https://shootkaro.relytask.com** on **Hostinger Business web hosting** (hPanel → Websites → Node.js Web App)
Audited 9 Dec 2026 at commit `aa838f9`. Security fixes were applied the same day (see §3).

## 1. What the app is

| Item | Detail |
|---|---|
| Frontend | React 18 + Vite SPA (customer site, `/partner`, `/admin`), built into `dist/` |
| Backend | One Express 4 process (`server/index.js`) that serves the API and `dist/`. Start with `npm start` |
| Database | SQLite file `shootkaro.db` via the built-in `node:sqlite` module, inside `DATA_DIR` (default `./data`, same convention as Travel Bellz) |
| Payments | Razorpay Orders + Checkout, signature check, webhook backup |
| Login | Customers and partners: phone OTP (MSG91 SMS or Twilio WhatsApp). Admin: email + password |
| Runtime need | **Node 22.13+ or 24.x.** Hostinger offers 22.x and 24.x; pick **24.x** |
| Background jobs | None. The app tolerates Hostinger idling it and waking it on the next request |
| State that must persist | `DATA_DIR` (the database with its `-wal`/`-shm` files, and `backups/`). In production it must point **outside** the deploy directory |

## 2. End-to-end test results (all roles)

The test runs against the production build on a throwaway database, with demo payments and dev-mode OTP: `npm run test:e2e -- http://localhost:PORT`.
It needs a **non-production** instance, because it reads the login code the server returns in dev mode. It is in `scripts/e2e-test.mjs`.

**Before the fixes:** 100/102 passed. The 2 security probes failed.
**After the fixes: 114/114 pass**, including 12 new checks for the fixes. With monthly plans and the after-shoot balance added: **149/149 pass** (33 new checks).

| Role | Flows verified |
|---|---|
| Visitor | Home page, SPA deep links, config, 40 events / 4 packages, slots per city (live vs "soon"), waitlist and custom-quote leads, input validation |
| Customer | OTP login (wrong code rejected, then the right code still works), quote with add-ons + `FIRST300`, quote-only events blocked, booking, ₹999 advance, bad signature and other customer's payment rejected, double verification not double-counted, first-booking coupon refused next time, edit brief, start code hidden until creator assigned, files locked until balance paid, balance payment unlocks files, 1 free revision (2nd refused), 5★ review → completed, reschedule once (2nd refused), cancel >48 h → 100 % refund due, payment after cancel → flagged for refund |
| Partner | Apply (duplicate refused), OTP refused for unknown number, pending partner can't take jobs, offer → accept, address/contact hidden until accepted, other partner can't accept, can't block a date with a job, en route, wrong start code rejected, start, end with extra hour (payout + customer balance updated), https-only raw links, job board claim (2nd claim refused), earnings pending → paid |
| Admin | Auth required, wrong password rejected, customer cookie can't reach admin, overview KPIs, approve partners (notes hidden from partner), candidate list, offer job, deliver, re-deliver after revision, feature review (first name only on homepage), payouts, refund, manual booking with custom price, offline payment, internal note, coupon CRUD, catalog/settings whitelists, 5 CSV exports, calendar, leads, team (ops can't add team) |
| UI | Home, booking and admin pages render under the new security headers, with no policy violations and web fonts loading |
| Production mode | Refuses to start without `SESSION_SECRET` (≥32 chars), Razorpay keys + webhook secret and a real OTP provider. A forged admin cookie returns 401. HSTS/CSP headers are sent |

## 3. Audit findings and status

| # | Severity | Finding | Status |
|---|---|---|---|
| C1 | **Critical** | Without `SESSION_SECRET`, the cookie-signing key was guessable, and a forged admin cookie got full owner access in production | **Fixed:** production exits at startup unless `SESSION_SECRET` is ≥32 chars |
| H1 | **High** | Stored XSS: `javascript:` links in the customer's reference/map link (and partner portfolio) showed up as clickable links in the admin and partner screens | **Fixed:** the API accepts only http(s) links in every endpoint that saves them (bare `insta.com/x` becomes `https://`). The UI also checks each link with a `safeUrl()` guard |
| H2 | **High** | In production without an OTP provider, the site ran but nobody could log in | **Fixed:** production exits with a clear list of the missing `.env` values (OTP provider and its keys, Razorpay keys, webhook secret) |
| M1 | Medium | No security headers | **Fixed:** CSP (allows Razorpay + Google Fonts), X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS in production |
| M2 | Medium | Login codes were rate-limited only per IP, so anyone could run up the SMS bill | **Fixed:** per number 30 s apart and 5 per hour, plus a site-wide daily cap (`OTP_DAILY_CAP`, default 1000) |
| M3 | Medium | Rate limits depend on getting the real client IP through the proxy | **Made configurable:** `TRUST_PROXY` (default 1). `/api/admin/me` now reports `client_ip` so you can check it after deploy (§6) |
| M4 | Medium | Paying an old checkout after cancelling took the money with no refund flagged | **Fixed:** the booking stays cancelled, the amount is added to `refund_due`, and it is logged |
| L1 | Low | Reschedule kept the partner even when the new time clashed with their other jobs | **Fixed:** the partner is released if there's a clash, and the booking goes back to "needs a partner" |
| L2 | Low | Admin cancel flagged a refund on unpaid bookings | **Fixed** |
| L3 | Low | CSV exports allowed spreadsheet formula injection | **Fixed:** formula-like cells are prefixed with `'` |
| — | Info | `engines` said Node ≥22.5 (SQLite needs a flag before 22.13) | **Fixed:** `>=22.13` |
| M5 | Medium | `react-router-dom@6.30` has open advisories (open-redirect/ReDoS; the SSR ones don't apply) | Open. Upgrading to v7 is a breaking change; the practical risk is low. Do it after launch |
| L4 | Low | The `ops` admin role can do everything except add team members (settings, refunds, pricing) | Open. A product decision |
| L5 | Low | A pending partner can read open job details by code (address hidden) | Open |
| L6 | Low | `npm run dev` doesn't work on Windows (`VAR=x` syntax). Hosting isn't affected | Open. Add `cross-env` |
| L7 | Info | Rate-limit state is kept in memory. Run one instance only | By design |

## 4. Deployment on Hostinger Business

### Phase 1: start the slow items now (they take days)
1. **MSG91 DLT**: register the entity + OTP template (or get Twilio WhatsApp sender approval). **The app won't start in production without an OTP provider.**
2. **Razorpay**: get the test keys now. Add `shootkaro.relytask.com` under Website/App details on the RelyTask account. Get the live keys later.

### Phase 2 (with the Hostinger plugin): deploy settings
With the Hostinger Connector plugin installed and signed in, Claude deploys through `hosting_deploy`. Use these settings:

| Setting | Value |
|---|---|
| Source | Git `Shivam3-max/shootkaro`, branch `main`, `type: "nodejs"`. GitHub must be connected once in hPanel (Websites → Manage → Advanced → Git) |
| App type | `express` |
| Build script | `build` (runs `vite build` → `dist/`) |
| Entry file | `server/index.js` (also `"main"` in package.json) |
| Node version | `24` (22.13+ also works) |
| Package manager | `npm` |

- **Environment variables:** use `hosting_nodejs_replace-environment-variables`. It replaces the **whole** set, so always send every key.
- **Subdomain and SSL:**
  1. `hosting_websites_add-domain` (`type: "subdomain"`).
  2. DNS record via `dns_records_update` with `overwrite: false`.
  3. `hosting_ssl_install`, then `httpsRedirect: true`.
- **Build check:** poll `hosting_get-deployment` until `completed`.

A clean `NODE_ENV=production npm ci && npm run build && node server/index.js` rehearsal passes. Vite is in `dependencies`, so the build works even if the host skips devDependencies.

### Phase 2 (manual alternative): create the Web App
1. Push this repo to GitHub (private).
2. hPanel → **Websites → Add website → Node.js Web App** → **Import Git repository** (or upload a zip without `node_modules`, `dist`, `.env` or `server/data`).
3. Build settings:
   - Node version **24.x**
   - Install `npm ci`
   - Build `npm run build`
   - Start `npm start`
   - Entry `server/index.js`
4. Domain: attach **`shootkaro.relytask.com`**. If relytask.com's DNS is on Hostinger, hPanel creates the record. If DNS is elsewhere, add the CNAME/A record hPanel shows you. Turn on **SSL** (free Let's Encrypt) and force HTTPS.
5. **Environment variables** (Web App → Settings → Environment variables). See `.env.example`:

```
NODE_ENV=production
SESSION_SECRET=<node -e "console.log(require('crypto').randomBytes(48).toString('hex'))">
ADMIN_EMAIL=<owner email>
ADMIN_PASSWORD=<16+ chars, used on first start only>
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=<random>
OTP_PROVIDER=msg91
MSG91_AUTHKEY=...
MSG91_TEMPLATE_ID=...
```
`DATA_DIR` is optional: left unset, production uses `~/shootkaro-data`. Under Hostinger's app runner `~` is the **site folder**, so it is `/home/u642336789/domains/<site domain>/shootkaro-data` (outside `hbuilds/` and `public_html`, created on first start).
Leave `PORT` unset unless hPanel says otherwise; Hostinger usually supplies it. Leave `HOST` unset.

6. **Data folder.** Nothing to set up: by default the app creates `shootkaro-data/shootkaro.db` in the site folder on first start. Set `DATA_DIR` only to move it somewhere else outside the deploy directory.
7. Deploy. Check the runtime logs for `ShootKaro API on … payments: test · otp: msg91`. If it says `Not starting — fix .env`, the log lists exactly which values are missing.

### Phase 3: persistence test (must pass before taking real bookings)
1. Log in to `/admin`, create a manual booking, and note its code.
2. **Redeploy** the app from hPanel. Then **restart** it. The booking must still be there both times.
3. In SSH, `ls -la $DATA_DIR` should show `shootkaro.db` (+ `-wal`/`-shm`).
4. If the booking disappears, `DATA_DIR` isn't set or points inside the deploy directory. Fix it before going further.

### Phase 4: backups
1. **Set up (2026-12-09):** account cron, daily `45 21 * * *` (server time is UTC, so 03:15 IST). Cron starts in `/home/u642336789`, so the paths are relative:
   ```
   /usr/bin/env DATA_DIR=domains/<site domain>/shootkaro-data /opt/alt/alt-nodejs24/root/bin/node domains/<site domain>/hbuilds/current/nodejs/scripts/backup-db.mjs
   ```
   `hbuilds/current` always points at the live deploy; `/opt/alt/alt-nodejs24/root/bin/node` is the Node the app runs on (see `public_html/.htaccess`). Hostinger limits cron commands to 255 characters and the shorter `cd … &&` form did not run, so keep it as one command.
   This makes a consistent copy while the app runs, runs an integrity check, and keeps 14 days in `$DATA_DIR/backups/`. The last run's output is in hPanel → Cron Jobs → View output.
2. If the website's domain folder changes (e.g. it is recreated under another name), update both paths in the cron.
3. Off-site: Business plans include Hostinger's own file backups. Check in hPanel → Files → Backups that the `DATA_DIR` folder is included. Also download a copy weekly, or sync it to Google Drive.

### Phase 5: Razorpay webhook
Razorpay Dashboard → Webhooks → Add `https://shootkaro.relytask.com/api/razorpay/webhook`. Select the events `payment.captured`, `order.paid` and `payment.failed`. Use the same secret as `RAZORPAY_WEBHOOK_SECRET`.

## 5. Acceptance testing on the live subdomain (Razorpay **test** keys)

1. **Automated pre-flight (optional, over SSH):** in the app folder, start a throwaway non-production copy and test it. Then stop it and delete `/tmp/sk-e2e`:
   ```
   PORT=3897 DATA_DIR=/tmp/sk-e2e node server/index.js &
   npm run test:e2e -- http://127.0.0.1:3897
   ```
   If Hostinger blocks extra processes, skip this; the same test already passes locally.
2. **Infra checks:**
   - `curl -I https://shootkaro.relytask.com` shows `content-security-policy` and `strict-transport-security`.
   - `http://` redirects to `https://`.
3. **Proxy/IP check (M3):** log in to admin and open `https://shootkaro.relytask.com/api/admin/me`. `client_ip` must be **your** public IP.
   - If it shows a Hostinger/internal IP, set `TRUST_PROXY=2` and redeploy, then check again.
   - If it's still wrong, set `TRUST_PROXY=true`, which trusts the leftmost IP (less safe, but avoids all users sharing one limit).
4. **Manual walkthrough with real phones:**
   - *Customer:* the code arrives by SMS → book Essential with `FIRST300`, advance → Razorpay test card/UPI → confirmed.
   - *Partner:* apply on /join → admin approves → partner logs in.
   - *Admin to delivery:* offer the job → partner accepts → customer sees the creator and start code → en route → start with code → end with 1 extra hour → paste a raw link → admin delivers → files locked → customer pays balance → unlocked → revision → re-deliver → review → feature → payout marked paid.
   - *Cancel path:* second booking → customer cancels → admin refund → the refund shows in the Razorpay dashboard.
   - **Watch the browser console for "Content Security Policy" errors during Razorpay checkout.** If Razorpay loads anything new, add that host to the CSP in `server/index.js`.
5. **Webhook:** pay, then close the tab before the success screen. The booking must still confirm, via the webhook.
6. **Mobile:** test the booking flow on Android Chrome and iOS Safari, including the UPI app hand-off.

## 6. Go-live
1. Admin → Settings: support phone, WhatsApp, email, address, legal name, GSTIN (Razorpay checks the Contact/Terms pages). Add real reels. Have at least 2 approved partners per live city, and set each city's `min_slots`.
2. Remove test data: stop the app, run `npm run seed:reset` over SSH with the same `DATA_DIR` (**this wipes everything, including admins**), then start the app and change the admin password.
3. Switch to `rzp_live_` keys and the live webhook secret → redeploy. Make one small real payment and refund it from admin.
4. Monitoring: set UptimeRobot (free) on `https://shootkaro.relytask.com/api/health`. Check the Web App logs daily for the first week.
5. **Rollback:** redeploy the previous commit from hPanel. If data is damaged, stop the app, copy last night's backup over `shootkaro.db` (delete the `-wal`/`-shm` files), and start it again.

## 7. If Business hosting falls short
Move to a Hostinger VPS (KVM 1) if any of these happen:
- the persistence test fails
- cron can't run Node 22.13+
- the app gets killed under load

The app needs nothing Hostinger-specific: Node 24 + nginx + certbot + PM2, with `HOST=127.0.0.1` and the same `.env`. The old `DEPLOY.md` covers it.
