import { useEffect, useState } from 'react';
import { Routes, Route, Link, NavLink, useParams, useNavigate } from 'react-router-dom';
import { useApi, api, inr, I, EvIcon, fmtDate, fmtTime, endTime, fmtDT, istToday, addDays, useToast, waLink, telLink, safeUrl, useConfig, STATUS_PILL } from '../lib.jsx';
import { Logo, OtpLogin, Spinner, Empty, Sheet, Field, useLogout } from '../ui.jsx';

export default function Partner() {
  const { data, loading, reload } = useApi('/partner/me');
  const { settings: s } = useConfig();
  useEffect(() => { document.title = `Partner app · ${s.brand_name}`; }, [s]);
  if (loading) return <Spinner />;
  const me = data?.shooter;
  if (!me) return <PartnerLogin onDone={reload} />;
  if (me.status !== 'approved') return <Pending me={me} />;
  return (
    <>
      <Top me={me} />
      <div className="partner-shell">
        <Routes>
          <Route index element={<Jobs me={me} />} />
          <Route path="job/:code" element={<Job me={me} />} />
          <Route path="earnings" element={<Earnings />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="profile" element={<Profile me={me} reload={reload} />} />
        </Routes>
      </div>
      <nav className="tabbar always">
        <NavLink to="/partner" end className={({ isActive }) => (isActive ? 'on' : '')}><I.Briefcase size={22} />Jobs</NavLink>
        <NavLink to="/partner/calendar" className={({ isActive }) => (isActive ? 'on' : '')}><I.CalendarDays size={22} />Availability</NavLink>
        <NavLink to="/partner/earnings" className={({ isActive }) => (isActive ? 'on' : '')}><I.Wallet size={22} />Earnings</NavLink>
        <NavLink to="/partner/profile" className={({ isActive }) => (isActive ? 'on' : '')}><I.UserRound size={22} />Profile</NavLink>
      </nav>
    </>
  );
}

const Top = ({ me }) => (
  <div className="partner-top"><div className="in"><Logo to="/partner" sub="Partner" /><span className="grow" />
    <span className="small" style={{ opacity: .7 }}>{me.name?.split(' ')[0]}{me.ratings ? ` · ★ ${me.rating}` : ''}</span></div></div>
);

function PartnerLogin({ onDone }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--soft)', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div className="partner-top" style={{ background: 'none' }}><div className="in" style={{ padding: 0 }}><Logo to="/" sub="Partner" /></div></div>
        <h1 style={{ fontSize: 32, fontWeight: 800, marginTop: 20 }}>Partner login</h1>
        <p className="muted" style={{ margin: '6px 0 22px' }}>Your jobs, shoot briefs, raw uploads and earnings.</p>
        <div className="card pad"><OtpLogin role="shooter" onDone={onDone} /></div>
        <p className="small center mt muted">New here? <Link to="/join" className="link">Apply as a creator</Link></p>
      </div>
    </div>
  );
}

function Pending({ me }) {
  const logout = useLogout('shooter', '/partner');
  const msg = {
    pending: ['Application under review', 'We’ll call you within 2–3 working days for a short interview and ID check. Keep your portfolio links handy.', I.Hourglass],
    rejected: ['Application not approved', 'Thanks for applying. We are not able to onboard you right now — you can reapply after 3 months with fresh work.', I.CircleX],
    suspended: ['Account paused', 'Your partner account is paused. Please contact the team.', I.CirclePause],
  }[me.status] || ['Status: ' + me.status, '', I.Info];
  const Ic = msg[2];
  return (
    <>
      <Top me={me} />
      <div className="partner-shell" style={{ paddingTop: 40, textAlign: 'center' }}>
        <div style={{ width: 70, height: 70, borderRadius: 22, background: '#f2eee6', display: 'grid', placeItems: 'center', margin: '0 auto' }}><Ic size={32} /></div>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginTop: 18 }}>{msg[0]}</h1>
        <p className="muted mt">{msg[1]}</p>
        <button className="btn light mt-l" onClick={logout}>Log out</button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- jobs
