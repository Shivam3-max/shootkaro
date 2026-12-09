# Putting ShootKaro live on shootkaro.relytask.com

> Deploying on Hostinger Business hosting: follow `docs/HOSTINGER-DEPLOY-PLAN.md` (it replaces this guide for Hostinger).

The app is one Node.js process plus one SQLite file. Any server that runs Node 22.5+ and keeps a file on disk works.

## 1. Server (recommended: a small VPS, e.g. Hostinger / DigitalOcean / AWS Lightsail, Ubuntu)

```bash
# on the server
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx
sudo npm i -g pm2
git clone <your repo> shootkaro && cd shootkaro     # or copy the folder (without node_modules, .env, server/data)
npm ci && npm run build
cp .env.example .env && nano .env                    # fill every value (see below)
pm2 start "npm start" --name shootkaro && pm2 save && pm2 startup
```

`.env` must have: `NODE_ENV=production`, `PORT=3891`, a long random `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
the Razorpay keys and an OTP provider. In production the app refuses demo payments, so Razorpay keys are required.

## 2. DNS (where relytask.com's DNS is managed — GoDaddy / Hostinger / Cloudflare)
Add an **A record**: name `shootkaro` → your server's IP. (If you use Render/Railway instead, add a **CNAME** `shootkaro` → the host they give you.)

## 3. Nginx + free SSL
```nginx
server {
  server_name shootkaro.relytask.com;
  location / { proxy_pass http://127.0.0.1:3891; proxy_set_header Host $host; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
}
```
```bash
sudo certbot --nginx -d shootkaro.relytask.com
```

## 4. Razorpay
1. Dashboard → Account & Settings → API keys. Test first with `rzp_test_…` keys, then switch to `rzp_live_…`.
2. Dashboard → Webhooks → Add: `https://shootkaro.relytask.com/api/razorpay/webhook`, events `payment.captured`, `order.paid`, `payment.failed`. Put the secret in `RAZORPAY_WEBHOOK_SECRET`.
3. The account is approved for relytask.com. If Razorpay asks, add `shootkaro.relytask.com` under Website/App details. The site already has the Terms, Privacy, Refund and Contact pages they check.

## 5. Login OTP (customers + partners)
- **MSG91** (SMS): DLT-registered OTP template → `OTP_PROVIDER=msg91`, `MSG91_AUTHKEY`, `MSG91_TEMPLATE_ID`.
- **Twilio WhatsApp** (already used by RelyTask): `OTP_PROVIDER=twilio_whatsapp` + the Twilio keys and an approved WhatsApp sender.

## 6. Before launch checklist
- Admin → Settings: WhatsApp number, support phone, email, legal name, address, GSTIN (if registered).
- Admin → Events & pricing → Edit samples: paste real .mp4 links of your best reels (they play inline on the homepage).
- Approve at least 2 creator partners per live city, and set each city's "min shoots at the same time".
- Make one ₹1 test booking with live keys and refund it from the admin.
- Back up `$DATA_DIR/shootkaro.db` daily (`npm run backup`) (e.g. a cron `sqlite3 … ".backup …"` to cloud storage).
