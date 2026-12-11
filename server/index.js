import './env.js';
import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, all, one, byId, insert, update, getSettings, setSettings, now, tx } from './db.js';
import { seed } from './seed.js';
import {
  IS_PROD, IS_UAT, checkPassword, hashPassword, setSession, clearSession, sessionOf, normPhone, otpHash, sendOtp,
} from './auth.js';
import { rzp, createOrder, verifySignature, verifyWebhook, refund as rzpRefund, fetchPayment } from './razorpay.js';
import {
  STATUS, LIVE, SHOOT_DONE, at, istDate, quote, slots, refundFor, balanceOf, addWorkingHours, bookingEnd,
  subView, planFor, creditsUsed, activateSubscription,
} from './logic.js';

process.env.TZ = 'Asia/Kolkata';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.API_PORT || process.env.PORT || 3891);

// Production must be able to take payments and send login codes; otherwise the site looks fine but nobody can use it.
// UAT (APP_MODE=uat) skips this: payments run in demo mode and login codes are shown on screen.
if (IS_UAT) console.warn('[startup] APP_MODE=uat — demo payments, on-screen login codes, not indexed. Not for real customers.');
if (IS_PROD && !IS_UAT) {
  const env = process.env, problems = [];
  if (!rzp.configured) problems.push('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required.');
  if (!env.RAZORPAY_WEBHOOK_SECRET) problems.push('RAZORPAY_WEBHOOK_SECRET is required (backup payment confirmation).');
  const otp = env.OTP_PROVIDER || 'console';
  if (otp === 'msg91' && !(env.MSG91_AUTHKEY && env.MSG91_TEMPLATE_ID)) problems.push('OTP_PROVIDER=msg91 needs MSG91_AUTHKEY and MSG91_TEMPLATE_ID.');
  else if (otp === 'twilio_whatsapp' && !(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM)) problems.push('OTP_PROVIDER=twilio_whatsapp needs the TWILIO_* values.');
  else if (!['msg91', 'twilio_whatsapp'].includes(otp)) problems.push('OTP_PROVIDER must be msg91 or twilio_whatsapp in production (console only prints codes to the log).');
  if (problems.length) {
    console.error('[startup] Not starting — fix .env:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
}

seed();

const app = express();
// Number of proxies in front of the app (Hostinger / nginx = 1). Rate limits key on the client IP this yields.
const TRUST = process.env.TRUST_PROXY;
app.set('trust proxy', TRUST === undefined ? 1 : /^\d+$/.test(TRUST) ? Number(TRUST) : TRUST === 'true' ? true : TRUST === 'false' ? false : TRUST);
app.disable('x-powered-by');

// Security headers. The CSP allows only this site, Razorpay checkout and Google Fonts; media may come from any https host (sample reels).
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com",
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  });
  if (IS_PROD) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (IS_UAT) res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// Razorpay webhook needs the raw body, so it is registered before express.json()
app.post('/api/razorpay/webhook', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
  if (!verifyWebhook(req.body, req.headers['x-razorpay-signature'])) return res.status(400).json({ ok: false });
  try {
    const evt = JSON.parse(req.body.toString());
    const p = evt?.payload?.payment?.entity;
    if (p && ['payment.captured', 'order.paid'].includes(evt.event)) markPaid(p.order_id, p.id, p.method, 'webhook');
    if (p && evt.event === 'payment.failed') {
      db.prepare(`UPDATE payments SET status = 'failed' WHERE rzp_order_id = ? AND status = 'created'`).run(p.order_id);
    }
  } catch (e) { console.error('[webhook]', e.message); }
  res.json({ ok: true });
});

app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------- helpers
const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : v ?? null);
const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
/** A web link typed by a user: empty → null, "insta.com/x" → "https://insta.com/x", anything not http(s) (javascript:, data:…) → error. */
const link = (v, label = 'link', max = 600) => {
  const s = clean(v, max);
  if (!s) return null;
  const u = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s.replace(/^\/+/, '');
  let ok = false;
  try { const p = new URL(u); ok = ['http:', 'https:'].includes(p.protocol) && p.hostname.includes('.'); } catch {}
  if (!ok) throw fail(`Please enter a valid web ${label} (starting with https://).`);
  return u;
};
const ah = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res, next)).catch((e) => {
  if (!e.status) console.error(e);
  res.status(e.status || 400).json({ error: e.message || 'Something went wrong' });
});
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

const hits = new Map();
const limit = (max, windowMs) => (req, res, next) => {
  const k = req.ip + req.path; const t = Date.now();
  const arr = (hits.get(k) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) return res.status(429).json({ error: 'Too many attempts. Please wait a minute and try again.' });
  arr.push(t); hits.set(k, arr); next();
};
setInterval(() => hits.clear(), 10 * 60000).unref();

const needCustomer = (req, res, next) => {
  const s = sessionOf(req, 'customer');
  const c = s && byId('customers', s.id);
  if (!c) return res.status(401).json({ error: 'Please log in to continue.' });
  req.customer = c; next();
};
const needShooter = (req, res, next) => {
  const s = sessionOf(req, 'shooter');
  const p = s && byId('shooters', s.id);
  if (!p) return res.status(401).json({ error: 'Please log in to continue.' });
  req.shooter = p; next();
};
const needApproved = (req, res, next) => {
  if (req.shooter.status !== 'approved') return res.status(403).json({ error: 'Your partner profile is not active yet.' });
  next();
};
const needAdmin = (req, res, next) => {
  const s = sessionOf(req, 'admin');
  const a = s && byId('admins', s.id);
  if (!a) return res.status(401).json({ error: 'Admin login required.' });
  req.admin = a; next();
};

function logEvent(booking_id, type, text, actor = 'system') {
  insert('booking_events', { booking_id, type, text, actor, at: now() });
}
function newCode() {
  for (;;) {
    const c = 'SK' + crypto.randomInt(100000, 999999);
    if (!one('bookings', 'WHERE code = ?', [c])) return c;
  }
}
function newSubCode() {
  for (;;) {
    const c = 'SP' + crypto.randomInt(100000, 999999);
    if (!one('subscriptions', 'WHERE code = ?', [c])) return c;
  }
}
const otp4 = () => String(crypto.randomInt(1000, 9999));

function hydrate(b) {
  if (!b) return b;
  const ev = byId('event_types', b.event_type_id);
  const pkg = byId('packages', b.package_id);
  const city = byId('cities', b.city_id);
  return {
    ...b,
    event: ev ? { id: ev.id, name: ev.name, icon: ev.icon, slug: ev.slug, shotlist: ev.shotlist } : null,
    package: pkg ? { id: pkg.id, name: pkg.name, hours: pkg.hours, deliverables: pkg.deliverables } : null,
    city: city ? { id: city.id, name: city.name } : null,
    status_label: STATUS[b.status] || b.status,
    plan: b.subscription_id ? (({ code, plan_name }) => ({ code, name: plan_name }))(byId('subscriptions', b.subscription_id) || {}) : null,
    balance: balanceOf(b),
    total_hours: (b.hours || 0) + (b.extra_hours || 0),
  };
}

function publicSettings() {
  const s = getSettings();
  const keys = ['brand_name', 'brand_tagline', 'parent', 'support_phone', 'whatsapp', 'support_email', 'business_address',
    'legal_name', 'gstin', 'sla_hours', 'express_sla_hours', 'work_start', 'work_end', 'advance_amount', 'allow_advance',
    'min_lead_hours', 'booking_window_days', 'revision_days', 'free_revisions', 'reschedule_cutoff_hours',
    'cancel_full_refund_hours', 'cancel_half_refund_hours', 'raw_upload_hours'];
  return Object.fromEntries(keys.map((k) => [k, s[k]]));
}

function markPaid(orderId, paymentId, method, via) {
  return tx(() => {
    const pay = one('payments', 'WHERE rzp_order_id = ?', [orderId]);
    if (!pay) return null;
    if (pay.status === 'paid') return pay;
    update('payments', pay.id, { status: 'paid', rzp_payment_id: paymentId, method: method || null, paid_at: now() });
    if (pay.subscription_id) {
      const sub = byId('subscriptions', pay.subscription_id);
      if (sub.status === 'pending_payment') {
        update('subscriptions', sub.id, { ...activateSubscription(sub), paid: (sub.paid || 0) + pay.amount, paid_at: now(), updated_at: now() });
      } else {
        // Paid on an old checkout for a plan that was cancelled or already paid: keep the money visible for a refund.
        update('subscriptions', sub.id, { paid: (sub.paid || 0) + pay.amount, cancel_reason: [sub.cancel_reason, `Extra payment ₹${pay.amount} received — refund it`].filter(Boolean).join(' · '), updated_at: now() });
      }
      return byId('payments', pay.id);
    }
    const b = byId('bookings', pay.booking_id);
    const paid = (b.paid || 0) + pay.amount;
    const patch = { paid, updated_at: now() };
    if (b.status === 'cancelled') {
      // Paid on an old checkout after the booking was cancelled: keep it cancelled and flag the money for refund.
      patch.refund_due = (b.refund_due || 0) + pay.amount;
      patch.refund_status = 'pending';
    }
    if (b.status === 'pending_payment') {
      patch.status = 'confirmed';
      if (b.coupon_code) db.prepare('UPDATE coupons SET used = used + 1 WHERE code = ?').run(b.coupon_code);
    }
    update('bookings', b.id, patch);
    logEvent(b.id, 'payment', `Payment of ₹${pay.amount} received (${pay.kind}${pay.demo ? ', demo' : ''})`, via);
    if (b.status === 'cancelled') logEvent(b.id, 'status', `Payment arrived after cancellation — ₹${pay.amount} marked for refund`, 'system');
    if (b.status === 'pending_payment') logEvent(b.id, 'status', 'Booking confirmed', 'system');
    return byId('payments', pay.id);
  });
}

// ---------------------------------------------------------------- public
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/config', (req, res) => {
  const reviews = db.prepare(`SELECT r.rating, r.text, r.created_at, c.name, e.name event FROM reviews r
    JOIN customers c ON c.id = r.customer_id JOIN bookings b ON b.id = r.booking_id
    LEFT JOIN event_types e ON e.id = b.event_type_id WHERE r.featured = 1 ORDER BY r.id DESC LIMIT 12`).all()
    .map((r) => ({ ...r, name: (r.name || 'Customer').split(' ')[0] }));
  res.json({
    settings: publicSettings(),
    events: all('event_types', 'WHERE active = 1 ORDER BY sort'),
    packages: all('packages', 'WHERE active = 1 AND price > 0 AND hours > 0 AND name IS NOT NULL ORDER BY sort'),
    addons: all('addons', 'WHERE active = 1 ORDER BY sort'),
    plans: all('plans', 'WHERE active = 1 ORDER BY sort').map((p) => {
      const pkg = byId('packages', p.package_id);
      return { ...p, package: pkg ? { id: pkg.id, name: pkg.name, hours: pkg.hours, price: pkg.price } : null };
    }),
    cities: all('cities', 'ORDER BY sort').map(({ min_slots, ...c }) => c),
    showcase: all('showcase', 'WHERE active = 1 ORDER BY sort'),
    reviews,
    payments: { mode: rzp.configured ? (rzp.live ? 'live' : 'test') : rzp.demo ? 'demo' : 'off', key: rzp.keyId || null },
  });
});

