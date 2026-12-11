import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi, api, inr, I, EvIcon, fmtDate, fmtTime, fmtDT, useToast, waLink, telLink, safeUrl, useConfig, STATUS_PILL } from '../lib.jsx';
import { Spinner, Empty, Sheet, Field } from '../ui.jsx';
import { BookingTable } from './Bookings.jsx';

// ---------------------------------------------------------------- overview
export function Overview({ data }) {
  const nav = useNavigate();
  if (!data) return <Spinner />;
  const k = data.kpi;
  const max = Math.max(1, ...data.revenue.map((r) => r.v));
  const K = ({ label, value, to, alert }) => {
    const inner = <><span>{label}</span><b>{value}</b></>;
    return to ? <Link to={to} className={'kpi' + (alert ? ' alert' : '')}>{inner}</Link> : <div className={'kpi' + (alert ? ' alert' : '')}>{inner}</div>;
  };
  return (
    <>
      <div className="main-head"><h1>Overview</h1><span className="muted small">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</span></div>
      <div className="kpis">
        <K label="Shoots today" value={k.shoots_today} to="/admin/calendar" />
        <K label="Upcoming confirmed" value={k.upcoming} to="/admin/bookings?status=active" />
        <K label="Needs a partner" value={k.unassigned} to="/admin/bookings?status=unassigned" alert={k.unassigned > 0} />
        <K label="In editing" value={k.in_edit} to="/admin/bookings?status=editing" />
        <K label="Delivery overdue" value={k.overdue} to="/admin/bookings?status=overdue" alert={k.overdue > 0} />
        <K label="Raw files missing" value={k.raw_missing} to="/admin/bookings?status=editing" alert={k.raw_missing > 0} />
        <K label="Revenue this month" value={inr(k.revenue_month)} to="/admin/payments" />
        <K label="Balance to collect" value={inr(k.balance_due)} />
        <K label="Partner payouts due" value={inr(k.payouts_due)} to="/admin/payouts" />
        <K label="Refunds pending" value={k.refunds_pending} to="/admin/bookings?status=refunds" alert={k.refunds_pending > 0} />
        <K label="Partner applications" value={k.applications} to="/admin/partners" alert={k.applications > 0} />
        <K label="Active monthly plans" value={k.plans_active} to="/admin/plans" />
        <K label="Unpaid carts (7d)" value={k.abandoned} to="/admin/bookings?view=abandoned" />
        <K label="Active partners" value={k.partners} to="/admin/partners" />
        <K label="Avg rating" value={k.rating?.n ? `★ ${k.rating.a} (${k.rating.n})` : '—'} to="/admin/reviews" />
      </div>
      <div className="two mt-l">
        <div className="stack">
          <div>
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Needs attention</h3>
            {data.attention.length ? <BookingTable compact rows={data.attention} onOpen={(b) => nav(`/admin/bookings/${b.code}`)} /> : <div className="card"><Empty icon={I.CircleCheck} title="All clear" /></div>}
          </div>
          <div>
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Today’s shoots</h3>
            {data.today.length ? <BookingTable compact rows={data.today} onOpen={(b) => nav(`/admin/bookings/${b.code}`)} /> : <div className="card"><Empty icon={I.Camera} title="No shoots today" /></div>}
          </div>
        </div>
        <div className="stack">
          <div className="card pad">
            <div className="row between"><b>Revenue · last 30 days</b><span className="small muted">{inr(data.revenue.reduce((a, r) => a + r.v, 0))}</span></div>
            <div className="bars-chart mt">{data.revenue.map((r) => <i key={r.d} style={{ height: `${(r.v / max) * 100}%` }} title={`${fmtDate(r.d)}: ${inr(r.v)}`} />)}</div>
            <div className="row between tiny muted" style={{ marginTop: 6 }}><span>{fmtDate(data.revenue[0].d)}</span><span>Today</span></div>
          </div>
          <div className="card pad">
            <b>Top events</b>
            {!data.by_event.length ? <p className="small muted mt">No bookings yet.</p> : (
              <div className="col mt" style={{ gap: 8 }}>{data.by_event.map((e) => <div key={e.name} className="row between small"><span>{e.name}</span><b>{e.n}</b></div>)}</div>
            )}
          </div>
          <div className="card pad"><b>Lifetime revenue</b><div style={{ fontFamily: 'var(--display)', fontSize: 30, fontWeight: 800 }}>{inr(k.revenue_total)}</div></div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- partners
export function Partners() {
  const { data, loading } = useApi('/admin/shooters');
  const [tab, setTab] = useState('pending');
  const nav = useNavigate();
  if (loading && !data) return <Spinner />;
  const rows = (data?.shooters || []).filter((s) => tab === 'all' || s.status === tab);
  const count = (st) => (data?.shooters || []).filter((s) => s.status === st).length;
  return (
    <>
      <div className="main-head"><h1>Creator partners</h1><Link to="/join" target="_blank" className="btn light sm"><I.ExternalLink size={15} /> Application form</Link></div>
      <div className="filters"><div className="seg">
        {[['pending', 'Applications'], ['approved', 'Active'], ['suspended', 'Paused'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k !== 'all' ? ` (${count(k)})` : ''}</button>)}
      </div></div>
      {!rows.length ? <div className="card"><Empty icon={I.Camera} title="No partners here" /></div> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Partner</th><th>City</th><th>Skills</th><th>Gear</th><th className="num">Jobs</th><th className="num">Rating</th><th>Status</th></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id} className="click" onClick={() => nav(`/admin/partners/${s.id}`)}>
              <td><b>{s.name}</b><div className="tiny muted">{s.phone} · applied {fmtDate(s.created_at)}</div></td>
              <td className="small">{s.city}<div className="tiny muted">{(s.areas || []).slice(0, 3).join(', ')}</div></td>
              <td className="small">{(s.skills || []).slice(0, 3).join(', ')}</td>
              <td className="small">{s.gear?.camera || '—'}<div className="tiny muted">{s.experience}</div></td>
              <td className="num">{s.jobs}</td><td className="num">{s.ratings ? `★ ${s.rating}` : '—'}</td>
              <td><span className={'pill ' + ({ approved: 'green', pending: 'amber', rejected: 'red', suspended: '' }[s.status])}>{s.status}</span></td>
            </tr>))}</tbody>
        </table></div>
      )}
    </>
  );
}

