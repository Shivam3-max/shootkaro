// Turns raw videos into fast web reels and adds them to the "Our edits" section.
//
//   1. Drop files into reels-inbox/<weddings|events|corporate|brands>/   (.mp4 .mov .m4v)
//      File name becomes the title: "Haldi at Mohali farmhouse.mp4" → "Haldi at Mohali farmhouse"
//   2. npm run reels
//
// Each video is compressed to 720p H.264 (≈1–3 MB per 30 s), capped at 60 s, with a small poster image.
// The site only downloads a video when it scrolls into view, so 20+ reels do not slow the page.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, insert } from '../server/db.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const INBOX = path.join(ROOT, 'reels-inbox');
const OUT = path.join(ROOT, 'public', 'reels');
const CATS = { weddings: 'Weddings', events: 'Events', corporate: 'Corporate', brands: 'Brands' };
const PALETTE = { Weddings: 'gold', Events: 'sunset', Corporate: 'ocean', Brands: 'mint' };
fs.mkdirSync(OUT, { recursive: true });

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60);
const dur = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim()) || 0;
let added = 0;

for (const [dir, category] of Object.entries(CATS)) {
  const src = path.join(INBOX, dir);
  if (!fs.existsSync(src)) continue;
  for (const file of fs.readdirSync(src).filter((f) => /\.(mp4|mov|m4v|webm)$/i.test(f))) {
    const title = path.parse(file).name.replace(/[_-]+/g, ' ').trim();
    const name = `${dir}-${slug(title)}`;
    const mp4 = path.join(OUT, name + '.mp4'), jpg = path.join(OUT, name + '.jpg');
    const url = `/reels/${name}.mp4`;
    if (db.prepare('SELECT 1 FROM showcase WHERE video_url = ?').get(url)) { console.log('skip (already added):', file); continue; }
    const input = path.join(src, file);
    const seconds = dur(input);
    console.log(`→ ${category}: ${title} (${Math.round(seconds)}s)`);
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', input, '-t', '60',
      '-vf', "scale='if(gt(iw,ih),min(1280,iw),min(720,iw))':-2,fps=30",
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      '-c:a', 'aac', '-b:a', '96k', mp4], { stdio: 'inherit' });
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', String(Math.min(1.5, seconds / 3)), '-i', input, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '5', jpg]);
    const mins = Math.floor(Math.min(seconds, 60) / 60), secs = Math.round(Math.min(seconds, 60) % 60);
    insert('showcase', {
      title, category, event: category, style: '', video_url: url, poster: `/reels/${name}.jpg`,
      duration: `${mins}:${String(secs).padStart(2, '0')}`, palette: PALETTE[category], active: 1,
      sort: 100 + db.prepare('SELECT COUNT(*) n FROM showcase').get().n,
    });
    console.log(`  ✓ ${(fs.statSync(mp4).size / 1048576).toFixed(1)} MB`);
    added++;
  }
}
if (added) {
  // hide the animated placeholder previews once real reels exist
  db.exec(`UPDATE showcase SET active = 0 WHERE video_url IS NULL OR video_url = ''`);
  console.log(`\nAdded ${added} reel(s). Edit titles/descriptions in Admin → Events & pricing → Edit samples.`);
} else console.log('No new videos found in reels-inbox/.');