function JobCard({ j, badge }) {
  return (
    <Link to={`/partner/job/${j.code}`} className="jobcard">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <span className="ic" style={{ width: 44, height: 44, borderRadius: 13, background: '#f2eee6', display: 'grid', placeItems: 'center', flex: 'none' }}><EvIcon name={j.event?.icon} /></span>
        <div className="grow">
          <div className="row between"><b>{j.event?.name}</b><b>{inr(j.payout)}</b></div>
          <div className="small muted">{fmtDate(j.date, { weekday: true })} · {fmtTime(j.start_time)}–{endTime(j.start_time, j.total_hours)} · {j.total_hours} hrs</div>
          <div className="small muted">{j.area || j.city?.name}{j.city ? `, ${j.city.name}` : ''}</div>
          <div className="row mt" style={{ marginTop: 8, gap: 6 }}>{badge || STATUS_PILL(j.status, j.status_label)}{j.addons?.some((a) => a.code === 'drone') && <span className="pill">Drone</span>}{j.addons?.some((a) => a.code === 'second_shooter') && <span className="pill">2 creators</span>}</div>
        </div>
      </div>
    </Link>
  );
}

function Jobs({ me }) {
  const { data, loading } = useApi('/partner/jobs');
  if (loading && !data) return <Spinner />;
  const today = istToday();
  const t = (data?.upcoming || []).filter((j) => j.date === today);
  const up = (data?.upcoming || []).filter((j) => j.date !== today);
  const Sec = ({ title, list, badge, hint }) => list.length > 0 && (
    <div className="mt-l"><div className="row between" style={{ marginBottom: 10 }}><h3 style={{ fontSize: 18 }}>{title}</h3>{hint && <span className="tiny muted">{hint}</span>}</div>
      <div className="col">{list.map((j) => <JobCard key={j.code} j={j} badge={badge} />)}</div></div>
  );
  const nothing = !['offers', 'upcoming', 'pending_upload', 'open'].some((k) => data?.[k]?.length);
  return (
    <>
      <div style={{ paddingTop: 22 }}><h1 style={{ fontSize: 26, fontWeight: 800 }}>Hi {me.name?.split(' ')[0]} 👋</h1>
        <p className="muted small">{t.length ? `You have ${t.length} shoot${t.length > 1 ? 's' : ''} today.` : 'No shoots today.'}</p></div>
      <Sec title="Upload raw files" list={data.pending_upload} badge={<span className="pill red">Raw upload pending</span>} />
      <Sec title="New job offers" list={data.offers} badge={<span className="pill accent">Accept or decline</span>} />
      <Sec title="Today" list={t} />
      <Sec title="Upcoming" list={up} />
      <Sec title="Open jobs near you" list={data.open} badge={<span className="pill green">Available — tap to pick</span>} hint="First come, first served" />
      {nothing && <div className="card mt-l"><Empty icon={I.CalendarCheck} title="No jobs right now">New jobs in {me.city} show up here. Keep your availability updated.</Empty></div>}
      <Sec title="Completed" list={(data.past || []).slice(0, 10)} />
    </>
  );
}

