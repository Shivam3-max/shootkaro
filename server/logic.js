import { db, all, one, byId, getSettings } from './db.js';

// All booking times are India Standard Time.
export const IST = '+05:30';
export const at = (date, time) => new Date(`${date}T${time}:00${IST}`);
const istParts = (d) => {
  const x = new Date(d.getTime() + 330 * 60000);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), min: x.getUTCHours() * 60 + x.getUTCMinutes() };
};
export const istDate = (d = new Date()) => {
  const p = istParts(d);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
};
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const fromMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const STATUS = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Booked — assigning creator',
  assigned: 'Booked — assigning creator',
  scheduled: 'Creator assigned',
  en_route: 'Creator on the way',
  shooting: 'Shoot in progress',
  editing: 'Editing your content',
  delivered: 'Delivered',
  revision: 'Revision in progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
export const HOLDS_SLOT = ['confirmed', 'assigned', 'scheduled', 'en_route', 'shooting'];
/** The shoot itself is over: from here the balance (advance bookings, extra time) is due. */
export const SHOOT_DONE = ['editing', 'delivered', 'revision', 'completed'];
export const LIVE = ['confirmed', 'assigned', 'scheduled', 'en_route', 'shooting', 'editing', 'delivered', 'revision', 'completed'];

/** Add `hours` of working time (e.g. 10:00–22:00 IST daily) to a moment. */
export function addWorkingHours(start, hours, s = getSettings()) {
  const ws = toMin(s.work_start || '10:00'), we = toMin(s.work_end || '22:00');
  let left = hours * 60;
  let t = new Date(start.getTime());
  for (let guard = 0; guard < 400 && left > 0; guard++) {
    const { min } = istParts(t);
    if (min < ws) { t = new Date(t.getTime() + (ws - min) * 60000); continue; }
    if (min >= we) { t = new Date(t.getTime() + (24 * 60 - min + ws) * 60000); continue; }
    const chunk = Math.min(left, we - min);
    t = new Date(t.getTime() + chunk * 60000);
    left -= chunk;
  }
  return t;
}

export function bookingEnd(b) {
  return new Date(at(b.date, b.start_time).getTime() + (b.hours || 0) * 3600000);
}

/** Price a booking. Throws a friendly error on bad input. */
export function quote({ package_id, addons = [], coupon_code, customer_id, extra_hours = 0, credit = 0 }) {
  // A missing or malformed id would reach SQLite as an unbindable value and leak its error text.
  const pkgId = Number(package_id);
  const pkg = Number.isInteger(pkgId) && pkgId > 0 ? byId('packages', pkgId) : null;
  if (!pkg || !pkg.active || !(pkg.price > 0) || !(pkg.hours > 0)) throw new Error('Please choose a package.');
  const catalog = Object.fromEntries(all('addons', 'WHERE active = 1').map((a) => [a.code, a]));
  const lines = [{ label: `${pkg.name} · ${pkg.hours} hrs`, amount: pkg.price }];
  let subtotal = pkg.price, payout = pkg.payout, hours = pkg.hours;
  const clean = [];
  for (const it of Array.isArray(addons) ? addons : []) {
    const a = catalog[it?.code];
    if (!a) continue;
    const qty = Math.max(0, Math.min(Number(it.qty) || 0, a.max_qty || 1));
    if (!qty) continue;
    clean.push({ code: a.code, name: a.name, qty, price: a.price, payout: a.payout });
    lines.push({ label: qty > 1 ? `${a.name} × ${qty}` : a.name, amount: a.price * qty });
    subtotal += a.price * qty;
    payout += a.payout * qty;
    if (a.code === 'extra_hour') hours += qty;
  }
  let discount = 0, coupon = null, couponError = null;
  if (coupon_code && !credit) { // coupons don't stack with a plan shoot
    const c = one('coupons', 'WHERE code = ? COLLATE NOCASE AND active = 1', [String(coupon_code).trim()]);
    const today = istDate();
    if (!c) couponError = 'This coupon code is not valid.';
    else if (c.expires_on && c.expires_on < today) couponError = 'This coupon has expired.';
    else if (c.usage_limit && c.used >= c.usage_limit) couponError = 'This coupon has been fully used.';
    else if (subtotal < (c.min_amount || 0)) couponError = `Valid on bookings of ₹${c.min_amount} or more.`;
    else if (c.first_only && customer_id && db.prepare(`SELECT COUNT(*) n FROM bookings WHERE customer_id = ? AND status NOT IN ('pending_payment','cancelled')`).get(customer_id).n > 0)
      couponError = 'This coupon is for your first booking only.';
    else {
      discount = c.kind === 'pct' ? Math.round((subtotal * c.value) / 100) : c.value;
      if (c.max_discount) discount = Math.min(discount, c.max_discount);
      discount = Math.min(discount, subtotal - 1);
      coupon = c.code;
    }
  }
  // A plan shoot covers the package (up to the plan's package value); add-ons are paid on top.
  const creditAmt = Math.max(0, Math.min(Number(credit) || 0, pkg.price));
  return { pkg, lines, addons: clean, subtotal, discount, coupon, couponError, credit: creditAmt, total: subtotal - discount - creditAmt, payout, hours, extra_hours };
}

