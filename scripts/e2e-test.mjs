// End-to-end API test of ShootKaro across customer, partner and admin roles.
const BASE = process.argv[2] || 'http://localhost:3899';
let pass = 0, failN = 0; const fails = [];
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log('  PASS', name); } else { failN++; fails.push(name); console.log('  FAIL', name, extra); } };
const section = (t) => console.log('\n== ' + t);

let ipN = 10;
function client() {
  const ip = `10.0.0.${ipN++}`;
  const jar = {};
  return async function call(path, { method = 'GET', body, raw } = {}) {
    const r = await fetch(BASE + path, {
      method,
      headers: { "x-forwarded-for": ip, ...(body ? { "content-type": "application/json" } : {}), cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers };
  };
}
const ist = (d = 0) => new Date(Date.now() + 330 * 60000 + d * 864e5).toISOString().slice(0, 10);

const cust = client(), cust2 = client(), partner = client(), partner2 = client(), admin = client(), anon = client();
const CPH = '9876500001', C2PH = '9876500002', PPH = '9876511111', P2PH = '9876522222';

async function otpLogin(c, phone, role, name) {
  const o = await c('/api/auth/otp', { method: 'POST', body: { phone, role } });
  const v = await c('/api/auth/verify', { method: 'POST', body: { phone, role, code: o.data.devCode, name } });
  return { o, v };
}

section('Public site');
const health = await anon('/api/health'); ok(health.data.ok, 'health endpoint');
const cfg = (await anon('/api/config')).data;
ok(cfg.events?.length === 40, 'config lists 40 event types', cfg.events?.length);
ok(cfg.packages?.length === 4, 'config lists 4 packages');
ok(cfg.payments?.mode === 'demo', 'payments in demo mode locally', cfg.payments?.mode);
ok(!JSON.stringify(cfg.cities).includes('min_slots'), 'city capacity hidden from public');
const home = await anon('/'); ok(home.status === 200 && String(home.data).includes('<div id="root">'), 'SPA index served at /');
const deep = await anon('/my/SK123456'); ok(deep.status === 200, 'SPA deep link served (client routing)');
const api404 = await anon('/api/nope'); ok(api404.status === 404, 'unknown API returns 404 JSON');
const lead = await anon('/api/leads', { method: 'POST', body: { kind: 'waitlist', name: 'Wait Lister', phone: '9876599999', city: 'Ludhiana' } });
ok(lead.data.ok, 'waitlist lead submitted');
const custom = await anon('/api/leads', { method: 'POST', body: { kind: 'custom', name: 'Wed Ding', phone: '9876599998', message: '3 day wedding' } });
ok(custom.data.ok, 'custom-quote lead submitted');
const badLead = await anon('/api/leads', { method: 'POST', body: { name: 'x', phone: '123' } });
ok(badLead.status === 400, 'lead with bad phone rejected');

section('Customer login + booking');
const { o: co, v: cv } = await otpLogin(cust, CPH, 'customer', 'Asha Customer');
ok(co.data.devCode?.length === 6, 'OTP issued (dev code shown in non-production)');
ok(cv.data.customer?.phone === CPH, 'customer logged in via OTP');
const wrong = await cust2('/api/auth/otp', { method: 'POST', body: { phone: C2PH } });
const wv = await cust2('/api/auth/verify', { method: 'POST', body: { phone: C2PH, code: '000000' } });
ok(wv.status === 400, 'wrong OTP rejected');
const again = await cust2('/api/auth/otp', { method: 'POST', body: { phone: C2PH } });
ok(again.status === 429, 'new code for the same number within 30 s refused (SMS cost protection)');
const rv2 = await cust2('/api/auth/verify', { method: 'POST', body: { phone: C2PH, code: wrong.data.devCode, name: 'Bina Other' } });
ok(rv2.data.customer?.phone === C2PH, 'right code still works after a wrong attempt');

const city = cfg.cities.find((c) => c.name === 'Chandigarh');
const ev = cfg.events.find((e) => e.slug === 'birthday');
const quoteOnly = cfg.events.find((e) => e.quote_only);
const pkg = cfg.packages.find((p) => p.code === 'essential');
const date = ist(3), date2 = ist(4);
const sl = (await anon(`/api/slots?city_id=${city.id}&date=${date}&hours=3`)).data;
ok(sl.open && sl.slots.some((s) => s.available), 'slots open for a live city', JSON.stringify(sl).slice(0, 120));
const soon = cfg.cities.find((c) => c.status === 'soon');
ok((await anon(`/api/slots?city_id=${soon.id}&date=${date}`)).data.open === false, 'non-live city has no slots');
const q = (await cust('/api/quote', { method: 'POST', body: { package_id: pkg.id, addons: [{ code: 'extra_hour', qty: 1 }, { code: 'teaser', qty: 1 }], coupon_code: 'FIRST300' } })).data;
ok(q.subtotal === 2999 + 999 + 499 && q.discount === 300 && q.total === 4197, 'quote: package + add-ons − FIRST300', JSON.stringify(q));
const unauthBook = await anon('/api/bookings', { method: 'POST', body: {} });
ok(unauthBook.status === 401, 'booking requires login');
const qo = await cust('/api/bookings', { method: 'POST', body: { event_type_id: quoteOnly.id } });
ok(qo.status === 400, 'quote-only event cannot be booked directly');

const bookBody = (over = {}) => ({
  event_type_id: ev.id, package_id: pkg.id, addons: [{ code: 'extra_hour', qty: 1 }, { code: 'teaser', qty: 1 }], coupon_code: 'FIRST300',
  city_id: city.id, area: 'Sector 17', address: 'House 12, Sector 17-C, Chandigarh', pincode: '160017', date, start_time: '11:00',
  contact_name: 'Asha Customer', contact_phone: CPH, notes: 'Surprise party', style: 'Cinematic', must_capture: 'Cake cutting',
  reference_link: 'https://instagram.com/reel/abc', payment_mode: 'advance', ...over,
});
const bk = await cust('/api/bookings', { method: 'POST', body: bookBody() });
ok(bk.status === 200 && bk.data.booking?.status === 'pending_payment', 'booking created (pending payment)', JSON.stringify(bk.data).slice(0, 200));
const code = bk.data.booking?.code;
ok(bk.data.booking?.payment_mode === 'advance' && bk.data.booking?.total === 4197, 'advance mode, correct total');

const other = await cust2(`/api/my/bookings/${code}`);
ok(other.status === 404, 'another customer cannot see this booking');
const pay = await cust(`/api/my/bookings/${code}/pay`, { method: 'POST' });
ok(pay.data.demo && pay.data.amount === 99900, 'advance order for ₹999 created', JSON.stringify(pay.data).slice(0, 150));
const badSig = await cust('/api/payments/verify', { method: 'POST', body: { order_id: pay.data.order_id, payment_id: 'x', signature: 'nope' } });
ok(badSig.status === 400, 'bad payment signature rejected');
const crossPay = await cust2('/api/payments/verify', { method: 'POST', body: { order_id: pay.data.order_id, payment_id: 'x', signature: 'demo' } });
ok(crossPay.status === 404, 'other customer cannot confirm this payment');
const ver = await cust('/api/payments/verify', { method: 'POST', body: { order_id: pay.data.order_id, payment_id: 'pay_demo_1', signature: 'demo' } });
ok(ver.data.booking?.status === 'confirmed' && ver.data.booking?.paid === 999, 'payment verified → booking confirmed');
ok(ver.data.booking?.balance === 3198, 'balance due shown', ver.data.booking?.balance);
ok(ver.data.booking?.start_otp === null, 'start code hidden until a creator is assigned');
const verAgain = await cust('/api/payments/verify', { method: 'POST', body: { order_id: pay.data.order_id, payment_id: 'pay_demo_1', signature: 'demo' } });
ok(verAgain.data.booking?.paid === 999, 'verifying twice does not double-count payment');
const earlyBal = await cust(`/api/my/bookings/${code}/pay`, { method: 'POST' });
ok(earlyBal.status === 400 && /after|complete/i.test(earlyBal.data.error), 'balance cannot be paid before the shoot is complete', JSON.stringify(earlyBal.data));
ok((await cust(`/api/my/bookings/${code}`)).data.booking?.balance_due_now === false, 'balance not yet due before the shoot');
const coupon2 = await cust('/api/quote', { method: 'POST', body: { package_id: pkg.id, coupon_code: 'FIRST300' } });
ok(coupon2.data.couponError, 'first-booking coupon refused on second booking');
const brief = await cust(`/api/my/bookings/${code}`, { method: 'PATCH', body: { music: 'Arijit songs', guests: '40' } });
ok(brief.data.booking?.music === 'Arijit songs', 'customer edits shoot brief');
const list = await cust('/api/my/bookings');
ok(list.data.bookings?.some((b) => b.code === code), 'booking listed in My bookings');

section('Partner application + approval');
const ja = await anon('/api/join', { method: 'POST', body: { name: 'Ravi Creator', phone: PPH, city_id: city.id, skills: ['Reels', 'Photos'], gear: { camera: 'Sony A7III' }, agree: true, upi: 'ravi@upi' } });
ok(ja.data.ok, 'partner applies on Join page');
const dup = await anon('/api/join', { method: 'POST', body: { name: 'Ravi', phone: PPH, city_id: city.id, agree: true } });
ok(dup.status === 400, 'duplicate application refused');
await anon('/api/join', { method: 'POST', body: { name: 'Sunny Second', phone: P2PH, city_id: city.id, agree: true } });
const unknownP = await anon('/api/auth/otp', { method: 'POST', body: { phone: '9876533333', role: 'shooter' } });
ok(unknownP.status === 400, 'partner OTP refused for unregistered number');
await otpLogin(partner, PPH, 'shooter');
const pme = await partner('/api/partner/me');
ok(pme.data.shooter?.status === 'pending', 'partner sees pending status');
const pendingAct = await partner(`/api/partner/jobs/${code}/claim`, { method: 'POST' });
ok(pendingAct.status === 403, 'pending partner cannot take jobs');

section('Admin');
const noAdmin = await anon('/api/admin/overview');
ok(noAdmin.status === 401, 'admin API requires login');
const badLogin = await admin('/api/admin/login', { method: 'POST', body: { email: 'admin@test.local', password: 'wrong' } });
ok(badLogin.status === 401, 'wrong admin password rejected');
const al = await admin('/api/admin/login', { method: 'POST', body: { email: 'admin@test.local', password: 'TestAdmin12345' } });
ok(al.data.admin?.role === 'owner', 'admin logs in');
const custCookieAsAdmin = await cust('/api/admin/overview');
ok(custCookieAsAdmin.status === 401, 'customer session cannot reach admin API');
const ov = await admin('/api/admin/overview');
ok(ov.data.kpi?.applications === 2 && ov.data.kpi?.upcoming >= 1, 'overview KPIs (2 applications, upcoming booking)', JSON.stringify(ov.data.kpi));
const shooters = (await admin('/api/admin/shooters')).data.shooters;
const ravi = shooters.find((s) => s.phone === PPH), sunny = shooters.find((s) => s.phone === P2PH);
await admin(`/api/admin/shooters/${ravi.id}`, { method: 'PATCH', body: { status: 'approved', admin_notes: 'Good portfolio' } });
await admin(`/api/admin/shooters/${sunny.id}`, { method: 'PATCH', body: { status: 'approved' } });
ok((await partner('/api/partner/me')).data.shooter?.status === 'approved', 'admin approves partner');
ok((await partner('/api/partner/me')).data.shooter?.admin_notes === undefined, 'admin notes hidden from partner');
const det = await admin(`/api/admin/bookings/${code}`);
ok(det.data.candidates?.length === 2, 'booking detail lists 2 free candidates');
const offer = await admin(`/api/admin/bookings/${code}/assign`, { method: 'POST', body: { shooter_id: ravi.id } });
ok(offer.data.booking?.status === 'assigned', 'admin offers job to partner');

section('Partner shoot day');
let jobs = (await partner('/api/partner/jobs')).data;
ok(jobs.offers?.some((j) => j.code === code), 'offer appears in partner app');
const offerJob = jobs.offers.find((j) => j.code === code);
ok(offerJob.address === null && offerJob.contact_phone === null, 'address/contact hidden before accepting');
const p2view = await partner2(`/api/partner/jobs/${code}`);
ok(p2view.status === 401, 'logged-out partner cannot open job');
await otpLogin(partner2, P2PH, 'shooter');
const p2steal = await partner2(`/api/partner/jobs/${code}/accept`, { method: 'POST' });
ok(p2steal.status === 404, 'other partner cannot accept someone else’s offer');
const acc = await partner(`/api/partner/jobs/${code}/accept`, { method: 'POST' });
ok(acc.data.job?.status === 'scheduled' && acc.data.job?.address, 'partner accepts → address revealed');
const custSees = (await cust(`/api/my/bookings/${code}`)).data.booking;
ok(custSees.shooter?.name === 'Ravi Creator' && /^\d{4}$/.test(custSees.start_otp), 'customer sees creator + 4-digit start code');
ok(custSees.payout === undefined && custSees.admin_notes === undefined, 'customer view hides payout/admin notes');
const blockClash = await partner('/api/partner/blocks', { method: 'POST', body: { date } });
ok(blockClash.status === 400, 'partner cannot block a date with a job');
await partner(`/api/partner/jobs/${code}/en_route`, { method: 'POST' });
const badStart = await partner(`/api/partner/jobs/${code}/start`, { method: 'POST', body: { otp: '0000' } });
ok(badStart.status === 400, 'wrong start code rejected');
const st = await partner(`/api/partner/jobs/${code}/start`, { method: 'POST', body: { otp: custSees.start_otp } });
ok(st.data.job?.status === 'shooting', 'shoot started with customer start code');
const end = await partner(`/api/partner/jobs/${code}/end`, { method: 'POST', body: { extra_hours: 1 } });
ok(end.data.job?.status === 'editing' && end.data.job?.extra_hours === 1, 'shoot ended with 1 extra hour');
ok(end.data.job?.payout === 1200 + 400 + 400, 'payout includes extra-hour add-on and logged extra hour', end.data.job?.payout);
const badRaw = await partner(`/api/partner/jobs/${code}/raw`, { method: 'POST', body: { links: ['javascript:alert(1)'] } });
ok(badRaw.status === 400, 'raw link must be https');
const raw = await partner(`/api/partner/jobs/${code}/raw`, { method: 'POST', body: { links: ['https://we.tl/t-abc123'], files: '320' } });
ok(raw.data.job?.raw_links?.[0]?.host === 'WeTransfer', 'raw footage link uploaded');

section('Delivery, balance, revision, review');
const afterShoot = (await cust(`/api/my/bookings/${code}`)).data.booking;
ok(afterShoot.balance === 3198 + 999, 'extra hour added to customer balance', afterShoot.balance);
ok(afterShoot.balance_due_now === true && afterShoot.events.some((e) => /now due/.test(e.text)), 'balance becomes due when the shoot ends');
const dlv = await admin(`/api/admin/bookings/${code}/deliver`, { method: 'POST', body: { links: ['https://drive.google.com/drive/folders/final1'] } });
ok(dlv.data.booking?.status === 'delivered', 'admin delivers final files');
let cb = (await cust(`/api/my/bookings/${code}`)).data.booking;
ok(cb.deliverables_locked && cb.deliverables.length === 0, 'files locked while balance is due');
const bal = await cust(`/api/my/bookings/${code}/pay`, { method: 'POST' });
ok(bal.data.amount === (3198 + 999) * 100, 'balance order created for remaining amount');
await cust('/api/payments/verify', { method: 'POST', body: { order_id: bal.data.order_id, payment_id: 'pay_demo_2', signature: 'demo' } });
cb = (await cust(`/api/my/bookings/${code}`)).data.booking;
ok(!cb.deliverables_locked && cb.deliverables.length === 1 && cb.balance === 0, 'balance paid → files unlocked');
const rev = await cust(`/api/my/bookings/${code}/revision`, { method: 'POST', body: { note: 'Please use a different song' } });
ok(rev.data.booking?.status === 'revision', 'customer requests revision');
const rev2 = await admin(`/api/admin/bookings/${code}/deliver`, { method: 'POST', body: { links: ['https://drive.google.com/drive/folders/final2'] } });
ok(rev2.data.booking?.status === 'delivered', 'admin re-delivers after revision');
const rev3 = await cust(`/api/my/bookings/${code}/revision`, { method: 'POST', body: { note: 'One more change please' } });
ok(rev3.status === 400, 'second free revision refused');
const rv = await cust(`/api/my/bookings/${code}/review`, { method: 'POST', body: { rating: 5, text: 'Loved the reel!' } });
ok(rv.data.booking?.status === 'completed', 'customer rates 5★ → completed');
const reviews = (await admin('/api/admin/reviews')).data.reviews;
await admin(`/api/admin/reviews/${reviews[0].id}`, { method: 'PATCH', body: { featured: true } });
const cfg2 = (await anon('/api/config')).data;
ok(cfg2.reviews?.[0]?.name === 'Asha', 'featured review shows on homepage (first name only)');
ok((await partner('/api/partner/me')).data.shooter?.rating === 5, 'partner rating updated');

section('Payouts');
const earn = (await partner('/api/partner/earnings')).data;
ok(earn.pending === 2000, 'partner earnings show ₹2000 pending', earn.pending);
const po = (await admin('/api/admin/payouts')).data;
ok(po.due?.[0]?.amount === 2000, 'admin sees payout due');
const pp = await admin('/api/admin/payouts', { method: 'POST', body: { shooter_id: ravi.id, ref: 'UTR123' } });
ok(pp.data.amount === 2000, 'admin marks payout paid');
ok((await partner('/api/partner/earnings')).data.paid === 2000, 'partner sees payout as paid');

section('Job board, reschedule, cancel + refund');
const bk2 = await cust('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, addons: [], payment_mode: 'full', date: date2, start_time: '15:00' }) });
const code2 = bk2.data.booking?.code;
const p2 = await cust(`/api/my/bookings/${code2}/pay`, { method: 'POST' });
ok(p2.data.amount === 299900, 'full payment order ₹2999');
await cust('/api/payments/verify', { method: 'POST', body: { order_id: p2.data.order_id, payment_id: 'pay_demo_3', signature: 'demo' } });
const board = (await partner2('/api/partner/jobs')).data.open;
ok(board?.some((j) => j.code === code2), 'confirmed job appears on open job board');
const claim = await partner2(`/api/partner/jobs/${code2}/claim`, { method: 'POST' });
ok(claim.data.job?.status === 'scheduled', 'partner claims job from board');
const claim2 = await partner(`/api/partner/jobs/${code2}/claim`, { method: 'POST' });
ok(claim2.status >= 400, 'second partner cannot claim the same job');
const resch = await cust(`/api/my/bookings/${code2}/reschedule`, { method: 'POST', body: { date: ist(5), start_time: '12:00' } });
ok(resch.data.booking?.date === ist(5), 'customer reschedules once', JSON.stringify(resch.data).slice(0, 150));
const resch2 = await cust(`/api/my/bookings/${code2}/reschedule`, { method: 'POST', body: { date: ist(6), start_time: '12:00' } });
ok(resch2.status === 400, 'second reschedule refused');
const cancel = await cust(`/api/my/bookings/${code2}/cancel`, { method: 'POST', body: { reason: 'Plans changed' } });
ok(cancel.data.booking?.status === 'cancelled' && cancel.data.booking?.refund_due === 2999, 'cancel >48h → 100% refund due', JSON.stringify(cancel.data).slice(0, 200));
const refund = await admin(`/api/admin/bookings/${code2}/refund`, { method: 'POST', body: {} });
ok(refund.data.booking?.refund_status === 'refunded' && refund.data.booking?.paid === 0, 'admin processes refund');

section('Admin manual booking, offline payment, catalog, settings, exports');
const man = await admin('/api/admin/bookings', { method: 'POST', body: { phone: '9876544444', name: 'Walk In', event_type_id: ev.id, package_id: pkg.id, city_id: city.id, date: ist(7), start_time: '10:00', address: 'Office, Industrial Area', custom_total: 2500 } });
ok(man.data.booking?.total === 2500 && man.data.booking?.source === 'admin', 'manual booking with custom price');
const off = await admin(`/api/admin/bookings/${man.data.booking.code}/offline-payment`, { method: 'POST', body: { amount: 2500, method: 'UPI', ref: 'UPI-REF' } });
ok(off.data.booking?.status === 'confirmed' && off.data.booking?.paid === 2500, 'offline payment confirms booking');
const overpay = await admin(`/api/admin/bookings/${man.data.booking.code}/offline-payment`, { method: 'POST', body: { amount: 999999, method: 'UPI' } });
ok(overpay.status === 400 && /due/.test(overpay.data.error), 'offline payment above the balance refused', JSON.stringify(overpay.data));
const note = await admin(`/api/admin/bookings/${man.data.booking.code}/note`, { method: 'POST', body: { text: 'VIP client' } });
ok(note.data.booking?.events.some((e) => e.type === 'internal'), 'internal note added');
const cnew = await admin('/api/admin/catalog/coupons', { method: 'POST', body: { code: 'DIWALI10', kind: 'pct', value: 10, max_discount: 500, active: 1 } });
ok(cnew.data.row?.code === 'DIWALI10', 'admin creates coupon');
const q10 = (await anon('/api/quote', { method: 'POST', body: { package_id: pkg.id, coupon_code: 'diwali10' } })).data;
ok(q10.discount === 300, '10% coupon applies (case-insensitive)', JSON.stringify(q10));
const qNoPkg = await anon('/api/quote', { method: 'POST', body: { package: 'essential', addons: [null] } });
ok(qNoPkg.status === 400 && qNoPkg.data.error === 'Please choose a package.', 'quote without package_id gives a friendly error', JSON.stringify(qNoPkg.data));
const qBadAddon = await anon('/api/quote', { method: 'POST', body: { package_id: pkg.id, addons: [null, 'x'] } });
ok(qBadAddon.status === 200 && qBadAddon.data.total === pkg.price, 'quote ignores malformed add-ons', JSON.stringify(qBadAddon.data));
const blankPkg = await admin('/api/admin/catalog/packages', { method: 'POST', body: { name: '', code: '', hours: 0, price: 0, payout: 0, deliverables: [], active: 1 } });
ok(blankPkg.status === 400 && /name/i.test(blankPkg.data.error), 'blank package refused', JSON.stringify(blankPkg.data));
const freePkg = await admin('/api/admin/catalog/packages', { method: 'POST', body: { name: 'Freebie', hours: 2, price: 0, payout: 0, active: 1 } });
ok(freePkg.status === 400 && /price/i.test(freePkg.data.error), '₹0 package refused', JSON.stringify(freePkg.data));
const rich = await admin('/api/admin/catalog/packages', { method: 'POST', body: { name: 'Mini', hours: 1, price: 500, payout: 900, active: 0 } });
ok(rich.status === 400 && /payout/i.test(rich.data.error), 'payout above price refused');
const zeroEdit = await admin(`/api/admin/catalog/packages/${pkg.id}`, { method: 'PATCH', body: { price: 0 } });
ok(zeroEdit.status === 400 && (await anon('/api/config')).data.packages.some((p) => p.id === pkg.id && p.price === pkg.price), 'editing a package to ₹0 refused, price unchanged');
const okEdit = await admin(`/api/admin/catalog/packages/${pkg.id}`, { method: 'PATCH', body: { tagline: 'Most booked' } });
ok(okEdit.status === 200 && okEdit.data.row?.tagline === 'Most booked', 'partial package edit still works');
const autoCode = await admin('/api/admin/catalog/addons', { method: 'POST', body: { name: 'Photo Booth', price: 999, payout: 400, active: 0 } });
ok(autoCode.status === 200 && autoCode.data.row?.code === 'photo_booth', 'blank add-on code made from the name', JSON.stringify(autoCode.data).slice(0, 120));
const dupCode = await admin('/api/admin/catalog/addons', { method: 'POST', body: { name: 'Photo Booth', price: 999, payout: 400, active: 0 } });
ok(dupCode.status === 400 && /already used/.test(dupCode.data.error), 'duplicate code gives a friendly error', JSON.stringify(dupCode.data));
const badCoupon = await admin('/api/admin/catalog/coupons', { method: 'POST', body: { code: 'BIG', kind: 'pct', value: 150, active: 0 } });
ok(badCoupon.status === 400, 'coupon over 100% refused');
const badPlan = await admin('/api/admin/catalog/plans', { method: 'POST', body: { name: 'Odd', price: 1000, shoots: 2, validity_days: 30, package_id: 0, active: 0 } });
ok(badPlan.status === 400 && /package/i.test(badPlan.data.error), 'plan without a package refused');
const badTable = await admin('/api/admin/catalog/admins');
ok(badTable.status === 404, 'catalog API refuses non-catalog tables');
const sets = await admin('/api/admin/settings', { method: 'PUT', body: { support_phone: '9800000000', evil_key: 'x' } });
ok(sets.data.settings?.support_phone === '9800000000' && !('evil_key' in sets.data.settings), 'settings saved; unknown keys ignored');
for (const w of ['bookings', 'payments', 'payouts', 'customers', 'leads']) {
  const e = await admin(`/api/admin/export/${w}.csv`);
  ok(e.status === 200 && String(e.data).length > 10, `CSV export: ${w}`);
}
const team = await admin('/api/admin/team', { method: 'POST', body: { name: 'Ops', email: 'ops@test.local', password: 'OpsPass12345', role: 'ops' } });
ok(team.data.ok, 'owner adds ops team member');
const ops = client();
await ops('/api/admin/login', { method: 'POST', body: { email: 'ops@test.local', password: 'OpsPass12345' } });
const opsTeam = await ops('/api/admin/team', { method: 'POST', body: { name: 'x', email: 'x@test.local', password: 'xxxxxxxxxxxx' } });
ok(opsTeam.status === 400, 'ops member cannot add team');
const cal = await admin(`/api/admin/calendar?from=${ist(0)}&to=${ist(30)}`);
ok(cal.data.bookings?.length >= 1, 'calendar view returns bookings');
const leads = (await admin('/api/admin/leads')).data.leads;
ok(leads.length === 2, 'leads visible to admin');

section('Security');
const xss = await cust('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, date: ist(8), reference_link: 'javascript:alert(document.cookie)' }) });
ok(xss.status === 400, 'javascript: reference link refused', JSON.stringify(xss.data).slice(0, 120));
const xss2 = await cust('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, date: ist(8), map_link: 'data:text/html,<script>alert(1)</script>' }) });
ok(xss2.status === 400, 'data: map link refused');
const bare = await cust('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, date: ist(8), start_time: '17:00', reference_link: 'instagram.com/reel/xyz' }) });
ok(bare.data.booking?.reference_link === 'https://instagram.com/reel/xyz', 'link without https:// is normalised', bare.data.booking?.reference_link);
const xssBrief = await cust(`/api/my/bookings/${bare.data.booking?.code}`, { method: 'PATCH', body: { reference_link: 'javascript:alert(1)' } });
ok(xssBrief.status === 400, 'javascript: link refused when editing brief');
const xssAdmin = await admin(`/api/admin/bookings/${bare.data.booking?.code}/edit`, { method: 'POST', body: { map_link: 'javascript:alert(1)' } });
ok(xssAdmin.status === 400, 'javascript: link refused in admin edit');
const xssPort = await anon('/api/join', { method: 'POST', body: { name: 'Bad Port', phone: '9876555555', city_id: city.id, agree: true, portfolio: ['javascript:alert(1)'] } });
ok(xssPort.status === 400, 'javascript: portfolio link refused');
const xssPartner = await partner('/api/partner/me', { method: 'PATCH', body: { portfolio: ['javascript:alert(1)'] } });
ok(xssPartner.status === 400, 'javascript: portfolio refused in partner profile (clean JSON error)', xssPartner.status);

section('Paid after cancel');
const pac = await cust('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, addons: [], payment_mode: 'full', date: ist(9), start_time: '09:00' }) });
const pacOrder = await cust(`/api/my/bookings/${pac.data.booking.code}/pay`, { method: 'POST' });
await cust(`/api/my/bookings/${pac.data.booking.code}/cancel`, { method: 'POST' });
const pacPaid = await cust('/api/payments/verify', { method: 'POST', body: { order_id: pacOrder.data.order_id, payment_id: 'pay_demo_9', signature: 'demo' } });
ok(pacPaid.data.booking?.status === 'cancelled' && pacPaid.data.booking?.refund_due === 2999 && pacPaid.data.booking?.refund_status === 'pending',
  'payment on a cancelled booking is flagged for refund', JSON.stringify(pacPaid.data.booking && { s: pacPaid.data.booking.status, r: pacPaid.data.booking.refund_due, rs: pacPaid.data.booking.refund_status }));

section('Monthly plans');
ok(cfg.plans?.length === 3, 'config lists 3 monthly plans');
const [basic, pro, max] = ['basic', 'pro', 'max'].map((c) => cfg.plans.find((p) => p.code === c));
ok(basic?.price === 5000 && basic.shoots === 3 && pro?.price === 10000 && pro.shoots === 7 && max?.price === 15000 && max.shoots === 12,
  'plans: Basic ₹5,000/3 · Pro ₹10,000/7 · Max ₹15,000/12');
ok(basic.package?.name === 'Essential' && basic.package.hours === 2, 'each plan shoot covers the 2-hr Essential package');
ok((await anon('/api/my/subscriptions', { method: 'POST', body: { plan_id: basic.id } })).status === 401, 'buying a plan requires login');
const cust3 = client();
await otpLogin(cust3, '9876500003', 'customer', 'Chirag Brand');
const sub1 = (await cust3('/api/my/subscriptions', { method: 'POST', body: { plan_id: basic.id } })).data.subscription;
ok(sub1?.status === 'pending_payment' && /^SP\d{6}$/.test(sub1.code), 'plan checkout created');
const subOrder = (await cust3(`/api/my/subscriptions/${sub1.code}/pay`, { method: 'POST' })).data;
ok(subOrder.amount === 500000, 'plan order for ₹5,000', subOrder.amount);
ok((await cust2('/api/payments/verify', { method: 'POST', body: { order_id: subOrder.order_id, payment_id: 'x', signature: 'demo' } })).status === 404, 'other customer cannot confirm a plan payment');
const subPaid = (await cust3('/api/payments/verify', { method: 'POST', body: { order_id: subOrder.order_id, payment_id: 'pay_demo_p1', signature: 'demo' } })).data.subscription;
ok(subPaid?.state === 'active' && subPaid.left === 3 && subPaid.starts_on === ist(0) && subPaid.ends_on === ist(29), 'plan paid → active for 30 days with 3 shoots', JSON.stringify(subPaid && { s: subPaid.state, l: subPaid.left, a: subPaid.starts_on, e: subPaid.ends_on }));
ok((await cust3(`/api/my/subscriptions/${sub1.code}/pay`, { method: 'POST' })).status === 400, 'a paid plan cannot be paid again');
const pq = (await cust3('/api/quote', { method: 'POST', body: { package_id: pkg.id, use_plan: true, date: ist(5), coupon_code: 'FIRST300' } })).data;
ok(pq.credit === 2999 && pq.total === 0 && pq.discount === 0 && pq.plan?.left === 3, 'quote: plan shoot covers Essential, coupon not stacked', JSON.stringify(pq));
const pqOut = (await cust3('/api/quote', { method: 'POST', body: { package_id: pkg.id, use_plan: true, date: ist(40) } })).data;
ok(pqOut.plan === null && pqOut.total === 2999, 'no plan credit for a date outside the plan month');
const planBook = (over) => cust3('/api/bookings', { method: 'POST', body: bookBody({ coupon_code: undefined, addons: [], payment_mode: 'full', use_plan: true, ...over }) });
const pb1 = (await planBook({ date: ist(5), start_time: '11:00' })).data.booking;
ok(pb1?.status === 'confirmed' && pb1.total === 0 && pb1.credit === 2999 && pb1.paid === 0 && pb1.plan?.code === sub1.code, 'Essential on a plan is confirmed with nothing to pay', JSON.stringify(pb1 && { s: pb1.status, t: pb1.total, c: pb1.credit }));
const halfDay = cfg.packages.find((p) => p.code === 'classic');
const pb2 = (await planBook({ package_id: halfDay.id, date: ist(6), start_time: '11:00' })).data.booking;
ok(pb2?.status === 'pending_payment' && pb2.total === halfDay.price - 2999, 'bigger package on a plan: pay only the difference', pb2?.total);
const pb2Order = (await cust3(`/api/my/bookings/${pb2.code}/pay`, { method: 'POST' })).data;
ok(pb2Order.amount === (halfDay.price - 2999) * 100, 'difference charged in full (no advance on plan bookings)');
await cust3('/api/payments/verify', { method: 'POST', body: { order_id: pb2Order.order_id, payment_id: 'pay_demo_p2', signature: 'demo' } });
const pb3 = (await planBook({ date: ist(7), start_time: '11:00' })).data.booking;
ok(pb3?.status === 'confirmed', 'third plan shoot booked');
let mySubs = (await cust3('/api/my/subscriptions')).data.subscriptions;
ok(mySubs[0]?.used === 3 && mySubs[0].left === 0, 'plan shows 3 used, 0 left', JSON.stringify(mySubs[0] && { u: mySubs[0].used, l: mySubs[0].left }));
const pb4 = await planBook({ date: ist(8), start_time: '11:00' });
ok(pb4.status === 400 && /no shoots left/.test(pb4.data.error), 'fourth shoot refused when the plan is used up');
const pbc = (await cust3(`/api/my/bookings/${pb1.code}/cancel`, { method: 'POST', body: { reason: 'moved' } })).data.booking;
ok(pbc?.status === 'cancelled' && pbc.refund_due === 0, 'plan shoot cancelled (nothing paid, nothing to refund)');
mySubs = (await cust3('/api/my/subscriptions')).data.subscriptions;
ok(mySubs[0]?.left === 1, 'cancelling 48h+ ahead returns the shoot to the plan', mySubs[0]?.left);
const sub2 = (await cust3('/api/my/subscriptions', { method: 'POST', body: { plan_id: pro.id } })).data.subscription;
const sub2Order = (await cust3(`/api/my/subscriptions/${sub2.code}/pay`, { method: 'POST' })).data;
const sub2Paid = (await cust3('/api/payments/verify', { method: 'POST', body: { order_id: sub2Order.order_id, payment_id: 'pay_demo_p3', signature: 'demo' } })).data.subscription;
ok(sub2Paid?.state === 'upcoming' && sub2Paid.starts_on === ist(30) && sub2Paid.ends_on === ist(59), 'renewal bought early starts the day after the current plan ends', JSON.stringify(sub2Paid && { s: sub2Paid.state, a: sub2Paid.starts_on }));
const pq40 = (await cust3('/api/quote', { method: 'POST', body: { package_id: pkg.id, use_plan: true, date: ist(40) } })).data;
ok(pq40.plan?.code === sub2.code && pq40.total === 0, 'shoot in the next month uses the renewed plan');

const aSubs = (await admin('/api/admin/subscriptions')).data;
ok(aSubs.subscriptions?.filter((x) => x.customer_phone === '9876500003').length === 2, 'admin sees the customer’s plans');
const aDetail = (await admin(`/api/admin/subscriptions/${sub1.code}`)).data.subscription;
ok(aDetail?.bookings?.length === 3 && aDetail.payments?.length === 1, 'admin plan detail lists its shoots and payment');
ok((await admin(`/api/admin/bookings/${pb1.code}`)).data.booking?.plan?.code === sub1.code, 'admin booking shows the plan it used');
const offPlan = (await admin('/api/admin/subscriptions', { method: 'POST', body: { phone: '9876500004', name: 'Offline Gym', plan_id: max.id, method: 'UPI', ref: 'UTR123' } })).data.subscription;
ok(offPlan?.state === 'active' && offPlan.left === 12 && offPlan.paid === 15000, 'admin records an offline-paid Max plan');
const cancelled = (await admin(`/api/admin/subscriptions/${offPlan.code}/cancel`, { method: 'POST', body: { refund_amount: 5000, reason: 'Changed mind' } })).data.subscription;
ok(cancelled?.status === 'cancelled' && cancelled.paid === 10000 && cancelled.payments[0].refund_amount === 5000, 'admin cancels a plan with a partial refund');
const aPays = (await admin('/api/admin/payments')).data.payments;
ok(aPays.some((p) => p.code === sub1.code && p.kind === 'plan' && p.contact_phone === '9876500003'), 'plan payments appear in admin payments');
ok(String((await admin('/api/admin/export/subscriptions.csv')).data).includes(sub1.code), 'plans CSV export');
ok((await cust('/api/admin/subscriptions')).status === 401, 'customers cannot open admin plans');
ok((await admin('/api/admin/overview')).data.kpi?.plans_active >= 1, 'overview counts active plans');

section('CSV and admin');
await anon('/api/leads', { method: 'POST', body: { kind: 'contact', name: '=HYPERLINK("http://evil")', phone: '9876577777' } });
const leadsCsv = String((await admin('/api/admin/export/leads.csv')).data);
ok(leadsCsv.includes(`"'=HYPERLINK(""http://evil"")"`), 'CSV export neutralises formulas');
const meIp = await admin('/api/admin/me');
ok(meIp.data.client_ip === '10.0.0.14', 'admin/me reports the client IP seen through the proxy', meIp.data.client_ip);
const cancelUnpaid = await admin(`/api/admin/bookings/${bare.data.booking?.code}/cancel`, { method: 'POST', body: { refund_amount: 500 } });
ok(cancelUnpaid.data.booking?.refund_status === null, 'admin cancel of an unpaid booking flags no refund');
const forged = await anon('/api/admin/overview');
ok(forged.status === 401, 'no admin access without cookie');
const sec = home.headers;
ok(sec.get('content-security-policy')?.includes('checkout.razorpay.com') && sec.get('x-frame-options') === 'DENY' && sec.get('x-content-type-options') === 'nosniff',
  'security headers present (CSP allows Razorpay, X-Frame-Options, nosniff)');

console.log(`\n${pass} passed, ${failN} failed`);
if (fails.length) console.log('Failed:\n - ' + fails.join('\n - '));