export function PartnerDetail() {
  const { id } = useParams();
  const toast = useToast();
  const nav = useNavigate();
  const { cities, settings } = useConfig();
  const { data, loading, reload } = useApi(`/admin/shooters/${id}`);
  const [notes, setNotes] = useState(null);
  if (loading && !data) return <Spinner />;
  const s = data.shooter;
  const patch = async (body, msg) => { try { await api(`/admin/shooters/${id}`, { method: 'PATCH', body }); toast(msg || 'Saved'); reload(); } catch (x) { toast(x.message, true); } };
  return (
    <>
      <Link to="/admin/partners" className="btn ghost sm" style={{ marginLeft: -10 }}><I.ArrowLeft size={16} /> Partners</Link>
      <div className="main-head mt">
        <div><h1>{s.name}</h1><div className="muted small">+91 {s.phone}{s.email ? ` · ${s.email}` : ''} · {s.city} · applied {fmtDate(s.created_at, { year: true })}</div></div>
        <div className="row">
          <a className="btn light sm" href={telLink(s.phone)} aria-label="Call"><I.Phone size={15} /></a>
          <a className="btn light sm" aria-label="WhatsApp" href={waLink(s.phone, s.status === 'pending' ? `Hi ${s.name}, thanks for applying to ${settings.brand_name}! When can we do a quick 10-minute call?` : `Hi ${s.name}`)} target="_blank" rel="noreferrer"><I.MessageCircle size={15} /></a>
          {s.status !== 'approved' && <button className="btn green sm" onClick={() => patch({ status: 'approved' }, 'Approved — they can now log in and take jobs')}>Approve</button>}
          {s.status === 'pending' && <button className="btn danger sm" onClick={() => patch({ status: 'rejected' }, 'Rejected')}>Reject</button>}
          {s.status === 'approved' && <button className="btn danger sm" onClick={() => patch({ status: 'suspended' }, 'Paused')}>Pause</button>}
        </div>
      </div>
      <div className="two">
        <div className="stack">
          <div className="card pad">
            <dl className="kv">
              <dt>Status</dt><dd>{s.status}</dd>
              <dt>Skills</dt><dd>{(s.skills || []).join(', ') || '—'}</dd>
              <dt>Experience</dt><dd>{s.experience || '—'}</dd>
              <dt>Camera</dt><dd>{s.gear?.camera || '—'}</dd>
              <dt>Phone</dt><dd>{s.gear?.phone || '—'}</dd>
              <dt>Lenses</dt><dd>{s.gear?.lenses || '—'}</dd>
              <dt>Other gear</dt><dd>{(s.gear?.extras || []).join(', ') || '—'}</dd>
              <dt>Editing</dt><dd>{s.gear?.editing || '—'}</dd>
              <dt>Areas</dt><dd>{(s.areas || []).join(', ') || '—'}</dd>
              <dt>Languages</dt><dd>{(s.languages || []).join(', ')}</dd>
              <dt>Vehicle</dt><dd>{s.has_vehicle ? 'Yes' : 'No'}</dd>
              <dt>Portfolio</dt><dd>{(s.portfolio || []).map((p) => <a key={p} className="link" style={{ display: 'block' }} href={safeUrl(p)} target="_blank" rel="noreferrer">{p}</a>)}</dd>
              <dt>Bio</dt><dd>{s.bio || '—'}</dd>
              <dt>UPI</dt><dd>{s.upi || <span className="muted">not added</span>}</dd>
            </dl>
          </div>
          <div>
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Jobs</h3>
            {data.jobs.length ? <BookingTable compact rows={data.jobs} onOpen={(b) => nav(`/admin/bookings/${b.code}`)} /> : <div className="card"><Empty title="No jobs yet" /></div>}
          </div>
        </div>
        <div className="stack">
          <div className="card pad">
            <b>Internal notes</b>
            <textarea className="textarea mt" value={notes ?? s.admin_notes ?? ''} onChange={(e) => setNotes(e.target.value)} placeholder="Interview notes, ID verified (Y/N), reliability…" />
            <button className="btn sm mt" onClick={() => patch({ admin_notes: notes ?? s.admin_notes })}>Save notes</button>
          </div>
          <div className="card pad">
            <b>City</b>
            <select className="select mt" value={s.city_id} onChange={(e) => patch({ city_id: Number(e.target.value) })}>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>
          <div className="card pad"><b>Unavailable dates</b><p className="small muted mt">{data.blocks.length ? data.blocks.map((b) => fmtDate(b.date)).join(', ') : 'None marked'}</p></div>
          <div className="card pad"><b>Reviews</b>{data.reviews.length ? data.reviews.map((r) => <p key={r.id} className="small mt">{'★'.repeat(r.rating)} {r.text}</p>) : <p className="small muted mt">None yet</p>}</div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- customers, leads, reviews
export function Customers() {
  const { data, loading } = useApi('/admin/customers');
  const [q, setQ] = useState('');
  if (loading && !data) return <Spinner />;
  const rows = data.customers.filter((c) => !q || `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="main-head"><h1>Customers</h1><a className="btn light sm" href="/api/admin/export/customers.csv"><I.Download size={15} /> CSV</a></div>
      <div className="filters"><input className="input sm" style={{ maxWidth: 280 }} placeholder="Search name, phone, email" value={q} onChange={(e) => setQ(e.target.value)} /><span className="small muted">{rows.length} customers</span></div>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Customer</th><th>Joined</th><th className="num">Bookings</th><th className="num">Paid</th><th>Last shoot</th><th /></tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id}><td><b>{c.name || '—'}</b><div className="tiny muted">{c.phone}{c.email ? ` · ${c.email}` : ''}</div></td><td className="small">{fmtDate(c.created_at)}</td>
            <td className="num">{c.bookings}</td><td className="num">{inr(c.spent)}</td><td className="small">{c.last_date ? fmtDate(c.last_date) : '—'}</td>
            <td><a className="btn light xs" href={waLink(c.phone)} target="_blank" rel="noreferrer" aria-label="WhatsApp customer"><I.MessageCircle size={13} /></a> <Link className="btn ghost xs" to={`/admin/bookings?q=${c.phone}`}>Bookings</Link></td></tr>))}</tbody>
      </table></div>
    </>
  );
}

export function Leads() {
  const { data, loading, reload } = useApi('/admin/leads');
  const [tab, setTab] = useState('all');
  if (loading && !data) return <Spinner />;
  const rows = data.leads.filter((l) => tab === 'all' || l.kind === tab);
  const set = async (id, status) => { await api(`/admin/leads/${id}`, { method: 'PATCH', body: { status } }); reload(); };
  return (
    <>
      <div className="main-head"><h1>Leads & waitlist</h1><a className="btn light sm" href="/api/admin/export/leads.csv"><I.Download size={15} /> CSV</a></div>
      <div className="filters"><div className="seg">{[['all', 'All'], ['custom', 'Custom quotes'], ['contact', 'Contact'], ['waitlist', 'City waitlist']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div></div>
      {!rows.length ? <div className="card"><Empty icon={I.Inbox} title="No leads yet" /></div> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Lead</th><th>Type</th><th>City</th><th>Message</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((l) => (
            <tr key={l.id}><td><b>{l.name}</b><div className="tiny muted">{l.phone} · {fmtDT(l.created_at)}</div></td><td><span className="pill">{l.kind}</span></td><td className="small">{l.city}</td>
              <td className="small" style={{ maxWidth: 360 }}>{l.message}</td>
              <td><select className="select sm" value={l.status} onChange={(e) => set(l.id, e.target.value)}>{['new', 'contacted', 'quoted', 'won', 'lost'].map((x) => <option key={x}>{x}</option>)}</select></td>
              <td><a className="btn light xs" aria-label="WhatsApp lead" href={waLink(l.phone, `Hi ${l.name}, this is ${'the team'} following up on your enquiry.`)} target="_blank" rel="noreferrer"><I.MessageCircle size={13} /></a></td></tr>))}</tbody>
        </table></div>
      )}
    </>
  );
}

export function Reviews() {
  const { data, loading, reload } = useApi('/admin/reviews');
  if (loading && !data) return <Spinner />;
  return (
    <>
      <div className="main-head"><h1>Reviews</h1></div>
      <p className="small muted" style={{ marginTop: -10, marginBottom: 14 }}>Turn on “Show on website” for reviews you want on the homepage. Only real customer reviews appear there.</p>
      {!data.reviews.length ? <div className="card"><Empty icon={I.Star} title="No reviews yet" /></div> : (
        <div className="col">{data.reviews.map((r) => (
          <div key={r.id} className="card pad row" style={{ alignItems: 'flex-start' }}>
            <div className="grow"><div style={{ color: 'var(--accent)' }}>{'★'.repeat(r.rating)}<span style={{ color: 'var(--line-2)' }}>{'★'.repeat(5 - r.rating)}</span></div>
              <p>{r.text || <span className="muted">No comment</span>}</p><div className="tiny muted mt">{r.customer} · {r.code} · partner {r.shooter || '—'} · {fmtDate(r.created_at)}</div></div>
            <label className="check small"><input type="checkbox" checked={Boolean(r.featured)} onChange={async (e) => { await api(`/admin/reviews/${r.id}`, { method: 'PATCH', body: { featured: e.target.checked } }); reload(); }} />Show on website</label>
          </div>))}</div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- money
export function Payments() {
  const { data, loading } = useApi('/admin/payments');
  const nav = useNavigate();
  if (loading && !data) return <Spinner />;
  const paid = data.payments.filter((p) => p.status === 'paid' || p.status === 'refunded');
  const sum = paid.reduce((a, p) => a + p.amount, 0), ref = paid.reduce((a, p) => a + (p.refund_amount || 0), 0);
  return (
    <>
      <div className="main-head"><h1>Payments</h1><div className="row"><span className={'pill ' + (data.mode === 'live' ? 'green' : 'amber')}>Razorpay: {data.mode}</span><a className="btn light sm" href="/api/admin/export/payments.csv"><I.Download size={15} /> CSV</a></div></div>
      <div className="kpis"><div className="kpi"><span>Collected</span><b>{inr(sum)}</b></div><div className="kpi"><span>Refunded</span><b>{inr(ref)}</b></div><div className="kpi"><span>Net</span><b>{inr(sum - ref)}</b></div><div className="kpi"><span>Transactions</span><b>{paid.length}</b></div></div>
      <div className="tbl-wrap mt"><table className="tbl">
        <thead><tr><th>Date</th><th>Booking</th><th>Customer</th><th>Type</th><th>Method</th><th>Razorpay ID</th><th>Status</th><th className="num">Amount</th></tr></thead>
        <tbody>{data.payments.map((p) => (
          <tr key={p.id} className="click" onClick={() => nav(p.subscription_id ? `/admin/plans?code=${p.code}` : `/admin/bookings/${p.code}`)}>
            <td className="small">{fmtDT(p.paid_at || p.created_at)}</td><td className="mono small">{p.code}</td><td className="small">{p.contact_name}<div className="tiny muted">{p.contact_phone}</div></td>
            <td className="small">{p.kind}</td><td className="small">{p.method || '—'}{p.demo ? ' (demo)' : ''}</td><td className="mono tiny">{p.rzp_payment_id || p.rzp_order_id}</td>
            <td><span className={'pill ' + (p.status === 'paid' ? 'green' : p.status === 'refunded' ? 'red' : p.status === 'failed' ? 'red' : '')}>{p.status}</span></td>
            <td className="num"><b>{inr(p.amount)}</b>{p.refund_amount ? <div className="tiny" style={{ color: 'var(--red)' }}>−{inr(p.refund_amount)}</div> : null}</td></tr>))}</tbody>
      </table></div>
    </>
  );
}

export function Payouts() {
  const { data, loading, reload } = useApi('/admin/payouts');
  const toast = useToast();
  const [pay, setPay] = useState(null);
  const [ref, setRef] = useState('');
  if (loading && !data) return <Spinner />;
  return (
    <>
      <div className="main-head"><h1>Partner payouts</h1><a className="btn light sm" href="/api/admin/export/payouts.csv"><I.Download size={15} /> CSV</a></div>
      <h3 style={{ fontSize: 18, marginBottom: 10 }}>Due now</h3>
      {!data.due.length ? <div className="card"><Empty icon={I.Wallet} title="Nothing due" /></div> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Partner</th><th>UPI</th><th>Jobs</th><th className="num">Amount</th><th /></tr></thead>
          <tbody>{data.due.map((d) => (
            <tr key={d.id}><td><b>{d.name}</b><div className="tiny muted">{d.phone}</div></td><td className="mono small">{d.upi || <span className="pill red">Missing</span>}</td>
              <td className="tiny mono">{d.codes}</td><td className="num"><b>{inr(d.amount)}</b></td>
              <td><button className="btn green xs" onClick={() => { setPay(d); setRef(''); }}>Mark paid</button></td></tr>))}</tbody>
        </table></div>
      )}
      <h3 style={{ fontSize: 18, margin: '28px 0 10px' }}>History</h3>
      {!data.history.length ? <p className="muted small">No payouts yet.</p> : (
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Date</th><th>Partner</th><th>Jobs</th><th>Ref</th><th className="num">Amount</th></tr></thead>
          <tbody>{data.history.map((p) => <tr key={p.id}><td className="small">{fmtDT(p.paid_at)}</td><td>{p.name}</td><td className="tiny mono">{p.booking_ids.join(', ')}</td><td className="mono small">{p.ref}</td><td className="num">{inr(p.amount)}</td></tr>)}</tbody></table></div>
      )}
      <Sheet open={Boolean(pay)} onClose={() => setPay(null)} title={`Pay ${pay?.name}`}>
        <p className="muted">Send <b style={{ color: 'var(--ink)' }}>{inr(pay?.amount)}</b> to <span className="mono">{pay?.upi || 'their UPI'}</span> from your bank app, then record the UTR here.</p>
        <Field label="UTR / reference" style={{ marginTop: 12 }}><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <button className="btn green lg block mt" onClick={async () => { try { await api('/admin/payouts', { method: 'POST', body: { shooter_id: pay.id, ref } }); toast('Payout recorded'); setPay(null); reload(); } catch (x) { toast(x.message, true); } }}>Record payout</button>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- monthly plans
const SUB_PILL = { active: 'green', upcoming: 'amber', expired: '', cancelled: 'red' };
export function Subscriptions() {
  const { data, loading, reload } = useApi('/admin/subscriptions');
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [state, setState] = useState('all');
  const [open, setOpen] = useState(null);
  const [detail, setDetail] = useState(null);
  const [add, setAdd] = useState(null);
  const [cancel, setCancel] = useState(null);
  const view = (code) => { setOpen(code); setDetail(null); api(`/admin/subscriptions/${code}`).then((d) => setDetail(d.subscription)).catch((x) => toast(x.message, true)); };
  useEffect(() => { if (sp.get('code')) view(sp.get('code')); }, [sp.get('code')]);
  if (loading && !data) return <Spinner />;
  const rows = data.subscriptions.filter((x) => state === 'all' || x.state === state);
  const live = data.subscriptions.filter((x) => x.state === 'active');
  const saveAdd = async () => {
    try { const r = await api('/admin/subscriptions', { method: 'POST', body: add }); toast(`${r.subscription.plan_name} plan active for ${r.subscription.customer?.phone}`); setAdd(null); reload(); }
    catch (x) { toast(x.message, true); }
  };
  const doCancel = async () => {
    try { const r = await api(`/admin/subscriptions/${cancel.code}/cancel`, { method: 'POST', body: cancel }); setDetail(r.subscription); setCancel(null); reload(); toast('Plan cancelled'); }
    catch (x) { toast(x.message, true); }
  };
  return (
    <>
      <div className="main-head"><h1>Monthly plans</h1><div className="row">
        <a className="btn light sm" href="/api/admin/export/subscriptions.csv"><I.Download size={15} /> CSV</a>
        <button className="btn sm" onClick={() => setAdd({ plan_id: data.plans.find((p) => p.active)?.id, method: 'UPI' })}><I.Plus size={15} /> Record a plan</button></div></div>
      <div className="kpis">
        <div className="kpi"><span>Active plans</span><b>{live.length}</b></div>
        <div className="kpi"><span>Monthly value</span><b>{inr(live.reduce((a, x) => a + x.price, 0))}</b></div>
        <div className="kpi"><span>Shoots left to deliver</span><b>{live.reduce((a, x) => a + x.left, 0)}</b></div>
        <div className="kpi"><span>Ending in 7 days</span><b>{live.filter((x) => x.ends_on <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)).length}</b></div>
      </div>
      <div className="filters mt"><div className="seg">{['all', 'active', 'upcoming', 'expired', 'cancelled'].map((k) => <button key={k} className={state === k ? 'on' : ''} onClick={() => setState(k)}>{k}</button>)}</div></div>
      {!rows.length ? <div className="card"><Empty icon={I.Ticket} title="No plans yet" /></div> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Plan</th><th>Customer</th><th>Period</th><th>Shoots</th><th>Status</th><th className="num">Paid</th></tr></thead>
          <tbody>{rows.map((x) => (
            <tr key={x.id} className="click" onClick={() => view(x.code)}>
              <td><b>{x.plan_name}</b><div className="tiny mono muted">{x.code}</div></td>
              <td className="small">{x.customer_name || '—'}<div className="tiny muted">{x.customer_phone}</div></td>
              <td className="small">{fmtDate(x.starts_on)} – {fmtDate(x.ends_on)}</td>
              <td className="small"><b>{x.used}</b> used · {x.left} left <span className="muted">/ {x.shoots}</span></td>
              <td><span className={'pill ' + (SUB_PILL[x.state] || '')}>{x.state}</span></td>
              <td className="num">{inr(x.paid)}</td></tr>))}</tbody>
        </table></div>
      )}
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={detail ? `${detail.plan_name} plan · ${detail.code}` : 'Plan'} wide>
        {!detail ? <Spinner /> : (
          <div className="stack">
            <div className="row between"><div><b>{detail.customer?.name || 'Customer'}</b><div className="small muted">{detail.customer?.phone}{detail.customer?.email ? ` · ${detail.customer.email}` : ''}</div></div>
              <span className={'pill ' + (SUB_PILL[detail.state] || '')}>{detail.state}</span></div>
            <dl className="kv">
              <dt>Period</dt><dd>{fmtDate(detail.starts_on, { year: true })} – {fmtDate(detail.ends_on, { year: true })}</dd>
              <dt>Shoots</dt><dd>{detail.used} used · {detail.left} left of {detail.shoots} ({detail.package?.name}, worth {inr(detail.credit_value)} each)</dd>
              <dt>Price</dt><dd>{inr(detail.price)} · paid {inr(detail.paid)}</dd>
              {detail.cancel_reason && <><dt>Note</dt><dd>{detail.cancel_reason}</dd></>}
            </dl>
            <div><b>Shoots on this plan</b>
              {!detail.bookings.length ? <p className="small muted">None booked yet.</p> : (
                <div className="col mt" style={{ gap: 6 }}>{detail.bookings.map((b) => (
                  <button key={b.code} className="bk" onClick={() => nav(`/admin/bookings/${b.code}`)}><div className="grow"><b className="mono">{b.code}</b> · {fmtDate(b.date)} {fmtTime(b.start_time)}<div className="tiny muted">{b.status_label}{b.credit_used ? '' : ' · shoot returned to plan'}{b.total ? ` · ${inr(b.total)} extras` : ''}</div></div><I.ChevronRight size={16} /></button>))}</div>
              )}</div>
            <div><b>Payments</b>
              {detail.payments.map((p) => <div key={p.id} className="tiny mt" style={{ padding: '6px 8px', background: '#faf8f4', borderRadius: 8 }}><b>{inr(p.amount)}</b> · {p.status}{p.demo ? ' · demo' : ''} · {p.method || '—'} · {fmtDT(p.paid_at || p.created_at)}<div className="mono muted">{p.rzp_payment_id || p.rzp_order_id}{p.refund_amount ? ` · refunded ${inr(p.refund_amount)}` : ''}</div></div>)}</div>
            {detail.status !== 'cancelled' && <div className="row"><span className="grow" />
              <a className="btn light sm" href={waLink(detail.customer?.phone, `Hi ${detail.customer?.name || ''}, your ${detail.plan_name} plan (${detail.code}) has ${detail.left} shoot(s) left and ends on ${fmtDate(detail.ends_on)}. Renew any time at ${location.origin}/plans`)} target="_blank" rel="noreferrer"><I.MessageCircle size={15} /> Remind</a>
              <button className="btn danger sm" onClick={() => setCancel({ code: detail.code, refund_amount: 0, reason: '' })}>Cancel plan</button></div>}
          </div>
        )}
      </Sheet>
      <Sheet open={Boolean(cancel)} onClose={() => setCancel(null)} title="Cancel plan">
        {cancel && <div className="col" style={{ gap: 12 }}>
          <p className="small muted">No new shoots can be booked on it. Shoots already booked stay as they are.</p>
          <Field label="Refund to customer ₹ (0 for none)"><input className="input" inputMode="numeric" value={cancel.refund_amount} onChange={(e) => setCancel({ ...cancel, refund_amount: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label="Reason"><input className="input" value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} /></Field>
          <button className="btn danger block" onClick={doCancel}>Cancel plan{Number(cancel.refund_amount) ? ` and refund ${inr(Number(cancel.refund_amount))}` : ''}</button>
        </div>}
      </Sheet>
      <Sheet open={Boolean(add)} onClose={() => setAdd(null)} title="Record a plan paid offline">
        {add && <div className="col" style={{ gap: 12 }}>
          <p className="small muted">For plans paid by cash, UPI or bank transfer. It starts today (or after the customer’s current plan ends).</p>
          <Field label="Plan"><select className="select" value={add.plan_id || ''} onChange={(e) => setAdd({ ...add, plan_id: Number(e.target.value) })}>
            {data.plans.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} — {inr(p.price)} · {p.shoots} shoots</option>)}</select></Field>
          <div className="grid2">
            <Field label="Customer mobile *"><input className="input" inputMode="numeric" maxLength={10} value={add.phone || ''} onChange={(e) => setAdd({ ...add, phone: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Name"><input className="input" value={add.name || ''} onChange={(e) => setAdd({ ...add, name: e.target.value })} /></Field>
            <Field label="Amount received ₹"><input className="input" inputMode="numeric" placeholder={String(data.plans.find((p) => p.id === add.plan_id)?.price || '')} value={add.amount ?? ''} onChange={(e) => setAdd({ ...add, amount: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Method"><select className="select" value={add.method} onChange={(e) => setAdd({ ...add, method: e.target.value })}>{['UPI', 'Cash', 'Bank transfer', 'Card'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          </div>
          <Field label="Reference / UTR"><input className="input" value={add.ref || ''} onChange={(e) => setAdd({ ...add, ref: e.target.value })} /></Field>
          <button className="btn block" onClick={saveAdd} disabled={!/^[6-9]\d{9}$/.test(add.phone || '')}>Activate plan</button>
        </div>}
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- catalogue editor
const LIST = (v) => (Array.isArray(v) ? v.join('\n') : v || '');
const SCHEMA = {
  event_types: { title: 'Events', cols: ['name', 'category', 'popular', 'quote_only', 'active'], fields: [
    ['name', 'Name'], ['slug', 'Slug (url id)'], ['category', 'Category', 'select', ['Celebrations', 'Wedding & Rituals', 'Corporate & Brand', 'Portraits & Personal', 'Community & Culture']],
    ['icon', 'Icon name (lucide)'], ['blurb', 'One-liner'], ['shotlist', 'Shot list (one per line)', 'list'], ['popular', 'Show on homepage', 'bool'], ['quote_only', 'Custom quote only', 'bool'], ['active', 'Active', 'bool'], ['sort', 'Sort order', 'num']] },
  packages: { title: 'Packages', cols: ['name', 'hours', 'price', 'payout', 'popular', 'active'], fields: [
    ['name', 'Name'], ['code', 'Code'], ['hours', 'Hours on site', 'num'], ['price', 'Customer price ₹', 'num'], ['payout', 'Partner payout ₹', 'num'], ['tagline', 'Tagline'],
    ['deliverables', 'Deliverables (one per line)', 'list'], ['popular', 'Highlight as most booked', 'bool'], ['active', 'Active', 'bool'], ['sort', 'Sort order', 'num']] },
  addons: { title: 'Add-ons', cols: ['name', 'price', 'payout', 'max_qty', 'active'], fields: [
    ['name', 'Name'], ['code', 'Code (extra_hour, express, drone… are special)'], ['description', 'Description'], ['price', 'Price ₹', 'num'], ['payout', 'Partner payout ₹', 'num'], ['max_qty', 'Max quantity', 'num'], ['active', 'Active', 'bool'], ['sort', 'Sort order', 'num']] },
  cities: { title: 'Cities', cols: ['name', 'state', 'status', 'min_slots'], fields: [
    ['name', 'City'], ['state', 'State'], ['status', 'Status', 'select', ['live', 'soon']], ['areas', 'Areas / localities (one per line)', 'list'],
    ['min_slots', 'Min. shoots at the same time (in-house capacity)', 'num'], ['sort', 'Sort order', 'num']] },
  coupons: { title: 'Coupons', cols: ['code', 'kind', 'value', 'used', 'active'], fields: [
    ['code', 'Code'], ['kind', 'Type', 'select', ['flat', 'pct']], ['value', 'Value (₹ or %)', 'num'], ['min_amount', 'Min booking ₹', 'num'], ['max_discount', 'Max discount ₹ (0 = none)', 'num'],
    ['expires_on', 'Expires on', 'date'], ['usage_limit', 'Usage limit (0 = unlimited)', 'num'], ['first_only', 'First booking only', 'bool'], ['active', 'Active', 'bool'], ['note', 'Internal note']] },
  plans: { title: 'Monthly plans', cols: ['name', 'price', 'shoots', 'validity_days', 'popular', 'active'], fields: [
    ['name', 'Name'], ['code', 'Code'], ['price', 'Price per month ₹', 'num'], ['shoots', 'Shoots included', 'num'], ['package_id', 'Each shoot covers this package', 'package'],
    ['validity_days', 'Valid for (days)', 'num'], ['tagline', 'Tagline'], ['perks', 'Benefits (one per line)', 'list'], ['popular', 'Highlight as best value', 'bool'], ['active', 'Active', 'bool'], ['sort', 'Sort order', 'num']] },
  showcase: { title: 'Edit samples', cols: ['title', 'category', 'event', 'video_url', 'active'], fields: [
    ['title', 'Title'], ['category', 'Category', 'select', ['Weddings', 'Events', 'Corporate', 'Brands']], ['style', 'Style description'], ['event', 'Event label'], ['video_url', 'Video link (.mp4 plays inline; Instagram/YouTube opens as link)'], ['poster', 'Poster image URL'],
    ['duration', 'Duration label'], ['palette', 'Preview colours', 'select', ['sunset', 'gold', 'ocean', 'mint', 'rose', 'violet']], ['active', 'Active', 'bool'], ['sort', 'Sort order', 'num']] },
};

export function Catalog() {
  const [table, setTable] = useState('packages');
  const cfg = useConfig();
  const { data, loading, reload } = useApi(`/admin/catalog/${table}`);
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  const sc = SCHEMA[table];
  const save = async () => {
    const body = {};
    for (const [k, , type] of sc.fields) {
      let v = edit[k];
      if (type === 'list') v = String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
      if (type === 'num' || type === 'package') v = v === '' || v == null ? 0 : Number(v);
      if (type === 'bool') v = v ? 1 : 0;
      body[k] = v;
    }
    try {
      if (edit.id) await api(`/admin/catalog/${table}/${edit.id}`, { method: 'PATCH', body });
      else await api(`/admin/catalog/${table}`, { method: 'POST', body });
      toast('Saved — refresh the website to see changes'); setEdit(null); reload();
    } catch (x) { toast(x.message, true); }
  };
  const del = async () => {
    if (!confirm('Delete this item? Switching it off is safer.')) return;
    try { await api(`/admin/catalog/${table}/${edit.id}`, { method: 'DELETE' }); setEdit(null); reload(); } catch (x) { toast(x.message, true); }
  };
  const show = (k, v) => {
    if (['popular', 'quote_only', 'active', 'first_only'].includes(k)) return v ? <I.Check size={16} color="var(--green)" /> : <span className="faint">—</span>;
    if (['price', 'payout'].includes(k)) return inr(v);
    if (k === 'video_url') return v ? <span className="tiny mono">{String(v).slice(0, 40)}</span> : <span className="faint">style preview</span>;
    return String(v ?? '');
  };
  return (
    <>
      <div className="main-head"><h1>Events & pricing</h1><button className="btn sm" onClick={() => setEdit({ active: 1 })}><I.Plus size={15} /> Add {sc.title.toLowerCase().replace(/s$/, '')}</button></div>
      <div className="filters"><div className="seg">{Object.entries(SCHEMA).map(([k, v]) => <button key={k} className={table === k ? 'on' : ''} onClick={() => setTable(k)}>{v.title}</button>)}</div></div>
      {table === 'packages' && <p className="small muted" style={{ marginBottom: 12 }}>Margin per package = price − partner payout − your editing cost.</p>}
      {table === 'plans' && <p className="small muted" style={{ marginBottom: 12 }}>Price changes apply to new purchases only; plans already bought keep their price and shoots.</p>}
      {loading && !data ? <Spinner /> : (
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr>{sc.cols.map((c) => <th key={c}>{c.replace('_', ' ')}</th>)}{table === 'packages' && <th className="num">Gross margin</th>}</tr></thead>
          <tbody>{(data?.rows || []).map((r) => (
            <tr key={r.id} className="click" onClick={() => setEdit({ ...r, ...Object.fromEntries(sc.fields.filter((f) => f[2] === 'list').map(([k]) => [k, LIST(r[k])])) })}>
              {sc.cols.map((c, i) => <td key={c} className="small">{i === 0 && table === 'event_types' ? <span className="row" style={{ gap: 8 }}><EvIcon name={r.icon} size={16} /><b>{r.name}</b></span> : i === 0 ? <b>{show(c, r[c])}</b> : show(c, r[c])}</td>)}
              {table === 'packages' && <td className="num small">{inr(r.price - r.payout)}</td>}
            </tr>))}</tbody>
        </table></div>
      )}
      <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? 'Edit' : 'Add new'} wide>
        {edit && (
          <div className="col" style={{ gap: 12 }}>
            {sc.fields.map(([k, label, type, opts]) => (
              <Field key={k} label={type === 'bool' ? null : label}>
                {type === 'bool' ? <label className="check"><input type="checkbox" checked={Boolean(edit[k])} onChange={(e) => setEdit({ ...edit, [k]: e.target.checked })} />{label}</label>
                  : type === 'package' ? <select className="select" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: Number(e.target.value) })}><option value="" />{cfg.packages.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.hours} hrs · {inr(p.price)})</option>)}</select>
                  : type === 'select' ? <select className="select" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}><option value="" />{opts.map((o) => <option key={o}>{o}</option>)}</select>
                  : type === 'list' ? <textarea className="textarea" rows={5} value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />
                  : <input className="input" type={type === 'date' ? 'date' : 'text'} inputMode={type === 'num' ? 'decimal' : undefined} value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />}
              </Field>
            ))}
            <div className="row">{edit.id && <button className="btn danger" onClick={del}>Delete</button>}<span className="grow" /><button className="btn light" onClick={() => setEdit(null)}>Cancel</button><button className="btn" onClick={save}>Save</button></div>
          </div>
        )}
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------- settings
const SETTINGS = [
  ['Brand', [['brand_name', 'Platform name'], ['brand_tagline', 'Tagline'], ['parent', 'Parent company'], ['legal_name', 'Legal name (invoices)'], ['gstin', 'GSTIN (leave blank if not registered)'], ['business_address', 'Business address']]],
  ['Contact', [['whatsapp', 'WhatsApp number (10 digits)'], ['support_phone', 'Support phone'], ['support_email', 'Support email']]],
  ['Delivery promise', [['sla_hours', 'Delivery in working hours', 'num'], ['express_sla_hours', 'Express delivery hours', 'num'], ['work_start', 'Working day starts (HH:MM)'], ['work_end', 'Working day ends (HH:MM)'], ['raw_upload_hours', 'Partner raw upload deadline (hrs)', 'num']]],
  ['Booking rules', [['min_lead_hours', 'Minimum notice (hrs)', 'num'], ['booking_window_days', 'Bookable days ahead', 'num'], ['slot_start', 'First slot (HH:MM)'], ['slot_end', 'Last slot (HH:MM)'],
    ['allow_advance', 'Allow advance payment', 'bool'], ['advance_amount', 'Advance amount ₹', 'num'], ['job_board', 'Let partners pick open jobs', 'bool']]],
  ['Changes & refunds', [['free_revisions', 'Free revisions', 'num'], ['revision_days', 'Revision window (days)', 'num'], ['reschedule_cutoff_hours', 'Reschedule until (hrs before)', 'num'],
    ['cancel_full_refund_hours', '100% refund if cancelled (hrs before)', 'num'], ['cancel_half_refund_hours', '50% refund if cancelled (hrs before)', 'num']]],
];
export function Settings({ me }) {
  const { data, loading } = useApi('/admin/settings');
  const team = useApi('/admin/team');
  const toast = useToast();
  const [f, setF] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [nm, setNm] = useState({ name: '', email: '', password: '', role: 'ops' });
  useEffect(() => { if (data) setF(data.settings); }, [data]);
  if (loading || !f) return <Spinner />;
  const save = async () => {
    const body = { ...f };
    for (const [, items] of SETTINGS) for (const [k, , t] of items) if (t === 'num') body[k] = Number(body[k]) || 0;
    try { await api('/admin/settings', { method: 'PUT', body }); toast('Settings saved'); } catch (x) { toast(x.message, true); }
  };
  return (
    <>
      <div className="main-head"><h1>Settings</h1><button className="btn" onClick={save}>Save settings</button></div>
      <div className="two">
        <div className="stack">
          {SETTINGS.map(([title, items]) => (
            <div key={title} className="card pad">
              <b>{title}</b>
              <div className="grid2 mt">{items.map(([k, label, t]) => (
                <Field key={k} label={t === 'bool' ? null : label}>
                  {t === 'bool' ? <label className="check"><input type="checkbox" checked={Boolean(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{label}</label>
                    : <input className="input sm" value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
                </Field>))}</div>
            </div>
          ))}
        </div>
        <div className="stack">
          <div className="card pad">
            <b>Integrations</b>
            <dl className="kv mt"><dt>Razorpay</dt><dd>{me.payments.mode}</dd><dt>OTP sender</dt><dd>{me.otp}</dd></dl>
            <p className="tiny muted mt">Keys live in the server’s .env file (never in the browser). See DEPLOY.md.</p>
          </div>
          <div className="card pad stack">
            <b>Change your password</b>
            <input className="input sm" type="password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input sm" type="password" placeholder="New password (10+ characters)" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <button className="btn sm" onClick={async () => { try { await api('/admin/password', { method: 'POST', body: pw }); toast('Password changed'); setPw({ current: '', next: '' }); } catch (x) { toast(x.message, true); } }}>Update password</button>
          </div>
          <div className="card pad stack">
            <b>Team</b>
            {(team.data?.team || []).map((t) => <div key={t.id} className="small row between"><span>{t.name || t.email}<div className="tiny muted">{t.email}</div></span><span className="pill">{t.role}</span></div>)}
            {me.admin.role === 'owner' && <>
              <hr className="sep" style={{ margin: '6px 0' }} />
              <div className="tiny bold muted">ADD TEAM MEMBER</div>
              <input className="input sm" placeholder="Name" value={nm.name} onChange={(e) => setNm({ ...nm, name: e.target.value })} />
              <input className="input sm" placeholder="Email" value={nm.email} onChange={(e) => setNm({ ...nm, email: e.target.value })} />
              <input className="input sm" type="password" placeholder="Temporary password (10+)" value={nm.password} onChange={(e) => setNm({ ...nm, password: e.target.value })} />
              <select className="select sm" value={nm.role} onChange={(e) => setNm({ ...nm, role: e.target.value })}><option value="ops">Operations</option><option value="owner">Owner</option></select>
              <button className="btn sm" onClick={async () => { try { await api('/admin/team', { method: 'POST', body: nm }); toast('Added'); setNm({ name: '', email: '', password: '', role: 'ops' }); team.reload(); } catch (x) { toast(x.message, true); } }}>Add</button>
            </>}
          </div>
        </div>
      </div>
    </>
  );
}