app.get('/api/slots', (req, res) => {
  res.json(slots({ city_id: int(req.query.city_id), date: clean(req.query.date, 10), hours: Number(req.query.hours) || 2 }));
});

app.post('/api/quote', (req, res) => {
  const s = sessionOf(req, 'customer');
  try {
    const plan = req.body?.use_plan ? planFor(s?.id, clean(req.body.date, 10)) : null;
    const q = quote({ ...req.body, customer_id: s?.id, credit: plan?.credit_value || 0 });
    res.json({ lines: q.lines, subtotal: q.subtotal, discount: q.discount, coupon: q.coupon, couponError: q.couponError, credit: q.credit, total: q.total, hours: q.hours,
      plan: plan ? { code: plan.code, name: plan.plan_name, left: plan.left, ends_on: plan.ends_on } : null });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/leads', limit(8, 60000), ah((req, res) => {
  const b = req.body || {};
  const phone = normPhone(b.phone);
  if (!clean(b.name) || !phone) throw fail('Please share your name and a valid 10-digit mobile number.');
  insert('leads', {
    kind: ['waitlist', 'custom', 'contact', 'corporate'].includes(b.kind) ? b.kind : 'contact',
    name: clean(b.name, 80), phone, email: clean(b.email, 120), city: clean(b.city, 60),
    message: clean(b.message, 1500), created_at: now(),
  });
  res.json({ ok: true });
}));