function Job({ me }) {
  const { code } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { settings: s } = useConfig();
  const { data, loading, setData } = useApi(`/partner/jobs/${code}`);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [otp, setOtp] = useState('');
  const [extra, setExtra] = useState(0);
  const [raw, setRaw] = useState({ links: [''], files: '', note: '' });
  const [checks, setChecks] = useState(() => JSON.parse(localStorage.getItem('sk_chk_' + code) || '{}'));
  const [tick, setTick] = useState(0);
  const j = data?.job;
  useEffect(() => { localStorage.setItem('sk_chk_' + code, JSON.stringify(checks)); }, [checks]);
  useEffect(() => { if (j?.status !== 'shooting') return; const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, [j?.status]);
  if (loading && !j) return <Spinner />;
  if (!j) return <Empty title="Job not found"><Link className="link" to="/partner">Back to jobs</Link></Empty>;

  const act = async (action, body = {}, msg) => {
    setBusy(true);
    try { const r = await api(`/partner/jobs/${code}/${action}`, { method: 'POST', body }); setData({ job: r.job }); setSheet(null); if (msg) toast(msg); if (action === 'decline') nav('/partner'); }
    catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const started = j.shoot_started_at ? Math.round((Date.now() - new Date(j.shoot_started_at).getTime()) / 60000) : 0;
  const CHECK = ['Batteries charged (+ spares)', 'Memory cards formatted', 'Lens cleaned', 'Gimbal / phone charged', 'Reached 15 min early', 'Read the brief & must-capture list'];

  return (
    <div style={{ paddingTop: 14 }}>
      <Link to="/partner" className="btn ghost sm" style={{ marginLeft: -10 }}><I.ArrowLeft size={18} /> Jobs</Link>
      <div className="row between mt" style={{ alignItems: 'flex-start' }}>
        <div><div className="tiny muted">{j.code}</div><h1 style={{ fontSize: 26, fontWeight: 800 }}>{j.event?.name}</h1>
          <div className="muted">{fmtDate(j.date, { weekday: true })} · {fmtTime(j.start_time)} – {endTime(j.start_time, j.total_hours)}</div></div>
        <div style={{ textAlign: 'right' }}><div className="tiny muted">You earn</div><div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 26 }}>{inr(j.payout)}</div></div>
      </div>

      {/* Primary action */}
      <div className="card pad mt">
        {j.offer && <><b>New job offer</b><p className="small muted" style={{ margin: '4px 0 12px' }}>Accept to see the full address and client contact.</p>
          <div className="row"><button className="btn light grow" disabled={busy} onClick={() => setSheet('decline')}>Decline</button><button className="btn green grow" disabled={busy} onClick={() => act('accept', {}, 'Job accepted')}>Accept job</button></div></>}
        {!j.mine && j.status === 'confirmed' && <><b>Open job</b><p className="small muted" style={{ margin: '4px 0 12px' }}>Pick it up if you’re free. Address and contact unlock after you take it.</p>
          <button className="btn green big-action" disabled={busy} onClick={() => act('claim', {}, 'Job is yours!')}>Take this job</button></>}
        {j.status === 'scheduled' && <><b>Scheduled</b><p className="small muted" style={{ margin: '4px 0 12px' }}>On the day, tap “Start trip” when you leave so the client knows you’re coming.</p>
          <div className="row"><button className="btn light grow" disabled={busy} onClick={() => act('en_route', {}, 'Client notified')}><I.Navigation size={17} /> Start trip</button>
            <button className="btn grow" onClick={() => setSheet('start')}>Enter start code</button></div></>}
        {j.status === 'en_route' && <><b>On the way</b><p className="small muted" style={{ margin: '4px 0 12px' }}>When you arrive, ask the client for the 4-digit start code in their booking.</p>
          <button className="btn accent big-action" onClick={() => setSheet('start')}>I’ve arrived — enter start code</button></>}
        {j.status === 'shooting' && <><div className="row"><span className="rec" /><b>Shooting · {Math.floor(started / 60)}h {started % 60}m</b><span className="tiny muted" data-t={tick}>booked {j.total_hours} hrs</span></div>
          <button className="btn big-action mt" onClick={() => setSheet('end')}>End shoot</button></>}
        {['editing', 'revision', 'delivered', 'completed'].includes(j.status) && j.mine && (
          <>
            <b>{j.raw_links.length ? 'Raw files uploaded' : 'Upload raw files'}</b>
            {!j.raw_links.length && <p className="small muted" style={{ margin: '4px 0 12px' }}>Upload ALL photos & clips to WeTransfer or Google Drive (anyone with link can view) and paste the link within {s.raw_upload_hours} hours.</p>}
            {j.raw_links.map((r, i) => <a key={i} href={safeUrl(r.url)} target="_blank" rel="noreferrer" className="bk mt" style={{ padding: 12 }}><I.CloudUpload size={18} /><div className="grow"><b className="small">{r.host}</b><div className="tiny muted">{fmtDT(r.at)}{r.files ? ` · ${r.files} files` : ''}</div></div><I.ExternalLink size={15} /></a>)}
            <button className={'btn mt ' + (j.raw_links.length ? 'light sm' : 'accent big-action')} onClick={() => setSheet('raw')}>{j.raw_links.length ? 'Add another link' : 'Paste upload link'}</button>
          </>
        )}
      </div>

      {(j.address || j.contact_phone) && (
        <div className="card pad mt">
          <b>Venue & contact</b>
          <p className="mt" style={{ marginTop: 6 }}>{j.address}{j.area ? `, ${j.area}` : ''}, {j.city?.name} {j.pincode}</p>
          <div className="row wrapx mt">
            <a className="btn light sm" href={safeUrl(j.map_link) || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${j.address} ${j.area || ''} ${j.city?.name || ''} ${j.pincode || ''}`)}`} target="_blank" rel="noreferrer"><I.MapPin size={15} /> Directions</a>
            {j.contact_phone && <><a className="btn light sm" href={telLink(j.contact_phone)}><I.Phone size={15} /> {j.contact_name}</a>
              <a className="btn light sm" href={waLink(j.contact_phone, `Hi ${j.contact_name}, I'm ${me.name}, your ${s.brand_name} creator for ${fmtDate(j.date)}.`)} target="_blank" rel="noreferrer"><I.MessageCircle size={15} /> WhatsApp</a></>}
          </div>
        </div>
      )}
      {!j.address && <div className="card pad mt"><b>Location</b><p className="muted">{j.area}, {j.city?.name} {j.pincode}</p></div>}

      <div className="card pad mt">
        <b>Shoot brief</b>
        <dl className="kv mt">
          <dt>Package</dt><dd>{j.package?.name} · {j.total_hours} hrs</dd>
          {j.addons?.length > 0 && <><dt>Add-ons</dt><dd>{j.addons.map((a) => a.name).join(', ')}</dd></>}
          {j.occasion_for && <><dt>Occasion</dt><dd>{j.occasion_for}</dd></>}
          {j.guests && <><dt>Guests</dt><dd>{j.guests}</dd></>}
          {j.style && <><dt>Style</dt><dd>{j.style}</dd></>}
          {j.music && <><dt>Music</dt><dd>{j.music}</dd></>}
          {j.must_capture && <><dt>Must capture</dt><dd style={{ fontWeight: 700 }}>{j.must_capture}</dd></>}
          {j.reference_link && <><dt>Reference</dt><dd><a className="link" href={safeUrl(j.reference_link)} target="_blank" rel="noreferrer">Open</a></dd></>}
          {j.notes && <><dt>Notes</dt><dd>{j.notes}</dd></>}
          <dt>Client gets</dt><dd>{j.package?.deliverables?.join(' · ')}</dd>
        </dl>
      </div>
      {j.event?.shotlist?.length > 0 && (
        <div className="card pad mt"><b>Shot list for {j.event.name.toLowerCase()}</b>
          <ul style={{ margin: '10px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }} className="small">{j.event.shotlist.map((x) => <li key={x}>{x}</li>)}
            <li>Shoot vertical (9:16) clips for reels + horizontal for the film</li></ul></div>
      )}
      {j.mine && ['scheduled', 'en_route'].includes(j.status) && (
        <div className="card pad mt"><b>Before you leave</b>
          <div className="col mt">{CHECK.map((c) => <label key={c} className="check"><input type="checkbox" checked={Boolean(checks[c])} onChange={(e) => setChecks({ ...checks, [c]: e.target.checked })} />{c}</label>)}</div></div>
      )}

      <Sheet open={sheet === 'start'} onClose={() => setSheet(null)} title="Enter start code">
        <p className="small muted">Ask the client for the 4-digit code shown in their booking.</p>
        <input className="input otp mt" inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} autoFocus />
        <button className="btn accent block lg mt" disabled={busy || otp.length !== 4} onClick={() => act('start', { otp }, 'Shoot started')}>Start shoot</button>
      </Sheet>
      <Sheet open={sheet === 'end'} onClose={() => setSheet(null)} title="End shoot">
        <p className="small muted">Did the client ask you to stay longer? Extra hours are billed to the client and added to your payout.</p>
        <div className="chips mt">{[0, 1, 2, 3].map((n) => <button key={n} className={'chip' + (extra === n ? ' on' : '')} onClick={() => setExtra(n)}>{n ? `+${n} hr` : 'No extra time'}</button>)}</div>
        <button className="btn block lg mt" disabled={busy} onClick={() => act('end', { extra_hours: extra }, 'Shoot completed — now upload raw files')}>Confirm end of shoot</button>
      </Sheet>
      <Sheet open={sheet === 'raw'} onClose={() => setSheet(null)} title="Raw files link">
        <div className="col" style={{ gap: 12 }}>
          {raw.links.map((l, i) => <input key={i} className="input" placeholder="https://we.tl/… or https://drive.google.com/…" value={l} onChange={(e) => setRaw({ ...raw, links: raw.links.map((x, k) => (k === i ? e.target.value.trim() : x)) })} />)}
          <button className="btn ghost sm" onClick={() => setRaw({ ...raw, links: [...raw.links, ''] })}>+ Add another link</button>
          <div className="grid2"><Field label="No. of files (approx)"><input className="input" value={raw.files} onChange={(e) => setRaw({ ...raw, files: e.target.value })} /></Field>
            <Field label="Note for editor"><input className="input" value={raw.note} onChange={(e) => setRaw({ ...raw, note: e.target.value })} placeholder="Best clips are…" /></Field></div>
          <button className="btn accent block lg" disabled={busy || !raw.links.some(Boolean)} onClick={() => act('raw', { links: raw.links.filter(Boolean), files: raw.files, note: raw.note }, 'Uploaded — thank you!')}>Submit</button>
        </div>
      </Sheet>
      <DeclineSheet open={sheet === 'decline'} onClose={() => setSheet(null)} onSubmit={(reason) => act('decline', { reason }, 'Offer declined')} />
    </div>
  );
}
function DeclineSheet({ open, onClose, onSubmit }) {
  const [r, setR] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Decline this job?">
      <div className="chips">{['Not available', 'Too far', 'Health issue', 'Gear not available'].map((x) => <button key={x} className={'chip' + (r === x ? ' on' : '')} onClick={() => setR(x)}>{x}</button>)}</div>
      <button className="btn block lg mt" disabled={!r} onClick={() => onSubmit(r)}>Decline</button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- earnings / calendar / profile
function Earnings() {
  const { data, loading } = useApi('/partner/earnings');
  if (loading && !data) return <Spinner />;
  return (
    <div style={{ paddingTop: 22 }}>
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>Earnings</h1>
      <div className="kpis mt">
        <div className="kpi"><span>To be paid</span><b>{inr(data.pending)}</b></div>
        <div className="kpi"><span>This month</span><b>{inr(data.this_month)}</b></div>
        <div className="kpi"><span>Paid so far</span><b>{inr(data.paid)}</b></div>
      </div>
      <p className="tiny muted mt">Payouts go to your UPI every week for completed jobs with raw files uploaded.</p>
      <h3 className="mt-l" style={{ fontSize: 18, marginBottom: 10 }}>Jobs</h3>
      {!data.jobs.length ? <div className="card"><Empty icon={I.Wallet} title="No completed jobs yet" /></div> : (
        <div className="tbl-wrap"><table className="tbl"><tbody>
          {data.jobs.map((j) => <tr key={j.code}><td><b>{j.event}</b><div className="tiny muted">{fmtDate(j.date)} · {j.code}{!j.raw ? ' · raw pending' : ''}</div></td>
            <td className="num"><b>{inr(j.payout)}</b><div>{j.payout_status === 'paid' ? <span className="pill green">Paid</span> : <span className="pill amber">Due</span>}</div></td></tr>)}
        </tbody></table></div>
      )}
      {data.payouts.length > 0 && <>
        <h3 className="mt-l" style={{ fontSize: 18, marginBottom: 10 }}>Payouts</h3>
        <div className="tbl-wrap"><table className="tbl"><tbody>
          {data.payouts.map((p) => <tr key={p.id}><td>{fmtDT(p.paid_at)}<div className="tiny muted">{p.booking_ids.length} jobs{p.ref ? ` · Ref ${p.ref}` : ''}</div></td><td className="num"><b>{inr(p.amount)}</b></td></tr>)}
        </tbody></table></div></>}
    </div>
  );
}

function Calendar() {
  const toast = useToast();
  const { data, reload } = useApi('/partner/blocks');
  const jobs = useApi('/partner/jobs');
  const blocked = new Set((data?.blocks || []).map((b) => b.date));
  const jobDates = new Set([...(jobs.data?.upcoming || []), ...(jobs.data?.offers || [])].map((j) => j.date));
  const days = Array.from({ length: 56 }, (_, i) => addDays(istToday(), i));
  const lead = (new Date(days[0] + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const toggle = async (d) => {
    try {
      if (blocked.has(d)) await api(`/partner/blocks/${d}`, { method: 'DELETE' });
      else await api('/partner/blocks', { method: 'POST', body: { date: d } });
      reload();
    } catch (x) { toast(x.message, true); }
  };
  return (
    <div style={{ paddingTop: 22 }}>
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>Availability</h1>
      <p className="muted small">Tap a date to mark yourself <b>unavailable</b>. You won’t get jobs on blocked days.</p>
      <div className="row small mt" style={{ gap: 14 }}><span className="row gap-s"><i style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--ink)' }} /> Blocked</span>
        <span className="row gap-s"><i style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--blue-soft)', border: '1px solid var(--blue)' }} /> Job</span></div>
      <div className="cal mt">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="h">{d}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={'x' + i} className="d out" style={{ minHeight: 56 }} />)}
        {days.map((d) => {
          const b = blocked.has(d), j = jobDates.has(d);
          return (
            <button key={d} className="d" onClick={() => toggle(d)} style={{ minHeight: 56, alignItems: 'center', justifyContent: 'center', background: b ? 'var(--ink)' : j ? 'var(--blue-soft)' : '#fff', color: b ? '#fff' : j ? 'var(--blue)' : 'inherit' }}>
              <b style={{ fontSize: 15 }}>{Number(d.slice(8))}</b>
              <span className="tiny" style={{ opacity: .7 }}>{d.slice(8) === '01' || d === days[0] ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { month: 'short' }) : b ? 'off' : j ? 'job' : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Profile({ me, reload }) {
  const toast = useToast();
  const logout = useLogout('shooter', '/partner');
  const [f, setF] = useState({ upi: me.upi || '', email: me.email || '', bio: me.bio || '', camera: me.gear?.camera || '', phone: me.gear?.phone || '', lenses: me.gear?.lenses || '' });
  const save = async () => {
    try { await api('/partner/me', { method: 'PATCH', body: { upi: f.upi, email: f.email, bio: f.bio, gear: { camera: f.camera, phone: f.phone, lenses: f.lenses } } }); toast('Saved'); reload(); }
    catch (x) { toast(x.message, true); }
  };
  const s = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  return (
    <div style={{ paddingTop: 22 }} className="stack">
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>Profile</h1>
      <div className="card pad">
        <div className="row"><div style={{ width: 52, height: 52, borderRadius: 16, background: 'var(--ink)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 20 }}>{me.name?.[0]}</div>
          <div><b style={{ fontSize: 17 }}>{me.name}</b><div className="small muted">+91 {me.phone} · {me.city}</div>
            <div className="small">{me.ratings ? `★ ${me.rating} from ${me.ratings} ratings` : 'No ratings yet'}</div></div></div>
      </div>
      <div className="card pad stack">
        <Field label="UPI ID for payouts" hint="e.g. name@okhdfcbank"><input className="input" {...s('upi')} /></Field>
        <Field label="Email"><input className="input" {...s('email')} /></Field>
        <div className="grid2"><Field label="Camera"><input className="input" {...s('camera')} /></Field><Field label="Phone"><input className="input" {...s('phone')} /></Field></div>
        <Field label="Lenses"><input className="input" {...s('lenses')} /></Field>
        <Field label="Bio"><textarea className="textarea" {...s('bio')} /></Field>
        <button className="btn" onClick={save}>Save profile</button>
      </div>
      <div className="card pad">
        <b>Partner rules</b>
        <ul className="small muted" style={{ paddingLeft: 18, margin: '8px 0 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <li>Reach 15 minutes early, dressed neat (black / dark tee preferred).</li>
          <li>Start only after entering the client’s start code.</li>
          <li>Shoot both vertical (reels) and horizontal (film).</li>
          <li>Upload every raw file within 2 hours of ending the shoot. Delete client files from your devices after we confirm receipt.</li>
          <li>Never share client contacts or take direct bookings from our clients.</li>
        </ul>
      </div>
      <button className="btn light" onClick={logout}><I.LogOut size={16} /> Log out</button>
    </div>
  );
}
