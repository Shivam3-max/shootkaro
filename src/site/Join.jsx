import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useConfig, api, inr, I } from '../lib.jsx';
import { SiteShell, Footer, Field } from '../ui.jsx';

const SKILLS = ['Photography', 'Videography', 'Reels (phone)', 'Video editing', 'Photo editing', 'Drone (licensed)', 'Live streaming', 'Anchoring / BTS'];
const EXTRAS = ['Gimbal', 'LED lights', 'External mic', 'Tripod', 'Spare batteries', 'Extra SD cards', 'Laptop', 'Drone'];
const LANGS = ['Hindi', 'English', 'Punjabi', 'Haryanvi', 'Urdu', 'Himachali'];

export function Join() {
  const { cities, packages, settings: s } = useConfig();
  const [f, setF] = useState({
    name: '', phone: '', email: '', city_id: cities.find((c) => c.status === 'live')?.id || '', areas: [], skills: [], languages: ['Hindi'],
    experience: '', portfolio: ['', ''], bio: '', has_vehicle: false, agree: false,
    gear: { camera: '', phone: '', lenses: '', extras: [], editing: '' },
  });
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = `Become a creator partner · ${s.brand_name}`; }, [s]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const toggle = (k, v) => set({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const city = cities.find((c) => c.id === Number(f.city_id));
  const pay = packages.map((p) => `${p.hours} hr → ${inr(p.payout)}`).join(' · ');

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/join', { method: 'POST', body: { ...f, portfolio: f.portfolio.filter(Boolean) } }); setDone(true); window.scrollTo(0, 0); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  if (done) return (
    <SiteShell>
      <div className="wrap narrow" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <div style={{ width: 70, height: 70, borderRadius: 22, background: 'var(--green-soft)', color: 'var(--green)', display: 'grid', placeItems: 'center', margin: '0 auto' }}><I.CircleCheck size={34} /></div>
        <h1 style={{ fontSize: 32, fontWeight: 800, marginTop: 18 }}>Application received</h1>
        <p className="muted mt">Our team will review your portfolio and call you within 2–3 working days for a short interview and ID check. You can log in to the partner app anytime to see your status.</p>
        <Link to="/partner" className="btn lg mt-l">Open partner app</Link>
      </div>
    </SiteShell>
  );

  return (
    <SiteShell>
      <section className="hero">
        <div className="wrap">
          <div className="hero-card" style={{ gridTemplateColumns: '1fr' }}>
            <div>
              <div className="pill" style={{ background: '#fff' }}><I.Camera size={14} /> For photographers, videographers & reel creators</div>
              <h1 style={{ marginTop: 16, fontSize: 'clamp(32px,4.6vw,52px)' }}>We bring the bookings.<br /><em>You bring the camera.</em></h1>
              <p className="lead">Shoot birthdays, corporate events, café reels and more near you. You only shoot and upload raw files — our team does the editing.</p>
              <div className="promise mt-l" style={{ color: 'var(--ink)' }}>
                {[[I.IndianRupee, 'Fixed pay per event', pay], [I.CalendarCheck, 'Pick your days', 'Block dates you’re busy. Accept jobs you like.'],
                  [I.Upload, 'No editing needed', `Shoot, then upload raw files on WeTransfer or Drive within ${s.raw_upload_hours} hours.`], [I.Wallet, 'Weekly payouts', 'Straight to your UPI, with a statement for every job.']]
                  .map(([Ic, t, d]) => <div key={t} style={{ background: '#fff' }}><Ic size={20} /><b>{t}</b><p className="small muted">{d}</p></div>)}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="wrap narrow" style={{ padding: '30px 20px' }}>
        <h2 style={{ fontSize: 28, fontWeight: 800 }}>Apply as a creator partner</h2>
        <p className="muted" style={{ marginTop: 4 }}>Takes 3 minutes. Already applied? <Link className="link" to="/partner">Log in</Link></p>
        <form className="stack mt-l" onSubmit={submit}>
          <div className="card pad stack">
            <b>About you</b>
            <div className="grid2">
              <Field label="Full name *"><input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} required /></Field>
              <Field label="Mobile (WhatsApp) *"><input className="input" inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '') })} required /></Field>
              <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></Field>
              <Field label="Experience">
                <select className="select" value={f.experience} onChange={(e) => set({ experience: e.target.value })}>
                  <option value="">Select</option>{['Under 1 year', '1–2 years', '3–5 years', '5+ years'].map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="City *">
                <select className="select" value={f.city_id} onChange={(e) => set({ city_id: Number(e.target.value), areas: [] })}>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status !== 'live' ? ' (launching soon)' : ''}</option>)}
                </select>
              </Field>
              <Field label="Own two-wheeler / car?">
                <div className="chips"><button type="button" className={'chip' + (f.has_vehicle ? ' on' : '')} onClick={() => set({ has_vehicle: true })}>Yes</button>
                  <button type="button" className={'chip' + (!f.has_vehicle ? ' on' : '')} onClick={() => set({ has_vehicle: false })}>No</button></div>
              </Field>
            </div>
            {city?.areas?.length > 0 && <Field label="Areas you can cover"><div className="chips">{city.areas.map((a) => <button type="button" key={a} className={'chip' + (f.areas.includes(a) ? ' on' : '')} onClick={() => toggle('areas', a)}>{a}</button>)}</div></Field>}
            <Field label="Languages"><div className="chips">{LANGS.map((a) => <button type="button" key={a} className={'chip' + (f.languages.includes(a) ? ' on' : '')} onClick={() => toggle('languages', a)}>{a}</button>)}</div></Field>
          </div>

          <div className="card pad stack">
            <b>Skills & gear</b>
            <Field label="What do you shoot?"><div className="chips">{SKILLS.map((a) => <button type="button" key={a} className={'chip' + (f.skills.includes(a) ? ' on' : '')} onClick={() => toggle('skills', a)}>{a}</button>)}</div></Field>
            <div className="grid2">
              <Field label="Camera body"><input className="input" value={f.gear.camera} onChange={(e) => set({ gear: { ...f.gear, camera: e.target.value } })} placeholder="e.g. Sony A7 III" /></Field>
              <Field label="Phone for reels"><input className="input" value={f.gear.phone} onChange={(e) => set({ gear: { ...f.gear, phone: e.target.value } })} placeholder="e.g. iPhone 15 Pro" /></Field>
              <Field label="Lenses"><input className="input" value={f.gear.lenses} onChange={(e) => set({ gear: { ...f.gear, lenses: e.target.value } })} placeholder="e.g. 24-70 f/2.8, 50mm 1.8" /></Field>
              <Field label="Editing software (if any)"><input className="input" value={f.gear.editing} onChange={(e) => set({ gear: { ...f.gear, editing: e.target.value } })} placeholder="e.g. Premiere, Lightroom, CapCut" /></Field>
            </div>
            <Field label="Other gear"><div className="chips">{EXTRAS.map((a) => <button type="button" key={a} className={'chip' + (f.gear.extras.includes(a) ? ' on' : '')}
              onClick={() => set({ gear: { ...f.gear, extras: f.gear.extras.includes(a) ? f.gear.extras.filter((x) => x !== a) : [...f.gear.extras, a] } })}>{a}</button>)}</div></Field>
          </div>

          <div className="card pad stack">
            <b>Your work</b>
            {f.portfolio.map((p, i) => (
              <Field key={i} label={i === 0 ? 'Instagram / portfolio link' : 'Google Drive or YouTube sample'}>
                <input className="input" value={p} onChange={(e) => set({ portfolio: f.portfolio.map((x, j) => (j === i ? e.target.value : x)) })} placeholder="https://" />
              </Field>
            ))}
            <Field label="A line about your style"><textarea className="textarea" value={f.bio} onChange={(e) => set({ bio: e.target.value })} placeholder="What do you love shooting?" /></Field>
          </div>

          <label className="check"><input type="checkbox" checked={f.agree} onChange={(e) => set({ agree: e.target.checked })} />
            <span>I agree to the partner terms: I will reach on time, follow the shot list, upload all raw files within {s.raw_upload_hours} hours, keep client data private, and not contact clients for direct work.</span></label>
          {err && <div className="err">{err}</div>}
          <button className="btn accent lg block" disabled={busy || !f.agree}>{busy ? 'Submitting…' : 'Submit application'}</button>
        </form>
      </div>
      <Footer />
    </SiteShell>
  );
}
