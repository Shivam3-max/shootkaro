import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useConfig, useMe, useApi, api, inr, I, EvIcon, fmtDate, fmtTime, endTime, fmtDT, istToday, addDays, payBooking, useToast, waLink, telLink, safeUrl, icsFor, STATUS_PILL } from '../lib.jsx';
import { MyPlanCard } from './Plans.jsx';
import { SiteShell, Footer, OtpLogin, Spinner, Empty, Sheet, Field, useDemoPay, useLogout, Logo } from '../ui.jsx';

export function Login() {
  const { me, setMe } = useMe();
  const nav = useNavigate();
  const [p] = useSearchParams();
  useEffect(() => { if (me) nav(p.get('next') || '/my', { replace: true }); }, [me]);
  return (
    <SiteShell>
      <div className="wrap" style={{ maxWidth: 440, padding: '48px 20px' }}>
        <h1 style={{ fontSize: 32, fontWeight: 800 }}>Log in</h1>
        <p className="muted" style={{ margin: '6px 0 24px' }}>See your bookings, start code and download your files.</p>
        <div className="card pad"><OtpLogin onDone={(r) => setMe(r.customer)} /></div>
        <p className="small muted mt center">Are you a creator partner? <Link className="link" to="/partner">Partner login</Link></p>
      </div>
    </SiteShell>
  );
}

function NeedLogin({ children }) {
  const { me } = useMe();
  const nav = useNavigate();
  useEffect(() => { if (me === null) nav('/login?next=' + encodeURIComponent(location.pathname), { replace: true }); }, [me]);
  if (!me) return <SiteShell><Spinner /></SiteShell>;
  return children;
}

export function MyBookings() {
  return <NeedLogin><MyBookingsInner /></NeedLogin>;
}
function MyBookingsInner() {
  const { me } = useMe();
  const { data, loading } = useApi('/my/bookings');
  const { data: subData } = useApi('/my/subscriptions');
  const logout = useLogout('customer');
  const today = istToday();
  const list = data?.bookings || [];
  const upcoming = list.filter((b) => b.date >= today && !['cancelled', 'delivered', 'completed'].includes(b.status));
  const past = list.filter((b) => !upcoming.includes(b));
  return (
    <SiteShell>
      <div className="wrap narrow" style={{ padding: '28px 20px 40px' }}>
        <div className="row between">
          <div><h1 style={{ fontSize: 30, fontWeight: 800 }}>My bookings</h1><p className="muted small">+91 {me.phone}{me.name ? ` · ${me.name}` : ''}</p></div>
          <button className="btn ghost sm" onClick={logout}><I.LogOut size={16} /> Log out</button>
        </div>
        {subData?.subscriptions?.length > 0 && <div className="mt"><MyPlanCard subs={subData.subscriptions} /></div>}
        {loading ? <Spinner /> : !list.length ? (
          <div className="card mt-l"><Empty icon={I.Camera} title="No bookings yet"><Link to="/book" className="btn accent mt">Book your first shoot</Link></Empty></div>
        ) : (
          <>
            {upcoming.length > 0 && <h3 className="mt-l" style={{ fontSize: 18, marginBottom: 12 }}>Upcoming</h3>}
            <div className="col">{upcoming.map((b) => <BookingRow key={b.code} b={b} />)}</div>
            {past.length > 0 && <h3 className="mt-l" style={{ fontSize: 18, marginBottom: 12 }}>Past & delivered</h3>}
            <div className="col">{past.map((b) => <BookingRow key={b.code} b={b} />)}</div>
            <Link to="/book" className="btn accent block mt-l">Book another shoot</Link>
          </>
        )}
      </div>
      <Footer />
    </SiteShell>
  );
}
const BookingRow = ({ b }) => (
  <Link to={`/my/${b.code}`} className="bk">
    <span className="ic"><EvIcon name={b.event?.icon} /></span>
    <div className="grow">
      <b>{b.event?.name}</b>
      <div className="small muted">{fmtDate(b.date, { weekday: true })} · {fmtTime(b.start_time)} · {b.package?.name}</div>
    </div>
    <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
      {STATUS_PILL(b.status, b.status_label)}
      {b.balance > 0 && b.status !== 'cancelled' && <span className="tiny" style={{ color: 'var(--red)', fontWeight: 600 }}>{inr(b.balance)} due</span>}
    </div>
  </Link>
);

