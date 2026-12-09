import { useEffect, useRef, useState } from 'react';
import { useConfig, I, safeUrl } from '../lib.jsx';
import { Sheet } from '../ui.jsx';

const PALETTES = {
  sunset: ['#ff4f1f', '#ff9a3c', '#6b1d5c'],
  gold: ['#c99a4b', '#3b2a1a', '#f3dfb5'],
  ocean: ['#1f4bd6', '#0e1a3a', '#59c3ff'],
  mint: ['#13a26b', '#0c2b22', '#c8f5df'],
  rose: ['#e8577d', '#3d1426', '#ffd0dc'],
  violet: ['#7a3cf0', '#160b33', '#ff7ad9'],
};
const CAPS = {
  sunset: ['PARTY MODE', 'ON 🔥'], gold: ['forever', 'starts here'], ocean: ['SUMMIT', '2026'],
  mint: ['NEW MENU', 'DROP'], rose: ['haldi', 'diaries'], violet: ['she turned', 'FIVE ✨'],
};
export const isVideo = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || '');
export const CATS = ['Weddings', 'Events', 'Corporate', 'Brands'];

/**
 * Lazy video: nothing downloads until the card is near the screen (only the small poster image),
 * plays muted while visible, pauses when scrolled away.
 */
function LazyVideo({ src, poster }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setNear(true); el.play?.().catch(() => {}); } else el.pause?.();
    }, { rootMargin: '150px', threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <video ref={ref} src={near ? src : undefined} poster={poster || undefined} muted loop playsInline preload="none" />;
}

/** A phone-framed reel. Real MP4 when set, otherwise an animated style preview. */
export function Reel({ item, big, active = 0 }) {
  const [a, b, c] = PALETTES[item.palette] || PALETTES.sunset;
  const cap = CAPS[item.palette] || [item.title, ''];
  const real = isVideo(item.video_url);
  return (
    <div className="phone">
      {real ? <LazyVideo src={item.video_url} poster={item.poster} /> : (
        <div className="scene" style={{ background: b }}>
          <div className="layer" style={{ background: `radial-gradient(60% 50% at 30% 30%, ${a}, transparent 70%), radial-gradient(50% 40% at 80% 75%, ${c}55, transparent 70%), linear-gradient(160deg, ${b}, ${a}33)` }} />
          <div className="orb" style={{ width: 90, height: 90, left: '58%', top: '18%', background: `${c}aa` }} />
          <div className="orb" style={{ width: 54, height: 54, left: '14%', top: '64%', background: `${a}cc`, animationDelay: '-2s' }} />
          {item.palette === 'gold' && <><div className="lb" style={{ top: 0 }} /><div className="lb" style={{ bottom: 0 }} /></>}
          {['sunset', 'violet', 'mint'].includes(item.palette) && <div className="cut" />}
          <div className="grain" />
          <div className="cap" style={{ fontSize: big ? 30 : 22 }}>{cap[0]}<br />{cap[1]}</div>
        </div>
      )}
      <div className="ui">
        <div className="bars">{[0, 1, 2].map((i) => <i key={i} className={i === active ? 'on' : ''} />)}</div>
        <div>
          <div className="tiny" style={{ opacity: .85, fontWeight: 600 }}>{item.event}</div>
          <div style={{ fontWeight: 700, fontSize: big ? 15 : 13.5, lineHeight: 1.25 }}>{item.title}</div>
        </div>
      </div>
      {real && <span className="play-badge"><I.Volume2 size={14} /></span>}
    </div>
  );
}

export function ReelRow({ items, onOpen }) {
  return (
    <div className="reels">
      {items.map((it) => (
        <button key={it.id} className="reel" onClick={() => onOpen?.(it)} style={{ textAlign: 'left' }}>
          <Reel item={it} />
          <div className="reel-meta"><b>{it.title}</b><span>{it.style}</span></div>
        </button>
      ))}
    </div>
  );
}

/** Full-screen player with sound. */
function Viewer({ item, onClose }) {
  if (!item) return null;
  const real = isVideo(item.video_url);
  return (
    <Sheet open onClose={onClose} title={item.title}>
      {real ? (
        <video src={item.video_url} poster={item.poster || undefined} controls autoPlay playsInline style={{ width: '100%', maxHeight: '70vh', borderRadius: 16, background: '#000' }} />
      ) : (
        <div style={{ maxWidth: 260, margin: '0 auto' }}><Reel item={item} big /></div>
      )}
      <p className="small muted mt">{item.style}{item.event ? ` · ${item.event}` : ''}</p>
      {item.video_url && !real && <a className="link small" href={safeUrl(item.video_url)} target="_blank" rel="noreferrer">Watch on Instagram / YouTube →</a>}
    </Sheet>
  );
}

/** “Our edits” strip with category filter — used across the site. */
export function EditsStrip({ title = 'The kind of edits you’ll get', sub = 'Tap any reel to watch with sound.', prefer, compact }) {
  const { showcase } = useConfig();
  const present = CATS.filter((c) => showcase.some((s) => s.category === c));
  const [cat, setCat] = useState(prefer && present.includes(prefer) ? prefer : 'All');
  const [open, setOpen] = useState(null);
  if (!showcase.length) return null;
  const items = cat === 'All' ? showcase : showcase.filter((s) => s.category === cat);
  return (
    <div className={compact ? '' : 'edits'}>
      <div className="section-head" style={{ marginBottom: 14 }}>
        <div>{!compact && <div className="eyebrow">Our edits</div>}<h2 style={compact ? { fontSize: 22 } : undefined}>{title}</h2>{sub && <p>{sub}</p>}</div>
      </div>
      {present.length > 1 && (
        <div className="chips" style={{ marginBottom: 14 }}>
          {['All', ...present].map((c) => <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      <ReelRow items={items} onOpen={setOpen} />
      <Viewer item={open} onClose={() => setOpen(null)} />
    </div>
  );
}