/** Which start times are bookable for a city/date/duration. */
export function slots({ city_id, date, hours, exclude_id = 0 }) {
  const s = getSettings();
  const city = byId('cities', city_id);
  if (!city || city.status !== 'live') return { open: false, reason: 'We are not live in this city yet.', slots: [] };
  const today = istDate();
  const maxDate = istDate(new Date(Date.now() + (s.booking_window_days || 60) * 864e5));
  if (!date || date < today || date > maxDate) return { open: false, reason: 'Pick a date within the booking window.', slots: [] };

  const shooters = db.prepare(`SELECT COUNT(*) n FROM shooters WHERE status = 'approved' AND city_id = ?
    AND id NOT IN (SELECT shooter_id FROM shooter_blocks WHERE date = ?)`).get(city_id, date).n;
  const capacity = Math.max(shooters, city.min_slots || 0);
  const hold = new Date(Date.now() - 20 * 60000).toISOString(); // unpaid bookings hold a slot for 20 minutes
  const taken = db.prepare(`SELECT id, start_time, hours, extra_hours FROM bookings WHERE city_id = ? AND date = ? AND id != ?
    AND (status IN (${HOLDS_SLOT.map(() => '?').join(',')}) OR (status = 'pending_payment' AND created_at > ?))`)
    .all(city_id, date, exclude_id, ...HOLDS_SLOT, hold);

  const earliest = Date.now() + (s.min_lead_hours || 12) * 3600000;
  const out = [];
  const dur = Number(hours) * 60 || 120;
  for (let m = toMin(s.slot_start || '06:00'); m <= toMin(s.slot_end || '22:00'); m += 30) {
    const start = fromMin(m);
    const tooSoon = at(date, start).getTime() < earliest;
    // add 60 min travel buffer around each job
    const overlap = taken.filter((b) => {
      const bs = toMin(b.start_time), be = bs + ((b.hours || 0) + (b.extra_hours || 0)) * 60;
      return m < be + 60 && m + dur + 60 > bs;
    }).length;
    out.push({ time: start, available: !tooSoon && overlap < capacity, tooSoon });
  }
  return { open: true, capacity, slots: out };
}

export function refundFor(b, s = getSettings()) {
  const hrs = (at(b.date, b.start_time).getTime() - Date.now()) / 3600000;
  if (hrs >= (s.cancel_full_refund_hours || 48)) return { pct: 100, amount: b.paid };
  if (hrs >= (s.cancel_half_refund_hours || 24)) return { pct: 50, amount: Math.round(b.paid / 2) };
  return { pct: 0, amount: 0 };
}

export function balanceOf(b) {
  return Math.max(0, (b.total || 0) + (b.extra_amount || 0) - (b.paid || 0));
}

// ---------------------------------------------------------------- monthly plans
export const addDays = (date, n) => istDate(new Date(at(date, '12:00').getTime() + n * 864e5));

/** Shoots taken from a plan: bookings holding a credit, minus unpaid checkouts older than the 20-minute hold. */
export function creditsUsed(subId, excludeId = 0) {
  const hold = new Date(Date.now() - 20 * 60000).toISOString();
  return db.prepare(`SELECT COUNT(*) n FROM bookings WHERE subscription_id = ? AND credit_used = 1 AND id != ?
    AND NOT (status = 'pending_payment' AND created_at < ?)`).get(subId, excludeId, hold).n;
}

export function subView(s) {
  if (!s) return s;
  const today = istDate();
  const used = creditsUsed(s.id);
  const state = s.status !== 'active' ? s.status : s.ends_on < today ? 'expired' : s.starts_on > today ? 'upcoming' : 'active';
  const pkg = byId('packages', s.package_id);
  return { ...s, used, left: state === 'expired' ? 0 : Math.max(0, s.shoots - used), state,
    package: pkg ? { id: pkg.id, name: pkg.name, hours: pkg.hours } : null };
}

/** The paid plan that covers a shoot on `date` and still has a shoot left (earliest-ending first). */
export function planFor(customer_id, date) {
  if (!customer_id || !date) return null;
  const subs = all('subscriptions', `WHERE customer_id = ? AND status = 'active' AND starts_on <= ? AND ends_on >= ? ORDER BY ends_on, id`, [customer_id, date, date]);
  for (const s of subs) { const v = subView(s); if (v.left > 0) return v; }
  return null;
}

/** Activate a paid subscription. A renewal bought while a plan is running starts the day after it ends. */
export function activateSubscription(sub) {
  const today = istDate();
  const last = db.prepare(`SELECT MAX(ends_on) e FROM subscriptions WHERE customer_id = ? AND status = 'active' AND id != ? AND ends_on >= ?`)
    .get(sub.customer_id, sub.id, today).e;
  const starts_on = last ? addDays(last, 1) : today;
  return { status: 'active', starts_on, ends_on: addDays(starts_on, (sub.validity_days || 30) - 1) };
}