const TRACK = [
  ['confirmed', 'Booked & paid', ['confirmed', 'assigned']],
  ['scheduled', 'Creator assigned', ['scheduled']],
  ['en_route', 'Creator on the way', ['en_route']],
  ['shooting', 'Shoot in progress', ['shooting']],
  ['editing', 'Editing your content', ['editing', 'revision']],
  ['delivered', 'Delivered', ['delivered', 'completed']],
];
const ORDER = ['pending_payment', 'confirmed', 'assigned', 'scheduled', 'en_route', 'shooting', 'editing', 'revision', 'delivered', 'completed'];

export function BookingView() {
  return <NeedLogin><BookingViewInner /></NeedLogin>;
}
function BookingViewInner() {
  const { code } = useParams();
  const [sp] = useSearchParams();
  const { settings: s } = useConfig();
  const toast = useToast();
  const { data, loading, error, setData, reload } = useApi(`/my/bookings/${code}`);
  const [askDemo, demoEl] = useDemoPay();
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState(false);
  const b = data?.booking;
  useEffect(() => {
    if (!b || !['scheduled', 'en_route', 'shooting', 'editing', 'revision'].includes(b.status)) return;
    const t = setInterval(reload, 30000); return () => clearInterval(t);
  }, [b?.status]);

  if (loading && !b) return <SiteShell><Spinner /></SiteShell>;
  if (error) return <SiteShell><div className="wrap narrow"><Empty title="Booking not found"><Link className="link" to="/my">Back to my bookings</Link></Empty></div></SiteShell>;

  const upd = (booking) => setData({ booking });
  const act = async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); if (r?.booking) upd(r.booking); if (okMsg) toast(okMsg); setSheet(null); }
    catch (x) { if (x.message !== 'Payment cancelled') toast(x.message, true); }
    finally { setBusy(false); }
  };
  const pay = () => act(async () => ({ booking: await payBooking(b.code, { onDemo: askDemo }) }), 'Payment received — thank you!');
  const idx = ORDER.indexOf(b.status);
  const wa = s.whatsapp;

  return (
    <SiteShell>
      <div className="wrap narrow" style={{ padding: '20px 20px 40px' }}>
        <Link to="/my" className="btn ghost sm no-print" style={{ marginLeft: -10 }}><I.ArrowLeft size={18} /> My bookings</Link>
        {sp.get('new') && b.status !== 'pending_payment' && (
          <div className="card pad mt" style={{ background: 'var(--green-soft)', borderColor: 'transparent' }}>
            <div className="row"><I.PartyPopper size={26} color="var(--green)" /><div><b style={{ fontSize: 18 }}>You’re booked!</b>
              <div className="small muted">We’ll assign your creator and share their details here. Save this page — your start code appears before the shoot.</div></div></div>
          </div>
        )}
        <div className="row between mt" style={{ alignItems: 'flex-start' }}>
          <div>
            <div className="small muted">Booking {b.code}</div>
            <h1 style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}>{b.event?.name}</h1>
            <div className="muted">{fmtDate(b.date, { weekday: true, year: true })} · {fmtTime(b.start_time)} – {endTime(b.start_time, b.total_hours)}</div>
          </div>
          {STATUS_PILL(b.status, b.status_label)}
        </div>

        {/* Primary action card */}
        <div className="stack mt">
          {b.status === 'pending_payment' && (
            <div className="card pad">
              <b>Payment pending</b>
              <p className="small muted" style={{ margin: '4px 0 12px' }}>Complete payment to confirm this slot.</p>
              <button className="btn accent block lg" onClick={pay} disabled={busy}>Pay {inr(b.payment_mode === 'advance' ? Math.min(s.advance_amount, b.total) : b.total)}</button>
            </div>
          )}
          {b.start_otp && (
            <div className="card pad center" style={{ borderColor: 'var(--accent)' }}>
              <div className="small bold muted">YOUR START CODE</div>
              <div className="code-box">{b.start_otp}</div>
              <p className="small muted">Share this with your creator only when they arrive. The shoot starts after they enter it.</p>
            </div>
          )}
          {b.shooter && (
            <div className="card pad">
              <div className="row">
                <div className="ic" style={{ width: 48, height: 48, borderRadius: 14, background: 'var(--ink)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{b.shooter.name?.[0]}</div>
                <div className="grow"><b>{b.shooter.name}</b><div className="small muted">Your creator{b.shooter.ratings ? ` · ★ ${b.shooter.rating} (${b.shooter.ratings})` : ''}</div></div>
                {['scheduled', 'en_route', 'shooting'].includes(b.status) && <>
                  <a className="btn light icon sm" href={telLink(b.shooter.phone)} aria-label="Call"><I.Phone size={17} /></a>
                  <a className="btn light icon sm" href={waLink(b.shooter.phone, `Hi ${b.shooter.name}, this is about the ${b.event?.name} shoot (${b.code}).`)} target="_blank" rel="noreferrer" aria-label="WhatsApp"><I.MessageCircle size={17} /></a>
                </>}
              </div>
            </div>
          )}
          {['editing', 'revision'].includes(b.status) && b.due_at && (
            <div className="card pad">
              <div className="row"><I.Clapperboard size={22} /><div><b>{b.status === 'revision' ? 'Working on your changes' : 'Your edits are in progress'}</b>
                <div className="small muted">Expected by {fmtDT(b.due_at)}</div></div></div>
            </div>
          )}
          {b.balance_due_now && (
            <div className="card pad" style={{ borderColor: '#f3c9c6' }}>
              <div className="row between"><div><b>Shoot done — balance due {inr(b.balance)}</b><div className="small muted">{b.extra_hours ? `Includes ${b.extra_hours} extra hour(s). ` : ''}Pay now so your edited files unlock the moment they’re ready.</div></div>
                <button className="btn accent" onClick={pay} disabled={busy}>Pay {inr(b.balance)}</button></div>
            </div>
          )}
          {b.balance > 0 && !b.balance_due_now && ['confirmed', 'assigned', 'scheduled', 'en_route', 'shooting'].includes(b.status) && (
            <div className="card pad">
              <div className="row"><I.Wallet size={22} /><div><b>{inr(b.balance)} due after the shoot</b>
                <div className="small muted">You’ve paid {inr(b.paid)} to confirm. We’ll ask for the rest once your creator ends the shoot.</div></div></div>
            </div>
          )}
          {['delivered', 'revision', 'completed'].includes(b.status) && (
            <div className="card pad">
              <b style={{ fontSize: 17 }}>Your files</b>
              {b.deliverables_locked ? <p className="small muted mt">Pay the balance above to unlock your download links.</p> : (
                <div className="col mt">
                  {b.deliverables.map((d, i) => (
                    <a key={i} href={safeUrl(d.url)} target="_blank" rel="noreferrer" className="bk"><span className="ic"><I.Download size={20} /></span>
                      <div className="grow"><b>{d.label}</b><div className="tiny muted">{new URL(d.url).hostname}</div></div><I.ExternalLink size={16} /></a>
                  ))}
                  <p className="tiny muted">Download soon — links may expire after 30 days.</p>
                </div>
              )}
              <div className="row wrapx mt">
                {b.status === 'delivered' && b.revisions < s.free_revisions && <button className="btn light sm" onClick={() => setSheet('revision')}><I.RefreshCw size={15} /> Request a change</button>}
                {!b.review && <button className="btn sm" onClick={() => setSheet('review')}><I.Star size={15} /> Rate your shoot</button>}
                {b.review && <span className="pill green">You rated {b.review.rating}★ — thank you!</span>}
              </div>
            </div>
          )}
          {b.status === 'cancelled' && (
            <div className="card pad"><b>Cancelled</b><p className="small muted">{b.cancel_reason}{b.refund_due ? ` · Refund ${inr(b.refund_due)} ${b.refund_status === 'refunded' ? 'processed' : 'will be processed in 5–7 working days'}` : ''}</p></div>
          )}

          {/* Tracker */}
          {b.status !== 'cancelled' && b.status !== 'pending_payment' && (
            <div className="card pad">
              <div className="tracker">
                {TRACK.map(([k, label, keys]) => {
                  const kIdx = ORDER.indexOf(k);
                  const isNow = keys.includes(b.status);
                  const done = (!isNow && idx > kIdx) || (k === 'confirmed' && isNow);
                  const ev = b.events.filter((e) => e.type === 'status' || e.type === 'payment' || e.type === 'delivered').find((e) => e.text.toLowerCase().includes(label.split(' ')[0].toLowerCase()));
                  return (
                    <div key={k} className={'tstep' + (done || (isNow && k === 'delivered') ? ' done' : isNow ? ' now' : '')}>
                      <span className="dot">{done || (isNow && k === 'delivered') ? <I.Check size={14} strokeWidth={3} /> : isNow ? <span className="rec" /> : null}</span>
                      <div><b style={{ color: done || isNow ? 'var(--ink)' : 'var(--faint)' }}>{label}</b>{ev && (done || isNow) ? <div className="tiny muted">{fmtDT(ev.at)}</div> : null}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Details */}
          <div className="card pad">
            <div className="row between"><b style={{ fontSize: 17 }}>Details</b>
              {['pending_payment', 'confirmed', 'assigned', 'scheduled'].includes(b.status) && <button className="btn ghost xs" onClick={() => setSheet('brief')}><I.Pencil size={14} /> Edit brief</button>}</div>
            <dl className="kv mt">
              <dt>Package</dt><dd>{b.package?.name} · {b.total_hours} hrs</dd>
              {b.addons?.length > 0 && <><dt>Add-ons</dt><dd>{b.addons.map((a) => (a.qty > 1 ? `${a.name} × ${a.qty}` : a.name)).join(', ')}</dd></>}
              <dt>Venue</dt><dd>{b.address}{b.area ? `, ${b.area}` : ''}, {b.city?.name} {b.pincode}{b.map_link && <> · <a className="link" href={safeUrl(b.map_link)} target="_blank" rel="noreferrer">Map</a></>}</dd>
              <dt>Contact</dt><dd>{b.contact_name} · {b.contact_phone}</dd>
              {b.style && <><dt>Style</dt><dd>{b.style}</dd></>}
              {b.music && <><dt>Music</dt><dd>{b.music}</dd></>}
              {b.must_capture && <><dt>Must capture</dt><dd>{b.must_capture}</dd></>}
              {b.reference_link && <><dt>Reference</dt><dd><a className="link" href={safeUrl(b.reference_link)} target="_blank" rel="noreferrer">Open link</a></dd></>}
              {b.notes && <><dt>Notes</dt><dd>{b.notes}</dd></>}
              <dt>Deliverables</dt><dd>{b.package?.deliverables?.join(' · ')}</dd>
            </dl>
          </div>

          {/* Payment */}
          <div className="card pad">
            <b style={{ fontSize: 17 }}>Payment</b>
            <div className="lines mt">
              <div className="row"><span className="muted">Booking amount</span><span>{inr(b.subtotal)}</span></div>
              {b.discount > 0 && <div className="row" style={{ color: 'var(--green)' }}><span>Discount {b.coupon_code}</span><span>−{inr(b.discount)}</span></div>}
              {b.credit > 0 && <div className="row" style={{ color: 'var(--green)' }}><span>{b.plan?.name} plan shoot</span><span>−{inr(b.credit)}</span></div>}
              {b.extra_amount > 0 && <div className="row"><span className="muted">Extra time ({b.extra_hours} hr)</span><span>{inr(b.extra_amount)}</span></div>}
              <div className="row"><span className="muted">Paid</span><span>{inr(b.paid)}</span></div>
              <div className="row"><b>Balance</b><b>{inr(b.balance)}</b></div>
            </div>
            {b.payments.length > 0 && <div className="tiny muted mt">{b.payments.map((p) => `${inr(p.amount)} ${p.kind} · ${p.method || ''} · ${fmtDT(p.paid_at)}${p.refund_amount ? ` · refunded ${inr(p.refund_amount)}` : ''}`).join('\n')}</div>}
          </div>

          <div className="row wrapx no-print">
            {b.status !== 'cancelled' && <button className="btn light sm" onClick={() => icsFor(b, s.brand_name)}><I.CalendarPlus size={15} /> Add to calendar</button>}
            {b.paid > 0 && <Link className="btn light sm" to={`/my/${b.code}/invoice`}><I.FileText size={15} /> Invoice</Link>}
            {['confirmed', 'assigned', 'scheduled'].includes(b.status) && !b.rescheduled && <button className="btn light sm" onClick={() => setSheet('reschedule')}><I.CalendarClock size={15} /> Reschedule</button>}
            {['pending_payment', 'confirmed', 'assigned', 'scheduled'].includes(b.status) && <button className="btn danger sm" onClick={() => setSheet('cancel')}>Cancel booking</button>}
            {wa && <a className="btn ghost sm" href={waLink(wa, `Hi, I need help with booking ${b.code}.`)} target="_blank" rel="noreferrer"><I.MessageCircle size={15} /> Help</a>}
          </div>
        </div>
      </div>

      <ReviewSheet open={sheet === 'review'} onClose={() => setSheet(null)} busy={busy} onSubmit={(body) => act(() => api(`/my/bookings/${b.code}/review`, { method: 'POST', body }), 'Thanks for rating!')} />
      <RevisionSheet open={sheet === 'revision'} onClose={() => setSheet(null)} busy={busy} onSubmit={(note) => act(() => api(`/my/bookings/${b.code}/revision`, { method: 'POST', body: { note } }), 'Revision requested')} />
      <BriefSheet open={sheet === 'brief'} b={b} onClose={() => setSheet(null)} busy={busy} onSubmit={(body) => act(() => api(`/my/bookings/${b.code}`, { method: 'PATCH', body }), 'Brief updated')} />
      <RescheduleSheet open={sheet === 'reschedule'} b={b} onClose={() => setSheet(null)} busy={busy} onSubmit={(body) => act(() => api(`/my/bookings/${b.code}/reschedule`, { method: 'POST', body }), 'Rescheduled')} />
      <Sheet open={sheet === 'cancel'} onClose={() => setSheet(null)} title="Cancel this booking?">
        {b.refund_preview ? <p className="muted">Refund as per policy: <b style={{ color: 'var(--ink)' }}>{inr(b.refund_preview.amount)}</b> ({b.refund_preview.pct}% of {inr(b.paid)} paid). Refunds reach your account in 5–7 working days.</p>
          : <p className="muted">This unpaid booking will be cancelled and the slot released.</p>}
        <div className="row mt"><button className="btn light grow" onClick={() => setSheet(null)}>Keep booking</button>
          <button className="btn grow" style={{ background: 'var(--red)' }} disabled={busy} onClick={() => act(() => api(`/my/bookings/${b.code}/cancel`, { method: 'POST', body: {} }), 'Booking cancelled')}>Yes, cancel</button></div>
      </Sheet>
      {demoEl}
    </SiteShell>
  );
}

function ReviewSheet({ open, onClose, onSubmit, busy }) {
  const [rating, setRating] = useState(5); const [text, setText] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="How was your shoot?">
      <div className="row center" style={{ justifyContent: 'center', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => setRating(n)} aria-label={`${n} stars`}><I.Star size={36} fill={n <= rating ? 'var(--accent)' : 'none'} color={n <= rating ? 'var(--accent)' : 'var(--line-2)'} /></button>)}
      </div>
      <textarea className="textarea mt" placeholder="What did you love? Anything we can do better?" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn block lg mt" disabled={busy} onClick={() => onSubmit({ rating, text })}>Submit rating</button>
    </Sheet>
  );
}
function RevisionSheet({ open, onClose, onSubmit, busy }) {
  const [note, setNote] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Request a change">
      <p className="small muted">Tell us exactly what to change — music, cuts, colour, photo picks. Your free revision is delivered within 12 working hours.</p>
      <textarea className="textarea mt" rows={5} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Use a softer song in reel 1 and add the cake-cutting clip" />
      <button className="btn block lg mt" disabled={busy || note.trim().length < 5} onClick={() => onSubmit(note)}>Send request</button>
    </Sheet>
  );
}
function BriefSheet({ open, b, onClose, onSubmit, busy }) {
  const [f, setF] = useState({});
  useEffect(() => { if (open) setF({ must_capture: b.must_capture || '', notes: b.notes || '', style: b.style || '', music: b.music || '', reference_link: b.reference_link || '', map_link: b.map_link || '', guests: b.guests || '' }); }, [open]);
  const s = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Sheet open={open} onClose={onClose} title="Edit shoot brief">
      <div className="col" style={{ gap: 12 }}>
        <Field label="Must-capture moments"><textarea className="textarea" {...s('must_capture')} /></Field>
        <div className="grid2"><Field label="Style"><input className="input" {...s('style')} /></Field><Field label="Music"><input className="input" {...s('music')} /></Field></div>
        <Field label="Reference link"><input className="input" {...s('reference_link')} /></Field>
        <Field label="Google Maps link"><input className="input" {...s('map_link')} /></Field>
        <Field label="Notes"><textarea className="textarea" {...s('notes')} /></Field>
        <button className="btn block lg" disabled={busy} onClick={() => onSubmit(f)}>Save</button>
      </div>
    </Sheet>
  );
}
function RescheduleSheet({ open, b, onClose, onSubmit, busy }) {
  const { settings: s } = useConfig();
  const [date, setDate] = useState(b.date); const [time, setTime] = useState('');
  const { data } = useApi(open ? `/slots?city_id=${b.city?.id}&date=${date}&hours=${b.hours}` : null, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Reschedule (one time, free)">
      <Field label="New date"><input type="date" className="input" min={istToday()} max={addDays(istToday(), s.booking_window_days)} value={date} onChange={(e) => { setDate(e.target.value); setTime(''); }} /></Field>
      <div className="slots mt">
        {(data?.slots || []).map((x) => <button key={x.time} className={'slot' + (time === x.time ? ' on' : '')} disabled={!x.available} onClick={() => setTime(x.time)}>{fmtTime(x.time)}</button>)}
      </div>
      {data && !data.open && <div className="note mt">{data.reason}</div>}
      <button className="btn block lg mt" disabled={busy || !time} onClick={() => onSubmit({ date, start_time: time })}>Confirm new time</button>
    </Sheet>
  );
}

export function Invoice() {
  return <NeedLogin><InvoiceInner /></NeedLogin>;
}
function InvoiceInner() {
  const { code } = useParams();
  const { settings: s } = useConfig();
  const { data } = useApi(`/my/bookings/${code}`);
  const b = data?.booking;
  if (!b) return <Spinner />;
  return (
    <div className="wrap narrow" style={{ padding: 30, background: '#fff', minHeight: '100vh' }}>
      <div className="row between no-print" style={{ marginBottom: 20 }}>
        <Link to={`/my/${code}`} className="btn ghost sm"><I.ArrowLeft size={16} /> Back</Link>
        <button className="btn sm" onClick={() => window.print()}><I.Printer size={16} /> Print / Save PDF</button>
      </div>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div><Logo />
          <p className="small muted" style={{ marginTop: 8 }}>{s.legal_name}<br />{s.business_address}{s.gstin && <><br />GSTIN: {s.gstin}</>}<br />{s.support_email} {s.support_phone}</p></div>
        <div style={{ textAlign: 'right' }}><h2 style={{ fontSize: 26 }}>{s.gstin ? 'Tax invoice' : 'Receipt'}</h2><p className="small muted">No. {b.code}<br />Date {fmtDate(b.payments[0]?.paid_at || b.created_at, { year: true })}</p></div>
      </div>
      <hr className="sep" />
      <p className="small"><b>Billed to</b><br />{b.contact_name}<br />{b.contact_phone}{b.contact_email ? ` · ${b.contact_email}` : ''}</p>
      <table className="tbl mt" style={{ border: '1px solid var(--line)' }}>
        <thead><tr><th>Description</th><th className="num">Amount</th></tr></thead>
        <tbody>
          <tr><td>{b.event?.name} — {b.package?.name} ({b.hours} hrs incl. add-ons)<br /><span className="tiny muted">Photo/video coverage on {fmtDate(b.date, { year: true })}, editing & delivery. SAC 998383.</span></td><td className="num">{inr(b.package ? b.subtotal - (b.addons || []).reduce((a, x) => a + x.price * x.qty, 0) : b.subtotal)}</td></tr>
          {(b.addons || []).map((a) => <tr key={a.code}><td>{a.name}{a.qty > 1 ? ` × ${a.qty}` : ''}</td><td className="num">{inr(a.price * a.qty)}</td></tr>)}
          {b.extra_amount > 0 && <tr><td>Extra time on site ({b.extra_hours} hr)</td><td className="num">{inr(b.extra_amount)}</td></tr>}
          {b.discount > 0 && <tr><td>Discount ({b.coupon_code})</td><td className="num">−{inr(b.discount)}</td></tr>}
          {b.credit > 0 && <tr><td>Covered by {b.plan?.name} monthly plan ({b.plan?.code})</td><td className="num">−{inr(b.credit)}</td></tr>}
          <tr><td><b>Total (inclusive of applicable taxes)</b></td><td className="num"><b>{inr(b.total + b.extra_amount)}</b></td></tr>
          <tr><td>Paid</td><td className="num">{inr(b.paid)}</td></tr>
          <tr><td>Balance</td><td className="num">{inr(b.balance)}</td></tr>
        </tbody>
      </table>
      <p className="tiny muted mt">This is a computer-generated document.</p>
    </div>
  );
}