// Shoot partner application
app.post('/api/join', limit(5, 60000), ah((req, res) => {
  const b = req.body || {};
  const phone = normPhone(b.phone);
  if (!clean(b.name) || !phone) throw fail('Name and a valid 10-digit mobile number are required.');
  if (!byId('cities', int(b.city_id))) throw fail('Please choose your city.');
  if (!b.agree) throw fail('Please accept the partner terms.');
  const exists = one('shooters', 'WHERE phone = ?', [phone]);
  if (exists) throw fail('This number is already registered. Log in to the partner app to check your status.');
  const arr = (v, n = 20) => (Array.isArray(v) ? v.map((x) => clean(String(x), 200)).filter(Boolean).slice(0, n) : []);
  insert('shooters', {
    name: clean(b.name, 80), phone, email: clean(b.email, 120), city_id: int(b.city_id), areas: arr(b.areas),
    skills: arr(b.skills), languages: arr(b.languages), portfolio: arr(b.portfolio, 6).map((u) => link(u, 'portfolio link')),
    gear: { camera: clean(b.gear?.camera, 120), phone: clean(b.gear?.phone, 120), lenses: clean(b.gear?.lenses, 200),
      extras: arr(b.gear?.extras), editing: clean(b.gear?.editing, 120) },
    experience: clean(b.experience, 40), bio: clean(b.bio, 1000), has_vehicle: b.has_vehicle ? 1 : 0,
    status: 'pending', created_at: now(),
  });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- OTP login (customers + partners)
app.post('/api/auth/otp', limit(5, 60000), ah(async (req, res) => {
  const role = req.body.role === 'shooter' ? 'shooter' : 'customer';
  const phone = normPhone(req.body.phone);
  if (!phone) throw fail('Enter a valid 10-digit Indian mobile number.');
  if (role === 'shooter' && !one('shooters', 'WHERE phone = ?', [phone])) throw fail('No partner account for this number. Apply on the Join page first.');
  // Each code costs money to send: limit per number (30 s apart, 5 an hour) and per day overall.
  const t = Date.now();
  const last = db.prepare('SELECT MAX(at) at, COUNT(*) n FROM otp_sends WHERE phone = ? AND at > ?').get(phone, t - 3600000);
  if (last.at && t - last.at < 30000) throw fail(`Please wait ${Math.ceil((30000 - (t - last.at)) / 1000)} seconds before asking for a new code.`, 429);
  if (last.n >= 5) throw fail('Too many codes requested for this number. Please try again in an hour.', 429);
  const cap = Number(process.env.OTP_DAILY_CAP) || 1000;
  if (db.prepare('SELECT COUNT(*) n FROM otp_sends WHERE at > ?').get(t - 864e5).n >= cap) {
    console.error('[otp] daily cap reached', cap);
    throw fail('Login codes are temporarily unavailable. Please contact support.', 503);
  }
  db.prepare('DELETE FROM otp_sends WHERE at < ?').run(t - 2 * 864e5);
  db.prepare('INSERT INTO otp_sends (phone, at) VALUES (?, ?)').run(phone, t);
  const code = String(crypto.randomInt(100000, 999999));
  db.prepare(`INSERT INTO otps (phone, role, code_hash, expires, attempts) VALUES (?, ?, ?, ?, 0)
    ON CONFLICT(phone, role) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, attempts = 0`)
    .run(phone, role, otpHash(phone, role, code), Date.now() + 10 * 60000);
  const r = await sendOtp(phone, code, getSettings().brand_name || 'ShootKaro');
  res.json({ ok: true, devCode: r.devCode });
}));

app.post('/api/auth/verify', limit(10, 60000), ah((req, res) => {
  const role = req.body.role === 'shooter' ? 'shooter' : 'customer';
  const phone = normPhone(req.body.phone);
  const code = String(req.body.code || '').trim();
  const row = phone && db.prepare('SELECT * FROM otps WHERE phone = ? AND role = ?').get(phone, role);
  if (!row || row.expires < Date.now()) throw fail('This code has expired. Please request a new one.');
  if (row.attempts >= 5) throw fail('Too many wrong attempts. Please request a new code.');
  if (otpHash(phone, role, code) !== row.code_hash) {
    db.prepare('UPDATE otps SET attempts = attempts + 1 WHERE phone = ? AND role = ?').run(phone, role);
    throw fail('That code is not right. Please check and try again.');
  }
  db.prepare('DELETE FROM otps WHERE phone = ? AND role = ?').run(phone, role);
  if (role === 'shooter') {
    const p = one('shooters', 'WHERE phone = ?', [phone]);
    setSession(res, 'shooter', { id: p.id });
    return res.json({ ok: true, shooter: p });
  }
  let c = one('customers', 'WHERE phone = ?', [phone]);
  if (!c) {
    const id = insert('customers', { phone, name: clean(req.body.name, 80) || null, email: clean(req.body.email, 120), created_at: now() });
    c = byId('customers', id);
  } else if (!c.name && req.body.name) {
    update('customers', c.id, { name: clean(req.body.name, 80) }); c = byId('customers', c.id);
  }
  setSession(res, 'customer', { id: c.id });
  res.json({ ok: true, customer: c });
}));

app.post('/api/auth/logout', (req, res) => {
  clearSession(res, req.body?.role === 'shooter' ? 'shooter' : 'customer');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const s = sessionOf(req, 'customer');
  res.json({ customer: (s && byId('customers', s.id)) || null });
});
app.patch('/api/me', needCustomer, (req, res) => {
  update('customers', req.customer.id, { name: clean(req.body.name, 80) || req.customer.name, email: clean(req.body.email, 120) });
  res.json({ customer: byId('customers', req.customer.id) });
});

// ---------------------------------------------------------------- customer bookings
app.post('/api/bookings', needCustomer, limit(10, 60000), ah((req, res) => {
  const b = req.body || {};
  const ev = byId('event_types', int(b.event_type_id));
  if (!ev || !ev.active) throw fail('Please choose what you are celebrating.');
  if (ev.quote_only) throw fail('This event needs a custom quote — please send an enquiry instead.');
  const plan = b.use_plan ? planFor(req.customer.id, clean(b.date, 10)) : null;
  if (b.use_plan && !plan) throw fail('Your plan has no shoots left for that date. Pick a date inside your plan month, or pay for this shoot.');
  const q = quote({ package_id: int(b.package_id), addons: b.addons, coupon_code: plan ? null : b.coupon_code, customer_id: req.customer.id, credit: plan?.credit_value || 0 });
  if (!plan && b.coupon_code && q.couponError) throw fail(q.couponError);
  const city = byId('cities', int(b.city_id));
  if (!city || city.status !== 'live') throw fail('We are not live in this city yet.');
  const date = clean(b.date, 10), start = clean(b.start_time, 5);
  const sl = slots({ city_id: city.id, date, hours: q.hours });
  if (!sl.open) throw fail(sl.reason);
  if (!sl.slots.find((x) => x.time === start && x.available)) throw fail('That time slot was just taken. Please choose another.');
  if (!clean(b.address, 400) || clean(b.address, 400).length < 8) throw fail('Please add the full venue address.');
  const phone = normPhone(b.contact_phone) || req.customer.phone;
  const s = getSettings();
  const mode = plan ? 'plan' : b.payment_mode === 'advance' && s.allow_advance && q.total > s.advance_amount ? 'advance' : 'full';
  const covered = plan && q.total === 0; // fully paid by the plan: confirmed straight away
  if (clean(b.name) && !req.customer.name) update('customers', req.customer.id, { name: clean(b.name, 80) });
  if (clean(b.email) && !req.customer.email) update('customers', req.customer.id, { email: clean(b.email, 120) });

  const id = insert('bookings', {
    code: newCode(), customer_id: req.customer.id, event_type_id: ev.id, package_id: q.pkg.id, city_id: city.id,
    area: clean(b.area, 80), address: clean(b.address, 400), pincode: clean(b.pincode, 6), map_link: link(b.map_link, 'map link', 400),
    date, start_time: start, hours: q.hours, addons: q.addons, guests: clean(b.guests, 20),
    contact_name: clean(b.contact_name, 80) || clean(b.name, 80) || req.customer.name, contact_phone: phone,
    contact_email: clean(b.email, 120) || req.customer.email, occasion_for: clean(b.occasion_for, 120),
    notes: clean(b.notes, 1500), style: clean(b.style, 80), music: clean(b.music, 200), must_capture: clean(b.must_capture, 1500),
    reference_link: link(b.reference_link, 'reference link', 400), subtotal: q.subtotal, discount: q.discount, coupon_code: q.coupon,
    total: q.total, payment_mode: mode, payout: q.payout, start_otp: otp4(), status: covered ? 'confirmed' : 'pending_payment',
    subscription_id: plan?.id ?? null, credit: q.credit, credit_used: plan ? 1 : 0,
    source: clean(b.source, 60) || 'web', created_at: now(), updated_at: now(),
  });
  logEvent(id, 'created', `Booking created — ${ev.name}, ${q.pkg.name}`, 'customer');
  if (plan) logEvent(id, 'payment', `1 ${plan.plan_name} plan shoot used (${plan.code}, worth ₹${q.credit})${q.total ? ` — ₹${q.total} to pay for extras` : ''}`, 'customer');
  if (covered) logEvent(id, 'status', 'Booking confirmed', 'system');
  res.json({ booking: hydrate(byId('bookings', id)) });
}));

function myBooking(req) {
  const b = one('bookings', 'WHERE code = ? AND customer_id = ?', [req.params.code, req.customer.id]);
  if (!b) throw fail('Booking not found', 404);
  return b;
}
function customerView(b) {
  const h = hydrate(b);
  const sh = b.shooter_id && ['scheduled', 'en_route', 'shooting', 'editing', 'delivered', 'revision', 'completed'].includes(b.status)
    ? byId('shooters', b.shooter_id) : null;
  const delivered = ['delivered', 'revision', 'completed'].includes(b.status);
  const locked = delivered && h.balance > 0;
  const { payout, payout_status, payout_id, admin_notes, raw_links, ...rest } = h;
  return {
    ...rest,
    start_otp: ['scheduled', 'en_route'].includes(b.status) ? b.start_otp : null,
    shooter: sh ? { name: sh.name, phone: sh.phone, rating: sh.rating, ratings: sh.ratings, skills: sh.skills } : null,
    deliverables: delivered && !locked ? b.deliverables : [],
    deliverables_locked: locked,
    events: all('booking_events', `WHERE booking_id = ? AND type != 'internal' ORDER BY id`, [b.id]),
    payments: all('payments', `WHERE booking_id = ? AND status != 'created' ORDER BY id`, [b.id])
      .map(({ id, kind, amount, status, method, paid_at, refund_amount }) => ({ id, kind, amount, status, method, paid_at, refund_amount })),
    review: one('reviews', 'WHERE booking_id = ?', [b.id]),
    refund_preview: ['confirmed', 'assigned', 'scheduled'].includes(b.status) ? refundFor(b) : null,
    balance_due_now: SHOOT_DONE.includes(b.status) && h.balance > 0,
  };
}

app.get('/api/my/bookings', needCustomer, (req, res) => {
  const rows = all('bookings', `WHERE customer_id = ? AND NOT (status = 'pending_payment' AND created_at < ?) ORDER BY date DESC, start_time DESC`,
    [req.customer.id, new Date(Date.now() - 2 * 864e5).toISOString()]);
  res.json({ bookings: rows.map(customerView) });
});
app.get('/api/my/bookings/:code', needCustomer, ah((req, res) => res.json({ booking: customerView(myBooking(req)) })));

app.patch('/api/my/bookings/:code', needCustomer, ah((req, res) => {
  const b = myBooking(req);
  if (!['pending_payment', 'confirmed', 'assigned', 'scheduled'].includes(b.status)) throw fail('The brief can no longer be edited.');
  const f = req.body || {};
  const patch = {};
  for (const [k, n] of [['notes', 1500], ['must_capture', 1500], ['style', 80], ['music', 200], ['reference_link', 400], ['map_link', 400], ['guests', 20]]) {
    if (k in f) patch[k] = k.endsWith('_link') ? link(f[k], k === 'map_link' ? 'map link' : 'reference link', n) : clean(f[k], n);
  }
  update('bookings', b.id, { ...patch, updated_at: now() });
  logEvent(b.id, 'brief', 'Shoot brief updated', 'customer');
  res.json({ booking: customerView(byId('bookings', b.id)) });
}));

app.post('/api/my/bookings/:code/pay', needCustomer, limit(10, 60000), ah(async (req, res) => {
  const b = myBooking(req);
  let kind, amount;
  if (b.status === 'pending_payment' && b.credit_used) {
    // The plan shoot is only held for 20 minutes while unpaid; make sure it is still free.
    const sub = byId('subscriptions', b.subscription_id);
    if (!sub || sub.status !== 'active' || creditsUsed(sub.id, b.id) >= sub.shoots) throw fail('Your plan has no shoots left for this booking. Please book again.');
  }
  if (b.status === 'pending_payment') {
    kind = b.payment_mode === 'advance' ? 'advance' : 'full';
    amount = kind === 'advance' ? Math.min(getSettings().advance_amount, b.total) : b.total;
  } else if (b.status !== 'cancelled' && balanceOf(b) > 0) {
    // Advance bookings: ₹999 confirms the slot, the rest is collected once the shoot is complete.
    if (!SHOOT_DONE.includes(b.status)) throw fail(`The balance of ₹${balanceOf(b)} is due once your shoot is complete.`);
    kind = 'balance'; amount = balanceOf(b);
  } else throw fail('Nothing to pay on this booking.');
  const order = await createOrder({ amount, receipt: `${b.code}-${kind}-${Date.now() % 100000}`, notes: { booking: b.code, kind } });
  insert('payments', { booking_id: b.id, kind, amount, rzp_order_id: order.id, status: 'created', demo: order.demo ? 1 : 0, created_at: now() });
  const s = getSettings();
  res.json({
    demo: Boolean(order.demo), key: rzp.keyId, order_id: order.id, amount: amount * 100, currency: 'INR',
    name: s.brand_name, description: `${b.code} · ${kind === 'balance' ? 'Balance' : kind === 'advance' ? 'Advance' : 'Payment'}`,
    prefill: { name: b.contact_name || req.customer.name || '', contact: '+91' + req.customer.phone, email: req.customer.email || '' },
  });
}));

app.post('/api/payments/verify', needCustomer, ah(async (req, res) => {
  const { order_id, payment_id, signature } = req.body || {};
  const pay = one('payments', 'WHERE rzp_order_id = ?', [order_id]);
  if (!pay) throw fail('Payment not found');
  const owner = pay.subscription_id ? byId('subscriptions', pay.subscription_id) : byId('bookings', pay.booking_id);
  if (!owner || owner.customer_id !== req.customer.id) throw fail('Payment not found', 404);
  if (!verifySignature(order_id, payment_id, signature)) throw fail('We could not verify this payment. If money was deducted, it will be confirmed automatically or refunded.');
  let method = pay.demo ? 'demo' : null;
  try { method = (await fetchPayment(payment_id))?.method || method; } catch {}
  markPaid(order_id, payment_id || 'pay_demo_' + crypto.randomBytes(5).toString('hex'), method, 'customer');
  if (pay.subscription_id) return res.json({ subscription: subView(byId('subscriptions', owner.id)) });
  res.json({ booking: customerView(byId('bookings', owner.id)) });
}));

app.post('/api/my/bookings/:code/cancel', needCustomer, ah((req, res) => {
  const b = myBooking(req);
  if (b.status === 'pending_payment') {
    update('bookings', b.id, { status: 'cancelled', cancel_reason: 'Not paid — cancelled by customer', credit_used: 0, updated_at: now() });
    return res.json({ booking: customerView(byId('bookings', b.id)) });
  }
  if (!['confirmed', 'assigned', 'scheduled'].includes(b.status)) throw fail('This booking can no longer be cancelled online. Please contact support.');
  const r = refundFor(b);
  // A plan shoot goes back to the plan only when cancelled inside the full-refund window.
  const giveBack = Boolean(b.credit_used) && r.pct === 100;
  update('bookings', b.id, {
    status: 'cancelled', cancel_reason: clean(req.body.reason, 300) || 'Cancelled by customer',
    refund_due: r.amount, refund_status: r.amount ? 'pending' : null, ...(giveBack ? { credit_used: 0 } : {}), updated_at: now(),
  });
  logEvent(b.id, 'status', `Cancelled by customer. Refund due: ₹${r.amount} (${r.pct}%)${b.credit_used ? (giveBack ? ' · plan shoot returned' : ' · plan shoot used') : ''}`, 'customer');
  res.json({ booking: customerView(byId('bookings', b.id)) });
}));

app.post('/api/my/bookings/:code/reschedule', needCustomer, ah((req, res) => {
  const b = myBooking(req);
  const s = getSettings();
  if (!['confirmed', 'assigned', 'scheduled'].includes(b.status)) throw fail('This booking cannot be rescheduled online.');
  if (b.rescheduled >= 1) throw fail('You have already rescheduled once. Please contact support.');
  if ((at(b.date, b.start_time) - Date.now()) / 3600000 < s.reschedule_cutoff_hours) throw fail(`Rescheduling closes ${s.reschedule_cutoff_hours} hours before the shoot.`);
  const date = clean(req.body.date, 10), start = clean(req.body.start_time, 5);
  const sl = slots({ city_id: b.city_id, date, hours: b.hours, exclude_id: b.id });
  if (!sl.open || !sl.slots.find((x) => x.time === start && x.available)) throw fail('That slot is not available.');
  const keepShooter = b.shooter_id && !db.prepare('SELECT 1 FROM shooter_blocks WHERE shooter_id = ? AND date = ?').get(b.shooter_id, date)
    && !clash(b.shooter_id, { ...b, date, start_time: start });
  update('bookings', b.id, {
    date, start_time: start, rescheduled: b.rescheduled + 1, updated_at: now(),
    ...(keepShooter ? {} : { shooter_id: null, status: 'confirmed' }),
  });
  logEvent(b.id, 'reschedule', `Rescheduled from ${b.date} ${b.start_time} to ${date} ${start}`, 'customer');
  res.json({ booking: customerView(byId('bookings', b.id)) });
}));

app.post('/api/my/bookings/:code/revision', needCustomer, ah((req, res) => {
  const b = myBooking(req);
  const s = getSettings();
  if (b.status !== 'delivered') throw fail('Revisions can be requested after delivery.');
  if (b.revisions >= s.free_revisions) throw fail('You have used your free revision. Please contact support for more changes.');
  if (Date.now() - new Date(b.delivered_at).getTime() > s.revision_days * 864e5) throw fail(`Revisions are open for ${s.revision_days} days after delivery.`);
  const note = clean(req.body.note, 1500);
  if (!note || note.length < 5) throw fail('Tell us what you would like changed.');
  update('bookings', b.id, { status: 'revision', revision_note: note, revisions: b.revisions + 1,
    due_at: addWorkingHours(new Date(), s.sla_hours).toISOString(), updated_at: now() });
  logEvent(b.id, 'revision', `Revision requested: ${note}`, 'customer');
  res.json({ booking: customerView(byId('bookings', b.id)) });
}));

app.post('/api/my/bookings/:code/review', needCustomer, ah((req, res) => {
  const b = myBooking(req);
  if (!['delivered', 'completed'].includes(b.status)) throw fail('You can rate after delivery.');
  if (one('reviews', 'WHERE booking_id = ?', [b.id])) throw fail('You have already rated this booking.');
  const rating = Math.max(1, Math.min(5, int(req.body.rating)));
  tx(() => {
    insert('reviews', { booking_id: b.id, customer_id: b.customer_id, shooter_id: b.shooter_id, rating, text: clean(req.body.text, 1000), created_at: now() });
    if (b.shooter_id) {
      const r = db.prepare('SELECT AVG(rating) a, COUNT(*) n FROM reviews WHERE shooter_id = ?').get(b.shooter_id);
      update('shooters', b.shooter_id, { rating: Math.round(r.a * 10) / 10, ratings: r.n });
    }
    update('bookings', b.id, { status: 'completed', updated_at: now() });
    logEvent(b.id, 'review', `Rated ${rating}★`, 'customer');
  });
  res.json({ booking: customerView(byId('bookings', b.id)) });
}));

// ---------------------------------------------------------------- shoot partner app
// ---------------------------------------------------------------- monthly plans (customer)
app.get('/api/my/subscriptions', needCustomer, (req, res) => {
  res.json({ subscriptions: all('subscriptions', `WHERE customer_id = ? AND status != 'pending_payment' ORDER BY id DESC`, [req.customer.id]).map(subView) });
});
app.post('/api/my/subscriptions', needCustomer, limit(10, 60000), ah((req, res) => {
  const plan = byId('plans', int(req.body?.plan_id));
  if (!plan || !plan.active) throw fail('Please choose a plan.');
  const pkg = byId('packages', plan.package_id);
  if (!pkg) throw fail('This plan is not available right now.');
  // Reuse an unpaid checkout for the same plan from the last hour instead of piling up new ones.
  const recent = one('subscriptions', `WHERE customer_id = ? AND plan_id = ? AND status = 'pending_payment' AND created_at > ? ORDER BY id DESC`,
    [req.customer.id, plan.id, new Date(Date.now() - 3600000).toISOString()]);
  const id = recent ? recent.id : insert('subscriptions', {
    code: newSubCode(), customer_id: req.customer.id, plan_id: plan.id, plan_name: plan.name, price: plan.price, shoots: plan.shoots,
    package_id: pkg.id, credit_value: pkg.price, validity_days: plan.validity_days || 30, status: 'pending_payment', created_at: now(), updated_at: now(),
  });
  res.json({ subscription: subView(byId('subscriptions', id)) });
}));
app.post('/api/my/subscriptions/:code/pay', needCustomer, limit(10, 60000), ah(async (req, res) => {
  const sub = one('subscriptions', 'WHERE code = ? AND customer_id = ?', [req.params.code, req.customer.id]);
  if (!sub) throw fail('Plan not found', 404);
  if (sub.status !== 'pending_payment') throw fail('This plan is already paid.');
  if (Date.parse(sub.created_at) < Date.now() - 864e5) throw fail('This checkout has expired. Please choose the plan again.');
  const order = await createOrder({ amount: sub.price, receipt: `${sub.code}-plan-${Date.now() % 100000}`, notes: { subscription: sub.code, kind: 'plan' } });
  insert('payments', { subscription_id: sub.id, kind: 'plan', amount: sub.price, rzp_order_id: order.id, status: 'created', demo: order.demo ? 1 : 0, created_at: now() });
  const s = getSettings();
  res.json({
    demo: Boolean(order.demo), key: rzp.keyId, order_id: order.id, amount: sub.price * 100, currency: 'INR',
    name: s.brand_name, description: `${sub.plan_name} plan · ${sub.shoots} shoots / ${sub.validity_days} days`,
    prefill: { name: req.customer.name || '', contact: '+91' + req.customer.phone, email: req.customer.email || '' },
  });
}));

function partnerView(b, shooter) {
  const h = hydrate(b);
  const mine = b.shooter_id === shooter.id;
  const revealed = mine && ['scheduled', 'en_route', 'shooting', 'editing', 'delivered', 'revision', 'completed'].includes(b.status);
  return {
    id: b.id, code: b.code, status: b.status, status_label: h.status_label, event: h.event, package: h.package, city: h.city,
    date: b.date, start_time: b.start_time, hours: b.hours, extra_hours: b.extra_hours, total_hours: h.total_hours, area: b.area,
    addons: b.addons, guests: b.guests, style: b.style, music: b.music, notes: b.notes, must_capture: b.must_capture,
    reference_link: b.reference_link, occasion_for: b.occasion_for, payout: b.payout, payout_status: b.payout_status,
    address: revealed ? b.address : null, pincode: revealed ? b.pincode : b.pincode?.slice(0, 3) + '***',
    map_link: revealed ? b.map_link : null, contact_name: revealed ? b.contact_name : null, contact_phone: revealed ? b.contact_phone : null,
    raw_links: mine ? b.raw_links : [], shoot_started_at: b.shoot_started_at, shoot_ended_at: b.shoot_ended_at,
    offer: mine && b.status === 'assigned', mine,
  };
}

app.get('/api/partner/me', needShooter, (req, res) => {
  const p = req.shooter;
  res.json({ shooter: { ...p, admin_notes: undefined, city: byId('cities', p.city_id)?.name } });
});
app.patch('/api/partner/me', needShooter, ah((req, res) => {
  const b = req.body || {};
  const arr = (v, n = 20) => (Array.isArray(v) ? v.map((x) => clean(String(x), 200)).filter(Boolean).slice(0, n) : undefined);
  const patch = {};
  if ('email' in b) patch.email = clean(b.email, 120);
  if ('upi' in b) patch.upi = clean(b.upi, 80);
  if ('bio' in b) patch.bio = clean(b.bio, 1000);
  if (arr(b.areas)) patch.areas = arr(b.areas);
  if (arr(b.skills)) patch.skills = arr(b.skills);
  if (arr(b.portfolio, 6)) patch.portfolio = arr(b.portfolio, 6).map((u) => link(u, 'portfolio link'));
  if (b.gear) patch.gear = { ...req.shooter.gear, ...Object.fromEntries(Object.entries(b.gear).map(([k, v]) => [k, Array.isArray(v) ? v : clean(v, 200)])) };
  update('shooters', req.shooter.id, patch);
  res.json({ ok: true });
}));

app.get('/api/partner/jobs', needShooter, (req, res) => {
  const me = req.shooter;
  const mine = all('bookings', `WHERE shooter_id = ? AND status != 'cancelled' ORDER BY date, start_time`, [me.id]).map((b) => partnerView(b, me));
  const today = istDate();
  let open = [];
  if (me.status === 'approved' && getSettings().job_board) {
    const blocked = new Set(db.prepare('SELECT date FROM shooter_blocks WHERE shooter_id = ?').all(me.id).map((r) => r.date));
    open = all('bookings', `WHERE status = 'confirmed' AND shooter_id IS NULL AND city_id = ? AND date >= ? ORDER BY date, start_time`, [me.city_id, today])
      .filter((b) => !blocked.has(b.date) && !clash(me.id, b)).map((b) => partnerView(b, me));
  }
  res.json({
    offers: mine.filter((j) => j.status === 'assigned'),
    upcoming: mine.filter((j) => ['scheduled', 'en_route', 'shooting'].includes(j.status)),
    pending_upload: mine.filter((j) => ['editing', 'revision', 'delivered', 'completed'].includes(j.status) && !j.raw_links.length),
    past: mine.filter((j) => ['editing', 'delivered', 'revision', 'completed'].includes(j.status)).reverse(),
    open,
  });
});

function clash(shooterId, b) {
  const s = at(b.date, b.start_time).getTime(), e = bookingEnd(b).getTime();
  return all('bookings', `WHERE shooter_id = ? AND id != ? AND date = ? AND status IN ('assigned','scheduled','en_route','shooting')`, [shooterId, b.id, b.date])
    .some((o) => at(o.date, o.start_time).getTime() < e + 3600000 && bookingEnd(o).getTime() + 3600000 > s);
}
function jobFor(req, { open = false } = {}) {
  const b = one('bookings', 'WHERE code = ?', [req.params.code]);
  if (!b || (b.shooter_id !== req.shooter.id && !(open && b.status === 'confirmed' && !b.shooter_id && b.city_id === req.shooter.city_id)))
    throw fail('Job not found', 404);
  return b;
}

app.get('/api/partner/jobs/:code', needShooter, ah((req, res) => res.json({ job: partnerView(jobFor(req, { open: true }), req.shooter) })));

app.post('/api/partner/jobs/:code/:action', needShooter, needApproved, ah((req, res) => {
  const me = req.shooter;
  const { action } = req.params;
  const s = getSettings();
  let b = jobFor(req, { open: action === 'claim' });
  const set = (patch, text) => { update('bookings', b.id, { ...patch, updated_at: now() }); logEvent(b.id, 'status', text, `partner:${me.name}`); };

  if (action === 'claim') {
    if (!s.job_board) throw fail('Open jobs are switched off.');
    if (clash(me.id, b)) throw fail('This clashes with another job of yours.');
    const r = db.prepare(`UPDATE bookings SET shooter_id = ?, status = 'scheduled', updated_at = ? WHERE id = ? AND status = 'confirmed' AND shooter_id IS NULL`).run(me.id, now(), b.id);
    if (!r.changes) throw fail('Someone else just took this job.');
    logEvent(b.id, 'status', `${me.name} picked up the job`, `partner:${me.name}`);
  } else if (action === 'accept') {
    if (b.status !== 'assigned') throw fail('This offer is no longer open.');
    set({ status: 'scheduled' }, `${me.name} accepted the job`);
  } else if (action === 'decline') {
    if (b.status !== 'assigned') throw fail('This offer is no longer open.');
    set({ status: 'confirmed', shooter_id: null }, `${me.name} declined: ${clean(req.body.reason, 200) || 'no reason'}`);
  } else if (action === 'en_route') {
    if (b.status !== 'scheduled') throw fail('You can start the trip once the job is scheduled.');
    set({ status: 'en_route' }, `${me.name} is on the way`);
  } else if (action === 'start') {
    if (!['scheduled', 'en_route'].includes(b.status)) throw fail('This shoot cannot be started now.');
    if (String(req.body.otp || '').trim() !== b.start_otp) throw fail('Wrong start code. Ask the customer for the 4-digit code in their booking.');
    set({ status: 'shooting', shoot_started_at: now() }, 'Shoot started (start code verified)');
  } else if (action === 'end') {
    if (b.status !== 'shooting') throw fail('The shoot has not started.');
    const extra = Math.max(0, Math.min(6, Math.round(Number(req.body.extra_hours) || 0)));
    const xh = byId('addons', one('addons', `WHERE code = 'extra_hour'`)?.id);
    const ended = new Date();
    const express = (b.addons || []).some((a) => a.code === 'express');
    set({
      status: 'editing', shoot_ended_at: ended.toISOString(),
      due_at: addWorkingHours(ended, express ? s.express_sla_hours : s.sla_hours, s).toISOString(),
      extra_hours: extra, extra_amount: extra * (xh?.price || 999), payout: b.payout + extra * (xh?.payout || 400),
    }, `Shoot completed${extra ? ` — ${extra} extra hour(s) added (₹${extra * (xh?.price || 999)})` : ''}`);
    const due = balanceOf(byId('bookings', b.id));
    if (due > 0) logEvent(b.id, 'payment', `Balance of ₹${due} is now due — pay to unlock your edited files`, 'system');
  } else if (action === 'raw') {
    if (!['editing', 'revision', 'delivered', 'completed'].includes(b.status)) throw fail('Upload raw files after the shoot ends.');
    const links = (Array.isArray(req.body.links) ? req.body.links : [req.body.links]).map((l) => clean(l, 600)).filter(Boolean);
    if (!links.length || links.some((l) => !/^https:\/\/\S+$/i.test(l))) throw fail('Paste a valid WeTransfer or Google Drive link (starting with https://).');
    const items = links.map((url) => ({
      url, note: clean(req.body.note, 500), files: clean(req.body.files, 40), at: now(),
      host: /wetransfer\.com|we\.tl/i.test(url) ? 'WeTransfer' : /drive\.google|docs\.google/i.test(url) ? 'Google Drive' : /dropbox/i.test(url) ? 'Dropbox' : 'Link',
    }));
    update('bookings', b.id, { raw_links: [...(b.raw_links || []), ...items], updated_at: now() });
    logEvent(b.id, 'raw', `Raw footage uploaded (${items.map((i) => i.host).join(', ')})`, `partner:${me.name}`);
  } else throw fail('Unknown action');
  b = byId('bookings', b.id);
  res.json({ job: partnerView(b, me) });
}));

app.get('/api/partner/earnings', needShooter, (req, res) => {
  const me = req.shooter;
  const done = all('bookings', `WHERE shooter_id = ? AND status IN ('editing','delivered','revision','completed') ORDER BY date DESC`, [me.id]);
  const month = istDate().slice(0, 7);
  res.json({
    pending: done.filter((b) => b.payout_status !== 'paid').reduce((a, b) => a + b.payout, 0),
    paid: done.filter((b) => b.payout_status === 'paid').reduce((a, b) => a + b.payout, 0),
    this_month: done.filter((b) => b.date.startsWith(month)).reduce((a, b) => a + b.payout, 0),
    jobs: done.map((b) => ({ code: b.code, date: b.date, event: byId('event_types', b.event_type_id)?.name, payout: b.payout, payout_status: b.payout_status, raw: (b.raw_links || []).length > 0 })),
    payouts: all('payouts', 'WHERE shooter_id = ? ORDER BY id DESC', [me.id]),
  });
});

app.get('/api/partner/blocks', needShooter, (req, res) => res.json({ blocks: all('shooter_blocks', 'WHERE shooter_id = ? ORDER BY date', [req.shooter.id]) }));
app.post('/api/partner/blocks', needShooter, ah((req, res) => {
  const date = clean(req.body.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw fail('Pick a date');
  if (one('bookings', `WHERE shooter_id = ? AND date = ? AND status IN ('assigned','scheduled','en_route')`, [req.shooter.id, date]))
    throw fail('You have a job on this date. Contact the team to swap it.');
  db.prepare('INSERT OR IGNORE INTO shooter_blocks (shooter_id, date, note) VALUES (?, ?, ?)').run(req.shooter.id, date, clean(req.body.note, 120));
  res.json({ ok: true });
}));
app.delete('/api/partner/blocks/:date', needShooter, (req, res) => {
  db.prepare('DELETE FROM shooter_blocks WHERE shooter_id = ? AND date = ?').run(req.shooter.id, req.params.date);
  res.json({ ok: true });
});
app.post('/api/partner/logout', (req, res) => { clearSession(res, 'shooter'); res.json({ ok: true }); });

// ---------------------------------------------------------------- admin
app.post('/api/admin/login', limit(8, 60000), ah((req, res) => {
  const a = one('admins', 'WHERE email = ?', [String(req.body.email || '').toLowerCase().trim()]);
  if (!a || !checkPassword(String(req.body.password || ''), a.pass_hash)) throw fail('Wrong email or password.', 401);
  setSession(res, 'admin', { id: a.id });
  res.json({ admin: { id: a.id, name: a.name, email: a.email, role: a.role } });
}));
app.post('/api/admin/logout', (req, res) => { clearSession(res, 'admin'); res.json({ ok: true }); });
app.get('/api/admin/me', needAdmin, (req, res) => res.json({ admin: { id: req.admin.id, name: req.admin.name, email: req.admin.email, role: req.admin.role }, payments: { mode: rzp.configured ? (rzp.live ? 'live' : 'test') : rzp.demo ? 'demo' : 'off' }, otp: process.env.OTP_PROVIDER || 'console', client_ip: req.ip }));
app.post('/api/admin/password', needAdmin, ah((req, res) => {
  if (!checkPassword(String(req.body.current || ''), req.admin.pass_hash)) throw fail('Current password is wrong.');
  if (String(req.body.next || '').length < 10) throw fail('Use at least 10 characters.');
  update('admins', req.admin.id, { pass_hash: hashPassword(req.body.next) });
  res.json({ ok: true });
}));
app.get('/api/admin/team', needAdmin, (req, res) => res.json({ team: db.prepare('SELECT id, name, email, role, created_at FROM admins').all() }));
app.post('/api/admin/team', needAdmin, ah((req, res) => {
  if (req.admin.role !== 'owner') throw fail('Only the owner can add team members.');
  const email = String(req.body.email || '').toLowerCase().trim();
  if (!/^\S+@\S+\.\S+$/.test(email) || String(req.body.password || '').length < 10) throw fail('Valid email and a 10+ character password needed.');
  insert('admins', { name: clean(req.body.name, 60), email, pass_hash: hashPassword(req.body.password), role: req.body.role === 'owner' ? 'owner' : 'ops', created_at: now() });
  res.json({ ok: true });
}));

app.get('/api/admin/overview', needAdmin, (req, res) => {
  const today = istDate();
  const q = (sql, ...p) => db.prepare(sql).get(...p);
  const revenueRows = db.prepare(`SELECT paid_at, amount - refund_amount v FROM payments WHERE status IN ('paid','refunded') AND paid_at >= ?`).all(new Date(Date.now() - 31 * 864e5).toISOString());
  const live = LIVE.map(() => '?').join(',');
  const nowIso = now();
  res.json({
    today: all('bookings', `WHERE date = ? AND status IN (${live}) ORDER BY start_time`, [today, ...LIVE]).map(hydrate),
    kpi: {
      bookings_today: q(`SELECT COUNT(*) n FROM bookings WHERE substr(created_at,1,10) = ? AND status != 'pending_payment'`, today).n,
      shoots_today: q(`SELECT COUNT(*) n FROM bookings WHERE date = ? AND status IN (${live})`, today, ...LIVE).n,
      upcoming: q(`SELECT COUNT(*) n FROM bookings WHERE date >= ? AND status IN ('confirmed','assigned','scheduled')`, today).n,
      unassigned: q(`SELECT COUNT(*) n FROM bookings WHERE status IN ('confirmed','assigned') AND date >= ?`, today).n,
      in_edit: q(`SELECT COUNT(*) n FROM bookings WHERE status IN ('editing','revision')`).n,
      overdue: q(`SELECT COUNT(*) n FROM bookings WHERE status IN ('editing','revision') AND due_at < ?`, nowIso).n,
      raw_missing: q(`SELECT COUNT(*) n FROM bookings WHERE status IN ('editing','revision') AND raw_links = '[]'`).n,
      revenue_month: q(`SELECT COALESCE(SUM(amount - refund_amount),0) v FROM payments WHERE status IN ('paid','refunded') AND substr(paid_at,1,7) = ?`, today.slice(0, 7)).v,
      revenue_total: q(`SELECT COALESCE(SUM(amount - refund_amount),0) v FROM payments WHERE status IN ('paid','refunded')`).v,
      balance_due: all('bookings', `WHERE status IN (${live})`, LIVE).reduce((a, b) => a + balanceOf(b), 0),
      payouts_due: q(`SELECT COALESCE(SUM(payout),0) v FROM bookings WHERE shooter_id IS NOT NULL AND payout_status = 'pending' AND status IN ('editing','delivered','revision','completed')`).v,
      refunds_pending: q(`SELECT COUNT(*) n FROM bookings WHERE refund_status = 'pending'`).n,
      applications: q(`SELECT COUNT(*) n FROM shooters WHERE status = 'pending'`).n,
      partners: q(`SELECT COUNT(*) n FROM shooters WHERE status = 'approved'`).n,
      abandoned: q(`SELECT COUNT(*) n FROM bookings WHERE status = 'pending_payment' AND created_at > ?`, new Date(Date.now() - 7 * 864e5).toISOString()).n,
      leads_new: q(`SELECT COUNT(*) n FROM leads WHERE status = 'new'`).n,
      plans_active: q(`SELECT COUNT(*) n FROM subscriptions WHERE status = 'active' AND starts_on <= ? AND ends_on >= ?`, today, today).n,
      rating: q(`SELECT ROUND(AVG(rating),1) a, COUNT(*) n FROM reviews`),
    },
    revenue: Array.from({ length: 30 }, (_, i) => {
      const d = istDate(new Date(Date.now() - (29 - i) * 864e5));
      return { d, v: revenueRows.filter((r) => istDate(new Date(r.paid_at)) === d).reduce((a, r) => a + r.v, 0) };
    }),
    attention: all('bookings', `WHERE (status IN ('confirmed','assigned') AND date <= ?) OR (status IN ('editing','revision') AND due_at < ?) OR refund_status = 'pending' ORDER BY date LIMIT 20`,
      [istDate(new Date(Date.now() + 2 * 864e5)), new Date(Date.now() + 2 * 3600000).toISOString()]).map(hydrate),
    by_event: db.prepare(`SELECT e.name, COUNT(*) n FROM bookings b JOIN event_types e ON e.id = b.event_type_id WHERE b.status IN (${live}) GROUP BY e.name ORDER BY n DESC LIMIT 6`).all(...LIVE),
  });
});

app.get('/api/admin/bookings', needAdmin, (req, res) => {
  const { status, q, from, to, city, view } = req.query;
  const where = []; const p = [];
  if (view === 'abandoned') where.push(`status = 'pending_payment'`);
  else if (status === 'active') where.push(`status IN ('confirmed','assigned','scheduled','en_route','shooting','editing','revision')`);
  else if (status === 'unassigned') where.push(`status IN ('confirmed','assigned')`);
  else if (status === 'overdue') { where.push(`status IN ('editing','revision') AND due_at < ?`); p.push(now()); }
  else if (status === 'refunds') where.push(`refund_status = 'pending'`);
  else if (status) { where.push('status = ?'); p.push(status); }
  else where.push(`status != 'pending_payment'`);
  if (from) { where.push('date >= ?'); p.push(from); }
  if (to) { where.push('date <= ?'); p.push(to); }
  if (city) { where.push('city_id = ?'); p.push(int(city)); }
  if (q) { where.push('(code LIKE ? OR contact_name LIKE ? OR contact_phone LIKE ? OR address LIKE ?)'); p.push(...Array(4).fill(`%${q}%`)); }
  const rows = all('bookings', `WHERE ${where.join(' AND ')} ORDER BY ${view === 'abandoned' ? 'created_at DESC' : 'date DESC, start_time DESC'} LIMIT 500`, p);
  const shooters = Object.fromEntries(db.prepare('SELECT id, name FROM shooters').all().map((s) => [s.id, s.name]));
  res.json({ bookings: rows.map((b) => ({ ...hydrate(b), shooter_name: shooters[b.shooter_id] || null })) });
});

function adminBooking(code) {
  const b = one('bookings', 'WHERE code = ?', [code]);
  if (!b) throw fail('Booking not found', 404);
  return b;
}
function adminView(b) {
  const h = hydrate(b);
  return {
    ...h,
    customer: byId('customers', b.customer_id),
    shooter: b.shooter_id ? byId('shooters', b.shooter_id) : null,
    events: all('booking_events', 'WHERE booking_id = ? ORDER BY id', [b.id]),
    payments: all('payments', 'WHERE booking_id = ? ORDER BY id', [b.id]),
    review: one('reviews', 'WHERE booking_id = ?', [b.id]),
    customer_bookings: db.prepare(`SELECT COUNT(*) n FROM bookings WHERE customer_id = ? AND status NOT IN ('pending_payment','cancelled')`).get(b.customer_id).n,
  };
}
app.get('/api/admin/bookings/:code', needAdmin, ah((req, res) => {
  const b = adminBooking(req.params.code);
  const cands = all('shooters', `WHERE status = 'approved' AND city_id = ? ORDER BY rating DESC`, [b.city_id]).map((s) => ({
    id: s.id, name: s.name, phone: s.phone, rating: s.rating, ratings: s.ratings, skills: s.skills, areas: s.areas,
    blocked: Boolean(db.prepare('SELECT 1 FROM shooter_blocks WHERE shooter_id = ? AND date = ?').get(s.id, b.date)),
    clash: clash(s.id, b),
    jobs: db.prepare(`SELECT COUNT(*) n FROM bookings WHERE shooter_id = ? AND status IN ('editing','delivered','revision','completed')`).get(s.id).n,
  }));
  res.json({ booking: adminView(b), candidates: cands });
}));

app.post('/api/admin/bookings/:code/:action', needAdmin, ah(async (req, res) => {
  let b = adminBooking(req.params.code);
  const who = `admin:${req.admin.name || req.admin.email}`;
  const s = getSettings();
  const body = req.body || {};
  switch (req.params.action) {
    case 'assign': {
      const sh = byId('shooters', int(body.shooter_id));
      if (!sh || sh.status !== 'approved') throw fail('Choose an approved partner.');
      if (!['confirmed', 'assigned', 'scheduled'].includes(b.status)) throw fail('This booking cannot be reassigned now.');
      const direct = Boolean(body.direct);
      update('bookings', b.id, { shooter_id: sh.id, status: direct ? 'scheduled' : 'assigned', updated_at: now() });
      logEvent(b.id, 'assign', `${direct ? 'Assigned' : 'Offered'} to ${sh.name}`, who);
      break;
    }
    case 'unassign':
      update('bookings', b.id, { shooter_id: null, status: 'confirmed', updated_at: now() });
      logEvent(b.id, 'assign', 'Partner removed', who);
      break;
    case 'status': {
      if (!STATUS[body.status]) throw fail('Unknown status');
      const patch = { status: body.status, updated_at: now() };
      if (body.status === 'editing' && !b.shoot_ended_at) {
        patch.shoot_ended_at = now(); patch.due_at = addWorkingHours(new Date(), s.sla_hours, s).toISOString();
        if (balanceOf(b) > 0) logEvent(b.id, 'payment', `Balance of ₹${balanceOf(b)} is now due — pay to unlock your edited files`, 'system');
      }
      update('bookings', b.id, patch);
      logEvent(b.id, 'status', `Status set to “${STATUS[body.status]}”${body.note ? ' — ' + clean(body.note, 200) : ''}`, who);
      break;
    }
    case 'deliver': {
      const links = (Array.isArray(body.links) ? body.links : [body.links]).map((l) => clean(l, 600)).filter(Boolean);
      if (!links.length || links.some((l) => !/^https:\/\/\S+$/i.test(l))) throw fail('Add at least one https:// link to the final files.');
      const items = links.map((url, i) => ({ url, label: clean(body.labels?.[i], 80) || 'Your edited photos & videos', at: now() }));
      update('bookings', b.id, { deliverables: [...(b.deliverables || []), ...items], status: 'delivered', delivered_at: now(), updated_at: now() });
      logEvent(b.id, 'delivered', `Delivered ${items.length} link(s)${body.note ? ' — ' + clean(body.note, 300) : ''}`, who);
      break;
    }
    case 'note':
      if (!clean(body.text)) throw fail('Write a note');
      logEvent(b.id, 'internal', clean(body.text, 1000), who);
      break;
    case 'edit': {
      const patch = {};
      for (const k of ['address', 'area', 'pincode', 'map_link', 'notes', 'must_capture', 'style', 'music', 'admin_notes', 'contact_name', 'contact_phone', 'date', 'start_time', 'reference_link'])
        if (k in body) patch[k] = k.endsWith('_link') ? link(body[k], k.replace('_', ' '), 600) : clean(body[k], 1500);
      if ('payout' in body) patch.payout = int(body.payout);
      if ('extra_amount' in body) patch.extra_amount = int(body.extra_amount);
      update('bookings', b.id, { ...patch, updated_at: now() });
      logEvent(b.id, 'internal', `Edited: ${Object.keys(patch).join(', ')}`, who);
      break;
    }
    case 'cancel': {
      const refundDue = Math.max(0, Math.min(body.refund_amount != null ? int(body.refund_amount) : refundFor(b).amount, b.paid));
      const giveBack = Boolean(b.credit_used) && !body.keep_plan_shoot;
      update('bookings', b.id, { status: 'cancelled', cancel_reason: clean(body.reason, 300) || 'Cancelled by team',
        refund_due: refundDue, refund_status: refundDue > 0 ? 'pending' : null, ...(giveBack ? { credit_used: 0 } : {}), updated_at: now() });
      logEvent(b.id, 'status', `Cancelled by team. Refund due ₹${refundDue}${giveBack ? ' · plan shoot returned' : ''}`, who);
      break;
    }
    case 'offline-payment': {
      const amount = int(body.amount);
      if (amount <= 0) throw fail('Enter the amount received');
      const due = balanceOf(b);
      if (!due) throw fail('Nothing is due on this booking — it is already fully paid.');
      if (amount > due) throw fail(`Only ₹${due} is due on this booking. Record ₹${due} or less.`);
      insert('payments', { booking_id: b.id, kind: clean(body.kind, 20) || 'offline', amount, rzp_order_id: 'offline_' + crypto.randomBytes(6).toString('hex'),
        rzp_payment_id: clean(body.ref, 80), method: clean(body.method, 30) || 'cash/UPI', status: 'paid', created_at: now(), paid_at: now() });
      update('bookings', b.id, { paid: b.paid + amount, status: b.status === 'pending_payment' ? 'confirmed' : b.status, updated_at: now() });
      logEvent(b.id, 'payment', `Offline payment ₹${amount} recorded (${clean(body.method, 30) || 'cash/UPI'})`, who);
      break;
    }
    case 'refund': {
      const amount = int(body.amount ?? b.refund_due);
      if (amount <= 0) throw fail('Nothing to refund');
      let left = amount;
      const pays = all('payments', `WHERE booking_id = ? AND status = 'paid' ORDER BY id DESC`, [b.id]);
      for (const p of pays) {
        if (left <= 0) break;
        const room = p.amount - (p.refund_amount || 0);
        if (room <= 0) continue;
        const amt = Math.min(room, left);
        let rid = 'manual';
        if (p.rzp_payment_id && !p.rzp_order_id.startsWith('offline_')) rid = (await rzpRefund(p.rzp_payment_id, amt, { booking: b.code })).id;
        update('payments', p.id, { refund_amount: (p.refund_amount || 0) + amt, refund_id: rid, status: (p.refund_amount || 0) + amt >= p.amount ? 'refunded' : 'paid' });
        left -= amt;
      }
      const refunded = amount - left;
      update('bookings', b.id, { paid: b.paid - refunded, refund_status: 'refunded', refund_due: 0, updated_at: now() });
      logEvent(b.id, 'payment', `Refunded ₹${refunded}`, who);
      break;
    }
    default: throw fail('Unknown action');
  }
  b = byId('bookings', b.id);
  res.json({ booking: adminView(b) });
}));

// Manual booking (phone / walk-in / corporate)
app.post('/api/admin/bookings', needAdmin, ah((req, res) => {
  const b = req.body || {};
  const phone = normPhone(b.phone);
  if (!phone) throw fail('Customer mobile number is required.');
  let c = one('customers', 'WHERE phone = ?', [phone]);
  if (!c) c = byId('customers', insert('customers', { phone, name: clean(b.name, 80), email: clean(b.email, 120), created_at: now() }));
  const ev = byId('event_types', int(b.event_type_id));
  if (!ev) throw fail('Choose the event type');
  const q = quote({ package_id: int(b.package_id), addons: b.addons, coupon_code: b.coupon_code });
  const total = b.custom_total ? int(b.custom_total) : q.total;
  const id = insert('bookings', {
    code: newCode(), customer_id: c.id, event_type_id: ev.id, package_id: q.pkg.id, city_id: int(b.city_id),
    area: clean(b.area, 80), address: clean(b.address, 400), pincode: clean(b.pincode, 6), map_link: link(b.map_link, 'map link', 400),
    date: clean(b.date, 10), start_time: clean(b.start_time, 5), hours: q.hours, addons: q.addons,
    contact_name: clean(b.name, 80), contact_phone: phone, contact_email: clean(b.email, 120),
    notes: clean(b.notes, 1500), subtotal: q.subtotal, discount: q.subtotal - total > 0 ? q.subtotal - total : 0, coupon_code: q.coupon,
    total, payment_mode: 'full', payout: b.payout ? int(b.payout) : q.payout, start_otp: otp4(),
    status: 'pending_payment', source: 'admin', created_at: now(), updated_at: now(),
  });
  logEvent(id, 'created', `Booking created by team (${clean(b.source, 40) || 'phone'})`, `admin:${req.admin.name}`);
  res.json({ booking: adminView(byId('bookings', id)) });
}));

app.get('/api/admin/calendar', needAdmin, (req, res) => {
  const from = clean(req.query.from, 10), to = clean(req.query.to, 10);
  const shooters = Object.fromEntries(db.prepare('SELECT id, name FROM shooters').all().map((s) => [s.id, s.name]));
  const rows = all('bookings', `WHERE date BETWEEN ? AND ? AND status NOT IN ('pending_payment','cancelled') ORDER BY date, start_time`, [from, to])
    .map((b) => ({ ...hydrate(b), shooter_name: shooters[b.shooter_id] || null }));
  const blocks = db.prepare('SELECT b.date, s.name FROM shooter_blocks b JOIN shooters s ON s.id = b.shooter_id WHERE b.date BETWEEN ? AND ?').all(from, to);
  res.json({ bookings: rows, blocks });
});

app.get('/api/admin/payments', needAdmin, (req, res) => {
  const rows = db.prepare(`SELECT p.*, COALESCE(b.code, sp.code) code, COALESCE(b.contact_name, c.name) contact_name, COALESCE(b.contact_phone, c.phone) contact_phone
    FROM payments p LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN subscriptions sp ON sp.id = p.subscription_id LEFT JOIN customers c ON c.id = sp.customer_id
    WHERE p.status != 'created' OR p.created_at > ? ORDER BY p.id DESC LIMIT 1000`).all(new Date(Date.now() - 864e5).toISOString());
  res.json({ payments: rows, mode: rzp.configured ? (rzp.live ? 'live' : 'test') : rzp.demo ? 'demo' : 'off' });
});

app.get('/api/admin/payouts', needAdmin, (req, res) => {
  const due = db.prepare(`SELECT s.id, s.name, s.phone, s.upi, COUNT(b.id) jobs, SUM(b.payout) amount, GROUP_CONCAT(b.code) codes
    FROM bookings b JOIN shooters s ON s.id = b.shooter_id WHERE b.payout_status = 'pending' AND b.status IN ('editing','delivered','revision','completed')
    GROUP BY s.id ORDER BY amount DESC`).all();
  const history = db.prepare('SELECT p.*, s.name FROM payouts p JOIN shooters s ON s.id = p.shooter_id ORDER BY p.id DESC LIMIT 200').all()
    .map((p) => ({ ...p, booking_ids: JSON.parse(p.booking_ids || '[]') }));
  res.json({ due, history });
});
app.post('/api/admin/payouts', needAdmin, ah((req, res) => {
  const sh = byId('shooters', int(req.body.shooter_id));
  if (!sh) throw fail('Partner not found');
  const jobs = all('bookings', `WHERE shooter_id = ? AND payout_status = 'pending' AND status IN ('editing','delivered','revision','completed')`, [sh.id]);
  if (!jobs.length) throw fail('Nothing due');
  const amount = jobs.reduce((a, b) => a + b.payout, 0);
  tx(() => {
    const pid = insert('payouts', { shooter_id: sh.id, amount, booking_ids: jobs.map((j) => j.code), ref: clean(req.body.ref, 80), note: clean(req.body.note, 200), paid_at: now() });
    for (const j of jobs) update('bookings', j.id, { payout_status: 'paid', payout_id: pid });
  });
  res.json({ ok: true, amount });
}));

app.get('/api/admin/shooters', needAdmin, (req, res) => {
  const cities = Object.fromEntries(all('cities').map((c) => [c.id, c.name]));
  const stats = Object.fromEntries(db.prepare(`SELECT shooter_id, COUNT(*) n, SUM(payout) e FROM bookings WHERE status IN ('editing','delivered','revision','completed') GROUP BY shooter_id`).all().map((r) => [r.shooter_id, r]));
  res.json({ shooters: all('shooters', 'ORDER BY created_at DESC').map((s) => ({ ...s, city: cities[s.city_id], jobs: stats[s.id]?.n || 0, earned: stats[s.id]?.e || 0 })) });
});
app.get('/api/admin/shooters/:id', needAdmin, ah((req, res) => {
  const s = byId('shooters', int(req.params.id));
  if (!s) throw fail('Not found', 404);
  res.json({
    shooter: { ...s, city: byId('cities', s.city_id)?.name },
    jobs: all('bookings', 'WHERE shooter_id = ? ORDER BY date DESC LIMIT 100', [s.id]).map(hydrate),
    blocks: all('shooter_blocks', 'WHERE shooter_id = ? AND date >= ? ORDER BY date', [s.id, istDate()]),
    reviews: all('reviews', 'WHERE shooter_id = ? ORDER BY id DESC', [s.id]),
  });
}));
app.patch('/api/admin/shooters/:id', needAdmin, ah((req, res) => {
  const s = byId('shooters', int(req.params.id));
  if (!s) throw fail('Not found', 404);
  const patch = {};
  if (['pending', 'approved', 'rejected', 'suspended'].includes(req.body.status)) {
    patch.status = req.body.status;
    if (req.body.status === 'approved' && !s.approved_at) patch.approved_at = now();
  }
  if ('admin_notes' in req.body) patch.admin_notes = clean(req.body.admin_notes, 2000);
  if ('city_id' in req.body) patch.city_id = int(req.body.city_id);
  if ('upi' in req.body) patch.upi = clean(req.body.upi, 80);
  if ('name' in req.body) patch.name = clean(req.body.name, 80);
  update('shooters', s.id, patch);
  res.json({ shooter: byId('shooters', s.id) });
}));

app.get('/api/admin/customers', needAdmin, (req, res) => {
  res.json({ customers: db.prepare(`SELECT c.*, COUNT(b.id) bookings, COALESCE(SUM(b.paid),0) spent, MAX(b.date) last_date
    FROM customers c LEFT JOIN bookings b ON b.customer_id = c.id AND b.status != 'pending_payment'
    GROUP BY c.id ORDER BY c.id DESC LIMIT 2000`).all() });
});

app.get('/api/admin/reviews', needAdmin, (req, res) => {
  res.json({ reviews: db.prepare(`SELECT r.*, c.name customer, s.name shooter, b.code FROM reviews r JOIN customers c ON c.id = r.customer_id
    JOIN bookings b ON b.id = r.booking_id LEFT JOIN shooters s ON s.id = r.shooter_id ORDER BY r.id DESC`).all() });
});
app.patch('/api/admin/reviews/:id', needAdmin, (req, res) => {
  update('reviews', int(req.params.id), { featured: req.body.featured ? 1 : 0 });
  res.json({ ok: true });
});

app.get('/api/admin/leads', needAdmin, (req, res) => res.json({ leads: all('leads', 'ORDER BY id DESC LIMIT 1000') }));
app.patch('/api/admin/leads/:id', needAdmin, (req, res) => {
  update('leads', int(req.params.id), { status: clean(req.body.status, 20) });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- monthly plans (admin)
function adminSub(code) {
  const sp = one('subscriptions', 'WHERE code = ?', [code]);
  if (!sp) throw fail('Plan not found', 404);
  return sp;
}
function adminSubView(sp) {
  const c = byId('customers', sp.customer_id);
  return {
    ...subView(sp), customer: c ? { id: c.id, name: c.name, phone: c.phone, email: c.email } : null,
    bookings: all('bookings', 'WHERE subscription_id = ? ORDER BY date DESC', [sp.id]).map((b) => ({
      code: b.code, date: b.date, start_time: b.start_time, status: b.status, status_label: STATUS[b.status], credit_used: b.credit_used, total: b.total })),
    payments: all('payments', 'WHERE subscription_id = ? ORDER BY id', [sp.id]),
  };
}
app.get('/api/admin/subscriptions', needAdmin, (req, res) => {
  const rows = db.prepare(`SELECT sp.*, c.name customer_name, c.phone customer_phone FROM subscriptions sp LEFT JOIN customers c ON c.id = sp.customer_id
    WHERE sp.status != 'pending_payment' ORDER BY sp.id DESC LIMIT 2000`).all();
  res.json({ subscriptions: rows.map(subView), plans: all('plans', 'ORDER BY sort, id') });
});
app.get('/api/admin/subscriptions/:code', needAdmin, ah((req, res) => res.json({ subscription: adminSubView(adminSub(req.params.code)) })));

// Team records a plan paid by cash / UPI / bank transfer and switches it on.
app.post('/api/admin/subscriptions', needAdmin, ah((req, res) => {
  const b = req.body || {};
  const phone = normPhone(b.phone);
  if (!phone) throw fail('Customer mobile number is required.');
  const plan = byId('plans', int(b.plan_id));
  const pkg = plan && byId('packages', plan.package_id);
  if (!plan || !pkg) throw fail('Choose a plan.');
  const amount = b.amount != null && b.amount !== '' ? int(b.amount) : plan.price;
  if (amount < 0) throw fail('Enter the amount received.');
  const id = tx(() => {
    let c = one('customers', 'WHERE phone = ?', [phone]);
    if (!c) c = byId('customers', insert('customers', { phone, name: clean(b.name, 80), email: clean(b.email, 120), created_at: now() }));
    const sp = { code: newSubCode(), customer_id: c.id, plan_id: plan.id, plan_name: plan.name, price: plan.price, shoots: plan.shoots,
      package_id: pkg.id, credit_value: pkg.price, validity_days: plan.validity_days || 30, status: 'pending_payment', created_at: now() };
    const sid = insert('subscriptions', sp);
    update('subscriptions', sid, { ...activateSubscription({ ...sp, id: sid }), paid: amount, paid_at: now(), updated_at: now(),
      cancel_reason: null });
    if (amount > 0) insert('payments', { subscription_id: sid, kind: 'plan', amount, rzp_order_id: 'offline_' + crypto.randomBytes(6).toString('hex'),
      rzp_payment_id: clean(b.ref, 80), method: clean(b.method, 30) || 'cash/UPI', status: 'paid', created_at: now(), paid_at: now() });
    return sid;
  });
  res.json({ subscription: adminSubView(byId('subscriptions', id)) });
}));

app.post('/api/admin/subscriptions/:code/cancel', needAdmin, ah(async (req, res) => {
  const sp = adminSub(req.params.code);
  if (sp.status === 'cancelled') throw fail('This plan is already cancelled.');
  const want = Math.max(0, Math.min(int(req.body?.refund_amount), sp.paid || 0));
  let left = want;
  for (const p of all('payments', `WHERE subscription_id = ? AND status = 'paid' ORDER BY id DESC`, [sp.id])) {
    if (left <= 0) break;
    const room = p.amount - (p.refund_amount || 0);
    if (room <= 0) continue;
    const amt = Math.min(room, left);
    let rid = 'manual';
    if (p.rzp_payment_id && !p.rzp_order_id.startsWith('offline_')) rid = (await rzpRefund(p.rzp_payment_id, amt, { subscription: sp.code })).id;
    update('payments', p.id, { refund_amount: (p.refund_amount || 0) + amt, refund_id: rid, status: (p.refund_amount || 0) + amt >= p.amount ? 'refunded' : 'paid' });
    left -= amt;
  }
  const refunded = want - left;
  update('subscriptions', sp.id, { status: 'cancelled', paid: (sp.paid || 0) - refunded, updated_at: now(),
    cancel_reason: [clean(req.body?.reason, 300) || `Cancelled by ${req.admin.name || req.admin.email}`, refunded ? `refunded ₹${refunded}` : ''].filter(Boolean).join(' · ') });
  res.json({ subscription: adminSubView(byId('subscriptions', sp.id)) });
}));

// Generic catalogue CRUD
const CATALOG = {
  event_types: ['slug', 'name', 'category', 'icon', 'blurb', 'shotlist', 'popular', 'quote_only', 'active', 'sort'],
  packages: ['code', 'name', 'hours', 'price', 'payout', 'tagline', 'deliverables', 'popular', 'active', 'sort'],
  addons: ['code', 'name', 'description', 'price', 'payout', 'max_qty', 'active', 'sort'],
  cities: ['name', 'state', 'status', 'areas', 'min_slots', 'sort'],
  coupons: ['code', 'kind', 'value', 'min_amount', 'max_discount', 'expires_on', 'usage_limit', 'first_only', 'active', 'note'],
  showcase: ['title', 'style', 'event', 'category', 'video_url', 'poster', 'duration', 'palette', 'active', 'sort'],
  plans: ['code', 'name', 'price', 'shoots', 'package_id', 'validity_days', 'tagline', 'perks', 'popular', 'active', 'sort'],
};
const pick = (table, body) => Object.fromEntries(Object.entries(body || {}).filter(([k]) => CATALOG[table].includes(k))
  .map(([k, v]) => [k, table === 'showcase' && ['video_url', 'poster'].includes(k) && v && !String(v).startsWith('/') ? link(v, k.replace('_', ' ')) : v]));
// A blank or zero-priced row would go live on the website at once, so check the merged row before saving.
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
const num = (v) => (v === '' || v == null ? NaN : Number(v));
function checkCatalogRow(table, row) {
  const text = (k) => String(row[k] ?? '').trim();
  const need = (ok, msg) => { if (!ok) throw fail(msg); };
  const keyCol = { event_types: 'slug', packages: 'code', addons: 'code', plans: 'code' }[table];
  if (keyCol && !text(keyCol)) row[keyCol] = slugify(row.name);
  if (table === 'showcase') need(text('title'), 'Add a title.');
  else if (table === 'coupons') {
    need(text('code'), 'Add a coupon code.');
    need(['flat', 'pct'].includes(row.kind), 'Choose the coupon type (flat ₹ or %).');
    need(num(row.value) > 0, 'Enter a discount value above 0.');
    need(row.kind !== 'pct' || num(row.value) <= 100, 'A percentage discount cannot be more than 100.');
  } else need(text('name'), 'Add a name.');
  if (keyCol) need(text(keyCol), 'Add a name made of letters or numbers.');
  if (table === 'packages') {
    need(num(row.hours) > 0, 'Enter the hours on site (more than 0).');
    need(num(row.price) > 0, 'Enter a customer price above ₹0.');
    need(num(row.payout) >= 0 && num(row.payout) <= num(row.price), 'Partner payout must be between ₹0 and the customer price.');
  }
  if (table === 'addons') {
    need(num(row.price) >= 0 && num(row.payout) >= 0, 'Enter a price and payout (₹0 or more).');
    need(num(row.payout) <= num(row.price) || num(row.price) === 0, 'Partner payout cannot be more than the price.');
  }
  if (table === 'cities') need(['live', 'soon'].includes(row.status), 'Choose whether the city is live or coming soon.');
  if (table === 'plans') {
    need(num(row.price) > 0, 'Enter a monthly price above ₹0.');
    need(num(row.shoots) > 0, 'Enter how many shoots the plan includes.');
    need(num(row.validity_days) > 0, 'Enter how many days the plan is valid for.');
    need(byId('packages', int(row.package_id)), 'Choose the package each plan shoot covers.');
  }
}
const saveCatalog = (fn) => {
  try { return fn(); } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw fail('That code or slug is already used by another item — pick a different one.');
    throw e;
  }
};
app.get('/api/admin/catalog/:table', needAdmin, ah((req, res) => {
  if (!CATALOG[req.params.table]) throw fail('Unknown table', 404);
  res.json({ rows: all(req.params.table, req.params.table === 'coupons' ? 'ORDER BY id DESC' : 'ORDER BY sort, id') });
}));
app.post('/api/admin/catalog/:table', needAdmin, ah((req, res) => {
  if (!CATALOG[req.params.table]) throw fail('Unknown table', 404);
  const row = pick(req.params.table, req.body);
  checkCatalogRow(req.params.table, row);
  const id = saveCatalog(() => insert(req.params.table, row));
  res.json({ row: byId(req.params.table, id) });
}));
app.patch('/api/admin/catalog/:table/:id', needAdmin, ah((req, res) => {
  if (!CATALOG[req.params.table]) throw fail('Unknown table', 404);
  const cur = byId(req.params.table, int(req.params.id));
  if (!cur) throw fail('Not found', 404);
  const changes = pick(req.params.table, req.body);
  const merged = { ...cur, ...changes };
  checkCatalogRow(req.params.table, merged);
  for (const k of ['slug', 'code']) if (k in merged && merged[k] !== cur[k]) changes[k] = merged[k];
  saveCatalog(() => update(req.params.table, int(req.params.id), changes));
  res.json({ row: byId(req.params.table, int(req.params.id)) });
}));
app.delete('/api/admin/catalog/:table/:id', needAdmin, ah((req, res) => {
  if (!CATALOG[req.params.table]) throw fail('Unknown table', 404);
  try { db.prepare(`DELETE FROM ${req.params.table} WHERE id = ?`).run(int(req.params.id)); }
  catch { throw fail('This item is used by bookings — switch it off instead of deleting.'); }
  res.json({ ok: true });
}));

app.get('/api/admin/settings', needAdmin, (req, res) => res.json({ settings: getSettings() }));
app.put('/api/admin/settings', needAdmin, (req, res) => {
  const allowed = Object.keys(getSettings());
  setSettings(Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k))));
  res.json({ settings: getSettings() });
});

// CSV exports
const csv = (rows) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    let s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // stop spreadsheet formulas in user text
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
};
app.get('/api/admin/export/:what.csv', needAdmin, (req, res) => {
  const q = {
    bookings: `SELECT b.code, b.status, b.date, b.start_time, b.hours, b.extra_hours, e.name event, p.name package, c.name city, b.area, b.address,
      b.contact_name, b.contact_phone, b.subtotal, b.discount, b.coupon_code, b.credit plan_credit, b.total, b.extra_amount, b.paid, s.name partner, b.payout, b.payout_status,
      b.due_at, b.delivered_at, b.created_at FROM bookings b LEFT JOIN event_types e ON e.id = b.event_type_id LEFT JOIN packages p ON p.id = b.package_id
      LEFT JOIN cities c ON c.id = b.city_id LEFT JOIN shooters s ON s.id = b.shooter_id WHERE b.status != 'pending_payment' ORDER BY b.date DESC`,
    payments: `SELECT COALESCE(b.code, sp.code) code, p.kind, p.amount, p.status, p.method, p.rzp_order_id, p.rzp_payment_id, p.refund_amount, p.refund_id, p.paid_at
      FROM payments p LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN subscriptions sp ON sp.id = p.subscription_id WHERE p.status != 'created' ORDER BY p.id DESC`,
    subscriptions: `SELECT sp.code, c.name, c.phone, sp.plan_name, sp.price, sp.shoots, sp.status, sp.starts_on, sp.ends_on, sp.paid, sp.paid_at, sp.cancel_reason
      FROM subscriptions sp LEFT JOIN customers c ON c.id = sp.customer_id WHERE sp.status != 'pending_payment' ORDER BY sp.id DESC`,
    payouts: `SELECT s.name, s.phone, s.upi, p.amount, p.booking_ids, p.ref, p.note, p.paid_at FROM payouts p JOIN shooters s ON s.id = p.shooter_id ORDER BY p.id DESC`,
    customers: `SELECT c.name, c.phone, c.email, c.created_at, COUNT(b.id) bookings, COALESCE(SUM(b.paid),0) spent FROM customers c
      LEFT JOIN bookings b ON b.customer_id = c.id AND b.status != 'pending_payment' GROUP BY c.id`,
    leads: `SELECT * FROM leads ORDER BY id DESC`,
  }[req.params.what];
  if (!q) return res.status(404).end();
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="${req.params.what}-${istDate()}.csv"`);
  res.send(csv(db.prepare(q).all()));
});

// ---------------------------------------------------------------- static (production)
const DIST = path.join(ROOT, 'dist');
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')));
}
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// HOST=127.0.0.1 keeps the port private behind a reverse proxy (VPS). Leave unset on managed hosting.
app.listen(PORT, process.env.HOST || undefined, () => {
  console.log(`ShootKaro API on http://localhost:${PORT}  ·  payments: ${rzp.configured ? (rzp.live ? 'LIVE' : 'test') : rzp.demo ? 'demo' : 'NOT CONFIGURED'}  ·  otp: ${process.env.OTP_PROVIDER || 'console'}`);
});
