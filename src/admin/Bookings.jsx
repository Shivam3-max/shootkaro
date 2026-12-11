import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApi, api, inr, I, EvIcon, fmtDate, fmtTime, endTime, fmtDT, ago, until, istToday, addDays, useToast, waLink, telLink, safeUrl, useConfig, STATUS_PILL } from '../lib.jsx';
import { Spinner, Empty, Sheet, Field } from '../ui.jsx';

const STATUSES = ['confirmed', 'assigned', 'scheduled', 'en_route', 'shooting', 'editing', 'revision', 'delivered', 'completed', 'cancelled'];
const LABEL = { confirmed: 'Needs partner', assigned: 'Offered', scheduled: 'Scheduled', en_route: 'On the way', shooting: 'Shooting', editing: 'Editing', revision: 'Revision', delivered: 'Delivered', completed: 'Completed', cancelled: 'Cancelled', pending_payment: 'Unpaid' };

export function Bookings() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { cities } = useConfig();
  const status = sp.get('status') || '';
  const view = sp.get('view') || '';
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [city, setCity] = useState('');
  const qs = new URLSearchParams({ ...(status && { status }), ...(view && { view }), ...(q && { q }), ...(from && { from }), ...(to && { to }), ...(city && { city }) }).toString();
  const { data, loading } = useApi(`/admin/bookings?${qs}`);
  const setTab = (s, v) => setSp(new URLSearchParams({ ...(s && { status: s }), ...(v && { view: v }) }));
  const tabs = [['', 'All'], ['active', 'Active'], ['unassigned', 'Needs partner'], ['overdue', 'Overdue'], ['editing', 'Editing'], ['delivered', 'Delivered'], ['refunds', 'Refunds due'], ['cancelled', 'Cancelled']];
  return (
    <>
      <div className="main-head"><h1>Bookings</h1>
        <div className="row"><a className="btn light sm" href="/api/admin/export/bookings.csv"><I.Download size={15} /> CSV</a><Link to="/admin/new" className="btn sm"><I.Plus size={15} /> New booking</Link></div></div>
      <div className="filters">
        <div className="seg">
          {tabs.map(([k, l]) => <button key={l} className={!view && status === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
          <button className={view === 'abandoned' ? 'on' : ''} onClick={() => setTab('', 'abandoned')}>Unpaid / abandoned</button>
        </div>
      </div>
      <div className="filters">
        <input className="input sm" style={{ maxWidth: 260 }} placeholder="Search code, name, phone, address" value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="input sm" type="date" style={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} title="From" />
        <input className="input sm" type="date" style={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} title="To" />
        <select className="select sm" style={{ width: 150 }} value={city} onChange={(e) => setCity(e.target.value)}><option value="">All cities</option>{cities.filter((c) => c.status === 'live').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button className="btn ghost xs" onClick={() => { setFrom(istToday()); setTo(istToday()); }}>Today</button>
        <button className="btn ghost xs" onClick={() => { setFrom(istToday()); setTo(addDays(istToday(), 7)); }}>Next 7 days</button>
        {(from || to || q || city) && <button className="btn ghost xs" onClick={() => { setFrom(''); setTo(''); setQ(''); setCity(''); }}>Clear</button>}
      </div>
      {loading && !data ? <Spinner /> : <BookingTable rows={data?.bookings || []} onOpen={(b) => nav(`/admin/bookings/${b.code}`)} abandoned={view === 'abandoned'} />}
    </>
  );
}

export function BookingTable({ rows, onOpen, abandoned, compact }) {
  if (!rows.length) return <div className="card"><Empty icon={I.CalendarX} title="Nothing here" /></div>;
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr><th>Booking</th><th>When</th>{!compact && <th>Where</th>}<th>Customer</th>{!compact && <th>Partner</th>}<th>Status</th><th className="num">Total / paid</th></tr></thead>
        <tbody>
          {rows.map((b) => {
            const overdue = ['editing', 'revision'].includes(b.status) && b.due_at && new Date(b.due_at) < new Date();
            return (
              <tr key={b.code} className="click" onClick={() => onOpen(b)}>
                <td><div className="row" style={{ gap: 8 }}><EvIcon name={b.event?.icon} size={17} /><div><b>{b.event?.name}</b><div className="tiny muted mono">{b.code}{abandoned ? ` · ${ago(b.created_at)}` : ''}</div></div></div></td>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(b.date, { weekday: true })}<div className="tiny muted">{fmtTime(b.start_time)} · {b.total_hours}h · {b.package?.name}</div></td>
                {!compact && <td className="small">{b.area || '—'}<div className="tiny muted">{b.city?.name}</div></td>}
                <td className="small">{b.contact_name}<div className="tiny muted">{b.contact_phone}</div></td>
                {!compact && <td className="small">{b.shooter_name || <span className="pill amber">Unassigned</span>}</td>}
                <td>{STATUS_PILL(b.status, LABEL[b.status])}{overdue && <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600, marginTop: 3 }}>{until(b.due_at)}</div>}
                  {b.refund_status === 'pending' && <div className="tiny" style={{ color: 'var(--red)', fontWeight: 600, marginTop: 3 }}>Refund {inr(b.refund_due)} due</div>}</td>
                <td className="num">{inr(b.total + b.extra_amount)}<div className="tiny" style={{ color: b.balance > 0 && b.status !== 'cancelled' ? 'var(--red)' : 'var(--faint)' }}>{b.balance > 0 && b.status !== 'cancelled' ? `${inr(b.balance)} due` : `paid ${inr(b.paid)}`}</div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function BookingDetail({ onChange }) {
  const { code } = useParams();
  const toast = useToast();
  const { settings: s } = useConfig();
  const { data, loading, setData, reload } = useApi(`/admin/bookings/${code}`);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [deliv, setDeliv] = useState([{ url: '', label: 'Edited photos' }, { url: '', label: 'Edited reels & film' }, { url: '', label: 'All raw files' }]);
  const [note, setNote] = useState('');
  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  if (loading && !data) return <Spinner />;
  if (!data) return <Empty title="Not found" />;
  const b = data.booking;
  const act = async (action, body = {}, msg) => {
    setBusy(true);
    try { const r = await api(`/admin/bookings/${code}/${action}`, { method: 'POST', body }); setData((d) => ({ ...d, booking: r.booking })); setSheet(null); if (msg) toast(msg); onChange?.(); if (action === 'assign' || action === 'unassign') reload(); return true; }
    catch (x) { toast(x.message, true); return false; } finally { setBusy(false); }
  };
  const c = b.customer || {};
  const sh = b.shooter;
  const site = window.location.origin;
  const msgs = [
    ['Booking confirmed', `Hi ${b.contact_name}, your ${s.brand_name} booking ${b.code} for ${b.event?.name} on ${fmtDate(b.date)} at ${fmtTime(b.start_time)} is confirmed. Track it here: ${site}/my/${b.code}`],
    sh && ['Creator assigned', `Hi ${b.contact_name}, ${sh.name} will be your creator on ${fmtDate(b.date)}. Your start code is ${b.start_otp} — share it only when they arrive. Details: ${site}/my/${b.code}`],
    b.balance > 0 && ['Balance reminder', `Hi ${b.contact_name}, a balance of ${inr(b.balance)} is pending for booking ${b.code}. Pay here to unlock your files: ${site}/my/${b.code}`],
    b.status === 'delivered' && ['Files delivered', `Hi ${b.contact_name}, your photos & videos are ready! Download them here: ${site}/my/${b.code}. Loved them? A quick rating helps us a lot.`],
    b.status === 'pending_payment' && ['Complete payment', `Hi ${b.contact_name}, your ${b.event?.name} booking on ${fmtDate(b.date)} isn't confirmed yet. Complete payment here to lock the slot: ${site}/my/${b.code}`],
  ].filter(Boolean);
  const overdue = b.due_at && new Date(b.due_at) < new Date() && ['editing', 'revision'].includes(b.status);

  return (
    <>
      <Link to="/admin/bookings" className="btn ghost sm" style={{ marginLeft: -10 }}><I.ArrowLeft size={16} /> Bookings</Link>
      <div className="main-head mt" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="tiny muted mono">{b.code} · created {fmtDT(b.created_at)} · {b.source}</div>
          <h1 className="row" style={{ gap: 10 }}><EvIcon name={b.event?.icon} size={24} />{b.event?.name}</h1>
          <div className="muted">{fmtDate(b.date, { weekday: true, year: true })} · {fmtTime(b.start_time)} – {endTime(b.start_time, b.total_hours)} · {b.package?.name} ({b.total_hours} hrs)</div>
        </div>
        <div className="row">{STATUS_PILL(b.status, b.status_label)}
          <select className="select sm" style={{ width: 170 }} value="" onChange={(e) => e.target.value && act('status', { status: e.target.value }, 'Status updated')}>
            <option value="">Change status…</option>{STATUSES.filter((x) => x !== 'cancelled').map((x) => <option key={x} value={x}>{LABEL[x]}</option>)}
          </select></div>
      </div>

      <div className="two">
        <div className="stack">
          {['editing', 'revision'].includes(b.status) && b.due_at && (
            <div className={'card pad'} style={overdue ? { borderColor: 'var(--red)', background: '#fff8f7' } : {}}>
              <div className="row between"><div><b>{b.status === 'revision' ? 'Revision due' : 'Delivery due'}</b><div className="small muted">{fmtDT(b.due_at)} ({s.sla_hours} working-hour promise)</div></div>
                <span className={'pill ' + (overdue ? 'red' : 'amber')}>{until(b.due_at)}</span></div>
              {b.revision_note && <div className="note mt"><b>Customer asked:</b> {b.revision_note}</div>}
            </div>
          )}

          {/* Partner */}
          <div className="card pad">
            <div className="row between"><b>Creator partner</b>{sh && ['assigned', 'scheduled'].includes(b.status) && <button className="btn ghost xs" onClick={() => act('unassign', {}, 'Partner removed')}>Remove</button>}</div>
            {sh ? (
              <div className="row mt">
                <div className="grow"><Link to={`/admin/partners/${sh.id}`} className="bold">{sh.name}</Link><div className="small muted">{sh.phone}{sh.ratings ? ` · ★ ${sh.rating}` : ''} · {b.status === 'assigned' ? 'offer sent — waiting for accept' : 'confirmed'}</div></div>
                <a className="btn light icon sm" href={telLink(sh.phone)} aria-label="Call partner"><I.Phone size={16} /></a>
                <a className="btn light icon sm" target="_blank" rel="noreferrer" aria-label="WhatsApp partner" href={waLink(sh.phone, `New ${s.brand_name} job ${b.code}: ${b.event?.name}, ${fmtDate(b.date)} ${fmtTime(b.start_time)} (${b.total_hours} hrs), ${b.area || ''} ${b.city?.name}. Payout ${inr(b.payout)}. Open the partner app: ${site}/partner/job/${b.code}`)}><I.MessageCircle size={16} /></a>
              </div>
            ) : <p className="small muted mt">No partner yet. {s.job_board ? 'Partners in this city can also pick it from Open jobs.' : ''}</p>}
            {['confirmed', 'assigned', 'scheduled'].includes(b.status) && (
              <div className="mt">
                <div className="tiny bold muted" style={{ marginBottom: 6 }}>PARTNERS IN {b.city?.name?.toUpperCase()} · payout {inr(b.payout)}</div>
                {!data.candidates.length && <p className="small muted">No approved partners in this city yet.</p>}
                <div className="col" style={{ gap: 6 }}>
                  {data.candidates.map((p) => (
                    <div key={p.id} className="row" style={{ padding: '8px 10px', borderRadius: 12, background: p.id === sh?.id ? 'var(--green-soft)' : '#faf8f4', opacity: p.blocked || p.clash ? .55 : 1 }}>
                      <div className="grow small"><b>{p.name}</b> <span className="muted">· {p.jobs} jobs{p.ratings ? ` · ★${p.rating}` : ''}{p.areas?.length ? ` · ${p.areas.slice(0, 3).join(', ')}` : ''}</span>
                        {(p.blocked || p.clash) && <div className="tiny" style={{ color: 'var(--red)' }}>{p.blocked ? 'Marked unavailable' : 'Has another job at this time'}</div>}</div>
                      {p.id !== sh?.id && <><button className="btn light xs" disabled={busy} onClick={() => act('assign', { shooter_id: p.id }, 'Offer sent')}>Offer</button>
                        <button className="btn xs" disabled={busy} onClick={() => act('assign', { shooter_id: p.id, direct: true }, 'Assigned')}>Assign</button></>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Raw + delivery */}
          <div className="card pad">
            <b>Raw footage from partner</b>
            {!b.raw_links?.length ? <p className="small muted mt">{['editing', 'revision'].includes(b.status) ? <span style={{ color: 'var(--red)' }}>Not uploaded yet — follow up with the partner.</span> : 'Appears here after the shoot.'}</p> : (
              <div className="col mt">{b.raw_links.map((r, i) => <a key={i} href={safeUrl(r.url)} target="_blank" rel="noreferrer" className="bk" style={{ padding: 12 }}><I.HardDriveDownload size={18} />
                <div className="grow"><b className="small">{r.host}</b> <span className="tiny muted">{fmtDT(r.at)}{r.files ? ` · ${r.files} files` : ''}</span>{r.note && <div className="tiny muted">{r.note}</div>}<div className="tiny mono" style={{ wordBreak: 'break-all' }}>{r.url}</div></div><I.ExternalLink size={15} /></a>)}</div>
            )}
          </div>
          <div className="card pad">
            <b>Deliver to customer</b>
            {b.deliverables?.length > 0 && <div className="col mt">{b.deliverables.map((d, i) => <a key={i} href={safeUrl(d.url)} target="_blank" rel="noreferrer" className="small link">✓ {d.label} — {fmtDT(d.at)}</a>)}</div>}
            {!['pending_payment', 'cancelled'].includes(b.status) && (
              <div className="col mt" style={{ gap: 8 }}>
                {deliv.map((d, i) => (
                  <div key={i} className="row" style={{ gap: 6 }}>
                    <input className="input sm" style={{ width: 170 }} value={d.label} onChange={(e) => setDeliv(deliv.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
                    <input className="input sm grow" placeholder="https://drive.google.com/… or WeTransfer link" value={d.url} onChange={(e) => setDeliv(deliv.map((x, k) => (k === i ? { ...x, url: e.target.value.trim() } : x)))} />
                  </div>
                ))}
                <div className="row"><button className="btn ghost xs" onClick={() => setDeliv([...deliv, { url: '', label: 'Files' }])}>+ Add link</button><span className="grow" />
                  <button className="btn green sm" disabled={busy || !deliv.some((d) => d.url)} onClick={async () => {
                    const items = deliv.filter((d) => d.url);
                    if (await act('deliver', { links: items.map((d) => d.url), labels: items.map((d) => d.label) }, 'Delivered — customer can see the files')) setDeliv(deliv.map((d) => ({ ...d, url: '' })));
                  }}><I.Send size={15} /> Mark delivered</button></div>
                {b.balance > 0 && <p className="tiny" style={{ color: 'var(--red)' }}>Customer has {inr(b.balance)} due — links unlock for them after they pay.</p>}
              </div>
            )}
          </div>

          {/* Brief */}
          <div className="card pad">
            <div className="row between"><b>Venue & brief</b><button className="btn ghost xs" onClick={() => setSheet('edit')}><I.Pencil size={14} /> Edit</button></div>
            <dl className="kv mt">
              <dt>Address</dt><dd>{b.address}{b.area ? `, ${b.area}` : ''}, {b.city?.name} {b.pincode} {b.map_link && <a className="link" href={safeUrl(b.map_link)} target="_blank" rel="noreferrer">Map</a>}</dd>
              <dt>On-site contact</dt><dd>{b.contact_name} · {b.contact_phone}</dd>
              {b.addons?.length > 0 && <><dt>Add-ons</dt><dd>{b.addons.map((a) => (a.qty > 1 ? `${a.name} × ${a.qty}` : a.name)).join(', ')}</dd></>}
              {b.occasion_for && <><dt>Occasion</dt><dd>{b.occasion_for}</dd></>}
              {b.guests && <><dt>Guests</dt><dd>{b.guests}</dd></>}
              {b.style && <><dt>Style</dt><dd>{b.style}</dd></>}
              {b.music && <><dt>Music</dt><dd>{b.music}</dd></>}
              {b.must_capture && <><dt>Must capture</dt><dd>{b.must_capture}</dd></>}
              {b.reference_link && <><dt>Reference</dt><dd><a className="link" href={safeUrl(b.reference_link)} target="_blank" rel="noreferrer">{b.reference_link}</a></dd></>}
              {b.notes && <><dt>Notes</dt><dd>{b.notes}</dd></>}
              <dt>Start code</dt><dd className="mono">{b.start_otp}</dd>
              {b.admin_notes && <><dt>Internal</dt><dd>{b.admin_notes}</dd></>}
            </dl>
          </div>

          {/* Timeline */}
          <div className="card pad">
            <b>Timeline</b>
            <div className="row mt" style={{ gap: 6 }}><input className="input sm grow" placeholder="Add internal note (team only)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn sm" disabled={!note.trim()} onClick={async () => { if (await act('note', { text: note })) setNote(''); }}>Add</button></div>
            <div className="col mt" style={{ gap: 8 }}>
              {[...b.events].reverse().map((e) => (
                <div key={e.id} className="small" style={{ paddingLeft: 12, borderLeft: `2px solid ${e.type === 'internal' ? 'var(--flash)' : 'var(--line)'}` }}>
                  {e.text}<div className="tiny muted">{fmtDT(e.at)} · {e.actor}{e.type === 'internal' ? ' · internal' : ''}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="stack">
          <div className="card pad">
            <b>Customer</b>
            <div className="mt"><div className="bold">{c.name || b.contact_name}</div><div className="small muted">+91 {c.phone}{c.email ? ` · ${c.email}` : ''}</div>
              <div className="tiny muted">{data.booking.customer_bookings} paid booking(s)</div></div>
            <div className="row mt"><a className="btn light sm" href={telLink(c.phone)}><I.Phone size={15} /> Call</a>
              <a className="btn light sm" href={waLink(c.phone)} target="_blank" rel="noreferrer"><I.MessageCircle size={15} /> WhatsApp</a></div>
            <div className="tiny bold muted mt">QUICK WHATSAPP MESSAGES</div>
            <div className="col" style={{ gap: 6, marginTop: 6 }}>
              {msgs.map(([t, m]) => <a key={t} className="btn light xs" style={{ justifyContent: 'flex-start' }} href={waLink(c.phone, m)} target="_blank" rel="noreferrer"><I.Send size={13} /> {t}</a>)}
            </div>
          </div>

          <div className="card pad">
            <b>Payment</b>
            <div className="lines mt">
              <div className="row"><span className="muted">Subtotal</span><span>{inr(b.subtotal)}</span></div>
              {b.discount > 0 && <div className="row"><span className="muted">Discount {b.coupon_code}</span><span>−{inr(b.discount)}</span></div>}
              {b.credit > 0 && <div className="row"><span className="muted">Plan shoot <Link className="link" to={`/admin/plans?code=${b.plan?.code}`}>{b.plan?.code}</Link>{b.credit_used ? '' : ' · returned'}</span><span>−{inr(b.credit)}</span></div>}
              {b.extra_amount > 0 && <div className="row"><span className="muted">Extra time</span><span>{inr(b.extra_amount)}</span></div>}
              <div className="row"><span className="muted">Paid</span><span>{inr(b.paid)}</span></div>
              <div className="row"><b>Balance</b><b style={{ color: b.balance ? 'var(--red)' : undefined }}>{inr(b.balance)}</b></div>
              <div className="row"><span className="muted">Partner payout</span><span>{inr(b.payout)} · {b.payout_status}</span></div>
              <div className="row"><span className="muted">Margin</span><span>{inr(b.total + b.extra_amount + (b.credit || 0) - b.payout)}</span></div>
            </div>
            <div className="col mt" style={{ gap: 6 }}>
              {b.payments.map((p) => (
                <div key={p.id} className="tiny" style={{ padding: '6px 8px', background: '#faf8f4', borderRadius: 8 }}>
                  <b>{inr(p.amount)}</b> {p.kind} · <span className={p.status === 'paid' ? '' : 'muted'}>{p.status}</span>{p.demo ? ' · demo' : ''} · {p.method || '—'}
                  <div className="mono muted">{p.rzp_payment_id || p.rzp_order_id}{p.refund_amount ? ` · refunded ${inr(p.refund_amount)}` : ''}</div>
                </div>
              ))}
            </div>
            <div className="row wrapx mt">
              {b.status !== 'cancelled' && (b.status === 'pending_payment' || b.balance > 0) && <button className="btn light xs" onClick={() => setSheet('offline')}>Record cash/UPI</button>}
              {b.paid > 0 && <button className="btn light xs" onClick={() => setSheet('refund')}>Refund</button>}
            </div>
            {b.refund_status === 'pending' && <div className="note mt">Refund of <b>{inr(b.refund_due)}</b> pending. <button className="link" onClick={() => setSheet('refund')}>Process now</button></div>}
          </div>

          {b.review && <div className="card pad"><b>Review</b><div style={{ color: 'var(--accent)' }}>{'★'.repeat(b.review.rating)}</div><p className="small">{b.review.text}</p></div>}

          {!['cancelled', 'completed'].includes(b.status) && <button className="btn danger" onClick={() => setSheet('cancel')}>Cancel booking</button>}
        </div>
      </div>

      <EditSheet open={sheet === 'edit'} b={b} busy={busy} onClose={() => setSheet(null)} onSave={(body) => act('edit', body, 'Saved')} />
      <OfflineSheet open={sheet === 'offline'} b={b} busy={busy} onClose={() => setSheet(null)} onSave={(body) => act('offline-payment', body, 'Payment recorded')} />
      <RefundSheet open={sheet === 'refund'} b={b} busy={busy} onClose={() => setSheet(null)} onSave={(body) => act('refund', body, 'Refund processed')} />
      <CancelSheet open={sheet === 'cancel'} b={b} busy={busy} onClose={() => setSheet(null)} onSave={(body) => act('cancel', body, 'Cancelled')} />
    </>
  );
}

function EditSheet({ open, b, onClose, onSave, busy }) {
  const [f, setF] = useState({});
  useEffect(() => { if (open) setF({ date: b.date, start_time: b.start_time, address: b.address || '', area: b.area || '', pincode: b.pincode || '', map_link: b.map_link || '', contact_name: b.contact_name || '', contact_phone: b.contact_phone || '', must_capture: b.must_capture || '', notes: b.notes || '', style: b.style || '', music: b.music || '', admin_notes: b.admin_notes || '', payout: b.payout, extra_amount: b.extra_amount }); }, [open]);
  const s = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Sheet open={open} onClose={onClose} title="Edit booking" wide>
      <div className="col" style={{ gap: 12 }}>
        <div className="grid3"><Field label="Date"><input type="date" className="input" {...s('date')} /></Field><Field label="Start (HH:MM)"><input className="input" {...s('start_time')} /></Field><Field label="Partner payout ₹"><input className="input" {...s('payout')} /></Field></div>
        <Field label="Address"><input className="input" {...s('address')} /></Field>
        <div className="grid3"><Field label="Area"><input className="input" {...s('area')} /></Field><Field label="Pincode"><input className="input" {...s('pincode')} /></Field><Field label="Extra charges ₹"><input className="input" {...s('extra_amount')} /></Field></div>
        <div className="grid2"><Field label="Contact name"><input className="input" {...s('contact_name')} /></Field><Field label="Contact phone"><input className="input" {...s('contact_phone')} /></Field></div>
        <Field label="Map link"><input className="input" {...s('map_link')} /></Field>
        <div className="grid2"><Field label="Style"><input className="input" {...s('style')} /></Field><Field label="Music"><input className="input" {...s('music')} /></Field></div>
        <Field label="Must capture"><textarea className="textarea" {...s('must_capture')} /></Field>
        <Field label="Notes"><textarea className="textarea" {...s('notes')} /></Field>
        <Field label="Internal notes (team only)"><textarea className="textarea" {...s('admin_notes')} /></Field>
        <button className="btn lg" disabled={busy} onClick={() => onSave(f)}>Save changes</button>
      </div>
    </Sheet>
  );
}
function OfflineSheet({ open, b, onClose, onSave, busy }) {
  const [f, setF] = useState({ amount: '', method: 'UPI', ref: '' });
  useEffect(() => { if (open) setF({ amount: b.status === 'pending_payment' ? b.total : b.balance, method: 'UPI', ref: '' }); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Record offline payment">
      <div className="col" style={{ gap: 12 }}>
        <Field label="Amount ₹"><input className="input" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Method"><div className="chips">{['UPI', 'Cash', 'Bank transfer', 'Razorpay link'].map((m) => <button key={m} className={'chip' + (f.method === m ? ' on' : '')} onClick={() => setF({ ...f, method: m })}>{m}</button>)}</div></Field>
        <Field label="Reference / UTR"><input className="input" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>
        <button className="btn lg" disabled={busy || !Number(f.amount)} onClick={() => onSave(f)}>Record payment</button>
      </div>
    </Sheet>
  );
}
function RefundSheet({ open, b, onClose, onSave, busy }) {
  const [amt, setAmt] = useState('');
  useEffect(() => { if (open) setAmt(b.refund_due || ''); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Refund">
      <p className="small muted">Paid so far {inr(b.paid)}. Online payments are refunded through Razorpay to the original method; cash/UPI entries are only marked as refunded — send that money manually.</p>
      <Field label="Refund amount ₹" style={{ marginTop: 12 }}><input className="input" inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
      <button className="btn lg block mt" style={{ background: 'var(--red)' }} disabled={busy || !Number(amt) || Number(amt) > b.paid} onClick={() => onSave({ amount: Number(amt) })}>Refund {amt ? inr(amt) : ''}</button>
    </Sheet>
  );
}
function CancelSheet({ open, b, onClose, onSave, busy }) {
  const [f, setF] = useState({ reason: '', refund_amount: '' });
  useEffect(() => { if (open) setF({ reason: '', refund_amount: b.paid }); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Cancel booking">
      <div className="col" style={{ gap: 12 }}>
        <Field label="Reason"><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="e.g. No partner available / customer request" /></Field>
        <Field label="Refund due ₹" hint="Marked as pending — process it from the Payment card"><input className="input" value={f.refund_amount} onChange={(e) => setF({ ...f, refund_amount: e.target.value })} /></Field>
        <button className="btn lg" style={{ background: 'var(--red)' }} disabled={busy} onClick={() => onSave({ reason: f.reason, refund_amount: Number(f.refund_amount) || 0 })}>Cancel booking</button>
      </div>
    </Sheet>
  );
}

export function NewBooking() {
  const { events, packages, addons, cities } = useConfig();
  const nav = useNavigate();
  const toast = useToast();
  const live = cities.filter((c) => c.status === 'live');
  const [f, setF] = useState({ name: '', phone: '', email: '', event_type_id: events[0]?.id, package_id: packages.find((p) => p.popular)?.id, city_id: live[0]?.id, area: '', address: '', pincode: '', map_link: '', date: addDays(istToday(), 1), start_time: '18:00', notes: '', custom_total: '', payout: '', addons: {}, source: 'phone' });
  const s = (k) => ({ value: f[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const pkg = packages.find((p) => p.id === Number(f.package_id));
  const addonTotal = Object.entries(f.addons).reduce((a, [code, q]) => a + (addons.find((x) => x.code === code)?.price || 0) * q, 0);
  const submit = async () => {
    try {
      const r = await api('/admin/bookings', { method: 'POST', body: { ...f, addons: Object.entries(f.addons).filter(([, q]) => q).map(([code, qty]) => ({ code, qty })) } });
      toast('Booking created'); nav(`/admin/bookings/${r.booking.code}`);
    } catch (x) { toast(x.message, true); }
  };
  return (
    <>
      <div className="main-head"><h1>New booking</h1></div>
      <p className="muted small" style={{ marginTop: -10, marginBottom: 16 }}>For phone, walk-in or corporate bookings. The customer can log in with this number and pay online, or you can record a cash/UPI payment on the booking.</p>
      <div className="card pad stack" style={{ maxWidth: 820 }}>
        <div className="grid3"><Field label="Customer name"><input className="input" {...s('name')} /></Field><Field label="Mobile"><input className="input" maxLength={10} {...s('phone')} /></Field><Field label="Email"><input className="input" {...s('email')} /></Field></div>
        <div className="grid3">
          <Field label="Event"><select className="select" {...s('event_type_id')}>{events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
          <Field label="Package"><select className="select" {...s('package_id')}>{packages.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.hours}h · {inr(p.price)}</option>)}</select></Field>
          <Field label="Source"><select className="select" {...s('source')}>{['phone', 'whatsapp', 'walk-in', 'instagram', 'referral', 'corporate'].map((x) => <option key={x}>{x}</option>)}</select></Field>
        </div>
        <div className="chips">{addons.map((a) => <button key={a.code} className={'chip' + (f.addons[a.code] ? ' on' : '')} onClick={() => setF({ ...f, addons: { ...f.addons, [a.code]: f.addons[a.code] ? 0 : 1 } })}>{a.name} +{inr(a.price)}</button>)}</div>
        <div className="grid3"><Field label="Date"><input type="date" className="input" {...s('date')} /></Field><Field label="Start time"><input type="time" className="input" step={1800} {...s('start_time')} /></Field>
          <Field label="City"><select className="select" {...s('city_id')}>{live.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>
        <div className="grid3"><Field label="Area"><input className="input" {...s('area')} /></Field><Field label="Pincode"><input className="input" {...s('pincode')} /></Field><Field label="Map link"><input className="input" {...s('map_link')} /></Field></div>
        <Field label="Address"><input className="input" {...s('address')} /></Field>
        <Field label="Notes / brief"><textarea className="textarea" {...s('notes')} /></Field>
        <div className="grid2"><Field label={`Custom total ₹ (blank = ${inr((pkg?.price || 0) + addonTotal)})`}><input className="input" {...s('custom_total')} /></Field>
          <Field label="Partner payout ₹ (blank = standard)"><input className="input" {...s('payout')} /></Field></div>
        <button className="btn lg" onClick={submit}>Create booking</button>
      </div>
    </>
  );
}

export function CalendarView() {
  const nav = useNavigate();
  const [month, setMonth] = useState(istToday().slice(0, 7));
  const first = month + '-01';
  const start = addDays(first, -((new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const { data } = useApi(`/admin/calendar?from=${days[0]}&to=${days[41]}`);
  const byDay = useMemo(() => {
    const m = {}; for (const b of data?.bookings || []) (m[b.date] ||= []).push(b); return m;
  }, [data]);
  const off = useMemo(() => { const m = {}; for (const b of data?.blocks || []) (m[b.date] ||= []).push(b.name); return m; }, [data]);
  const shift = (n) => { const d = new Date(first + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); setMonth(d.toISOString().slice(0, 7)); };
  const today = istToday();
  return (
    <>
      <div className="main-head">
        <h1>{new Date(first + 'T12:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h1>
        <div className="row"><button className="btn light sm icon" onClick={() => shift(-1)} aria-label="Previous month"><I.ChevronLeft size={18} /></button><button className="btn light sm" onClick={() => setMonth(today.slice(0, 7))}>Today</button><button className="btn light sm icon" onClick={() => shift(1)} aria-label="Next month"><I.ChevronRight size={18} /></button></div>
      </div>
      <div className="cal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="h">{d}</div>)}
        {days.map((d) => (
          <div key={d} className={'d' + (d.slice(0, 7) !== month ? ' out' : '') + (d === today ? ' today' : '')}>
            <span>{Number(d.slice(8))}{byDay[d]?.length ? <b style={{ float: 'right', color: 'var(--ink)' }}>{byDay[d].length}</b> : null}</span>
            {(byDay[d] || []).map((b) => (
              <button key={b.code} className={`ev-chip st-${b.status}`} onClick={() => nav(`/admin/bookings/${b.code}`)} title={`${b.event?.name} · ${b.contact_name} · ${b.shooter_name || 'unassigned'}`}>
                {fmtTime(b.start_time).replace(':00', '')} {b.event?.name}{b.shooter_name ? ` · ${b.shooter_name.split(' ')[0]}` : ' · ⚠'}
              </button>
            ))}
            {off[d] && <span className="tiny muted" title={off[d].join(', ')}>{off[d].length} off</span>}
          </div>
        ))}
      </div>
      <div className="row wrapx small mt" style={{ gap: 12 }}>
        {[['confirmed', 'Needs partner'], ['scheduled', 'Scheduled'], ['shooting', 'Shooting'], ['editing', 'Editing'], ['delivered', 'Delivered']].map(([k, l]) => <span key={k} className={`pill st-${k}`}>{l}</span>)}
      </div>
    </>
  );
}
