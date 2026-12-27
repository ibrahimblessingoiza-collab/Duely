// Content-calendar import: reads .xlsx/.xls/.csv (or pasted cells), finds the header row,
// guesses which column is which, parses messy dates and tags each row's format.

import * as XLSX from '@e965/xlsx';
import { toKey, todayKey } from './logic';

export const FIELDS = [
  ['date', 'Post date'],
  ['title', 'Topic / title'],
  ['format', 'Format'],
  ['platform', 'Platform'],
  ['copy', 'On-design copy'],
  ['caption', 'Caption'],
  ['designNotes', 'Design notes / guide'],
  ['link', 'Reference link'],
  ['client', 'Client / brand'],
  ['time', 'Post time'],
];

const KEYS = {
  date: /\b(date|day|post(ing)? ?date|publish|schedule|go.?live|when)\b/i,
  title: /\b(topic|title|theme|idea|content( idea| title)?|subject|headline idea|pillar|post( idea)?|concept|description)\b/i,
  format: /\b(format|type|content type|post type|media|asset|deliverable|creative type)\b/i,
  platform: /\b(platform|channel|network|social|where)\b/i,
  copy: /\b(copy|on.?design|text on|design text|graphic text|slide text|headline|overlay|visual text|creative copy)\b/i,
  caption: /\b(caption|post copy|description copy|body)\b/i,
  designNotes: /\b(design|visual|brief|direction|note|notes|instruction|guide|art direction|creative direction|style|reference|comment)\b/i,
  link: /\b(link|url|reference link|inspo|inspiration)\b/i,
  client: /\b(client|brand|account|company)\b/i,
  time: /\b(time|hour)\b/i,
};

const PLATFORM_RX = /(instagram|\big\b|tiktok|linkedin|facebook|\bfb\b|twitter|\bx\b|youtube|\byt\b|pinterest|threads|snapchat|whatsapp)/i;

export function readWorkbook(arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  return wb.SheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false }),
  })).filter((s) => s.rows.length);
}

export function readPasted(text) {
  const rows = text.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => l.split('\t'));
  return [{ name: 'Pasted', rows }];
}

const cellText = (v) => (v instanceof Date ? toKey(v) : String(v ?? '').trim());

// Header row = the row (in the first 15) whose cells best match known header words.
export function findHeaderRow(rows) {
  let best = 0, bestScore = -1;
  rows.slice(0, 15).forEach((r, i) => {
    const cells = r.map(cellText);
    const filled = cells.filter(Boolean).length;
    if (filled < 2) return;
    const score = cells.reduce((s, c) => s + (c.length < 40 && Object.values(KEYS).some((rx) => rx.test(c)) ? 2 : 0), 0) - (cells.some((c) => parseDate(c)) ? 3 : 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

// Does this tab look like a calendar (dates in many rows) or a brand guide / notes tab?
export function looksLikeCalendar(rows) {
  const dated = rows.slice(0, 60).filter((r) => r.some((c) => parseDate(c))).length;
  return dated >= 2;
}

export function guessMapping(headers, rows, dateOrder) {
  const map = Object.fromEntries(FIELDS.map(([k]) => [k, null]));
  const used = new Set();
  const order = ['date', 'format', 'platform', 'caption', 'copy', 'link', 'client', 'time', 'title', 'designNotes'];
  order.forEach((f) => {
    const idx = headers.findIndex((h, i) => !used.has(i) && KEYS[f].test(h));
    if (idx >= 0) { map[f] = idx; used.add(idx); }
  });
  // Content sniffing for anything still missing.
  const cols = headers.map((_, i) => rows.slice(0, 40).map((r) => r[i]).filter((v) => cellText(v)));
  const pick = (f, test) => {
    if (map[f] !== null) return;
    const i = cols.findIndex((vals, ci) => !used.has(ci) && vals.length && vals.filter(test).length / vals.length > 0.6);
    if (i >= 0) { map[f] = i; used.add(i); }
  };
  pick('date', (v) => !!parseDate(v, dateOrder));
  pick('platform', (v) => PLATFORM_RX.test(cellText(v)) && cellText(v).length < 30);
  pick('format', (v) => !!detectFormat(cellText(v)).fmt && cellText(v).length < 30);
  pick('link', (v) => /^https?:\/\//i.test(cellText(v)));
  if (map.title === null) {
    // longest-ish short text column
    const i = cols.findIndex((vals, ci) => !used.has(ci) && vals.length && vals.every((v) => cellText(v).length < 120));
    if (i >= 0) { map.title = i; used.add(i); }
  }
  return map;
}

/* ---------- dates ---------- */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function parseDate(v, order = 'DMY', fallbackMonth) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return toKey(new Date(v.getFullYear(), v.getMonth(), v.getDate()));
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { // Excel serial
      const d = XLSX.SSF.parse_date_code(v);
      return d ? toKey(new Date(d.y, d.m - 1, d.d)) : null;
    }
    if (v >= 1 && v <= 31 && fallbackMonth) return dayInMonth(v, fallbackMonth);
    return null;
  }
  const s = String(v).trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ');
  if (!s || s.length > 40) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return safe(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += 2000;
    if (a > 12) return safe(y, b, a);
    if (b > 12) return safe(y, a, b);
    return order === 'MDY' ? safe(y, a, b) : safe(y, b, a);
  }
  // "3 dec", "dec 3", "monday 3 december 2026", "3-dec"
  const mi = MONTHS.findIndex((mo) => new RegExp(`\\b${mo}[a-z]*\\b`).test(s) || new RegExp(`\\d${mo}`).test(s) || s.includes('-' + mo));
  if (mi >= 0) {
    const day = (s.match(/\b(\d{1,2})\b/) || [])[1];
    const year = (s.match(/\b(20\d{2})\b/) || [])[1];
    if (day) return safe(year ? +year : inferYear(mi), mi + 1, +day);
  }
  // bare day number like "3" or "Day 3" with a chosen month
  m = s.match(/^(day\s*)?(\d{1,2})$/);
  if (m && fallbackMonth) return dayInMonth(+m[2], fallbackMonth);
  return null;
}
function safe(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  return dt.getMonth() === mo - 1 ? toKey(dt) : null;
}
function inferYear(monthIdx) {
  const now = new Date();
  // calendars are usually for this month or upcoming months
  return monthIdx < now.getMonth() - 2 ? now.getFullYear() + 1 : now.getFullYear();
}
function dayInMonth(day, ym) { const [y, mo] = ym.split('-').map(Number); return safe(y, mo, day); }
export const defaultMonth = () => { const t = todayKey(); return t.slice(0, 7); };

/* ---------- format detection ---------- */
export function detectFormat(...texts) {
  const s = texts.map(cellText).join(' ').toLowerCase();
  if (!s.trim()) return { fmt: null, sure: false };
  if (/(carousel|slides?\b|swipe|album|multi.?(image|post)|\d+\s*(frames|cards|pages)\b|thread of images|photo dump)/.test(s)) return { fmt: 'carousel', sure: true };
  if (/(reel|video|motion|animat|\bgif\b|mp4|short\b|shorts|clip|tiktok video|b-roll|voice.?over|ugc|talking head|youtube|live\b)/.test(s)) return { fmt: 'motion', sure: true };
  if (/(static|single|image|graphic|flyer|poster|banner|quote card|card|infographic|photo|still|carousel cover|story frame|post design|design)/.test(s)) return { fmt: 'single', sure: true };
  if (/tiktok/.test(s)) return { fmt: 'motion', sure: false };
  return { fmt: null, sure: false };
}

const normPlatform = (v) => {
  const s = cellText(v).toLowerCase();
  if (!s) return '';
  if (/insta|\big\b/.test(s)) return 'Instagram';
  if (/tiktok/.test(s)) return 'TikTok';
  if (/linked/.test(s)) return 'LinkedIn';
  if (/face|\bfb\b/.test(s)) return 'Facebook';
  if (/twitter|\bx\b/.test(s)) return 'X';
  if (/you|\byt\b/.test(s)) return 'YouTube';
  if (/pin/.test(s)) return 'Pinterest';
  return cellText(v).slice(0, 20);
};

// Build preview rows. Unmapped non-empty columns are kept in "extra" so nothing is lost.
export function buildRows(rows, headerIdx, map, { dateOrder = 'DMY', month, keepExtra = true } = {}) {
  const headers = (rows[headerIdx] || []).map(cellText);
  const mappedIdx = new Set(Object.values(map).filter((v) => v !== null));
  let lastDate = null;
  return rows.slice(headerIdx + 1).map((r, i) => {
    const get = (f) => (map[f] === null || map[f] === undefined ? '' : r[map[f]]);
    const rawDate = get('date');
    let date = parseDate(rawDate, dateOrder, month);
    // merged date cells: rows under a date with an empty date cell inherit it
    if (!date && !cellText(rawDate) && lastDate) date = lastDate;
    if (date) lastDate = date;
    const title = cellText(get('title'));
    const copy = cellText(get('copy'));
    const caption = cellText(get('caption'));
    const designNotes = cellText(get('designNotes'));
    const det = detectFormat(get('format'));
    const det2 = det.fmt ? det : detectFormat(get('format'), title, copy, designNotes, get('platform'));
    const extra = keepExtra ? headers.map((h, ci) => (!mappedIdx.has(ci) && cellText(r[ci]) ? `${h || 'Column ' + (ci + 1)}: ${cellText(r[ci])}` : null)).filter(Boolean) : [];
    const empty = !title && !copy && !caption && !designNotes;
    const name = title || copy.split(/[.\n]/)[0].slice(0, 70) || caption.split(/[.\n]/)[0].slice(0, 70) || 'Untitled post';
    return {
      rowNo: headerIdx + i + 2,
      include: !!date && !empty,
      date, rawDate: cellText(rawDate),
      title: name, copy, caption, designNotes,
      platform: normPlatform(get('platform')),
      format: det2.fmt || 'single', formatSure: !!det2.fmt && det2.sure, formatRaw: cellText(get('format')),
      link: cellText(get('link')), clientName: cellText(get('client')), time: cellText(get('time')),
      extra, empty,
    };
  }).filter((x) => !x.empty || x.date);
}

export function sheetAsText(rows) {
  return rows.map((r) => r.map(cellText).filter(Boolean).join(' | ')).filter(Boolean).join('\n');
}

// A deliberately messy sample calendar, for trying the importer.
export function sampleWorkbook() {
  const y = new Date().getFullYear(), m = new Date().getMonth();
  const d = (day) => new Date(y, m + 1, day);
  const aoa = [
    ['BLOOM SKINCARE - CONTENT CALENDAR', '', '', '', '', '', ''],
    ['Prepared by Tolu (SMM)', '', '', '', '', '', ''],
    [],
    ['Date', 'Platform', 'Content Type', 'Topic', 'Text on design', 'Caption', 'Notes for designer'],
    [d(2), 'IG', 'Static', 'New year skin goals', 'Glow into 2027', 'New year, same you, better skin...', 'Use the pink gradient, product centre'],
    [d(3), 'IG + FB', 'Carousel (5 slides)', 'Morning routine 101', 'Slide 1: Your 4-step morning routine / 2: Cleanse / 3: Tone / 4: Serum / 5: SPF always', 'Save this for tomorrow morning ☀️', 'Clean, lots of white space'],
    ['', 'TikTok', 'Reel', 'Serum texture ASMR', '', 'That texture though 😍', 'Close-up macro shots, 15s'],
    ['Jan 6th', 'Instagram', '', 'Customer review: Amaka', '"My dark spots faded in 6 weeks"', 'Real results from real customers', 'Review card template'],
    [`07/${String(d(7).getMonth() + 1).padStart(2, '0')}/${d(7).getFullYear()}`, 'Instagram', 'Video', 'How to layer actives', 'Vitamin C + SPF = best friends', '', 'Animated text, brand colours'],
    [d(9), 'LinkedIn', 'single image', 'We are hiring: Brand ambassador', 'Join the Bloom family', 'We are hiring!', 'Use team photo from Drive'],
    [d(10), 'IG', 'slides', 'Myth vs fact: dark skin and SPF', '', 'Let\'s settle this once and for all', 'Myth/fact split layout'],
    [d(13), 'IG', 'Story', 'Weekend giveaway countdown', 'Giveaway ends Sunday', '', 'Countdown sticker space'],
    [],
    ['Brand reminders: colours #F9D5E5 #1F2937, font Playfair Display for headings, always show the logo bottom right'],
  ];
  const guide = [
    ['Brand guide'],
    ['Primary colour', '#F9D5E5 (blush)'], ['Secondary', '#1F2937 (charcoal)'], ['Accent', '#E8B4BC'],
    ['Headings', 'Playfair Display'], ['Body', 'Inter'],
    ['Logo', 'Bottom right, never stretched, white version on dark backgrounds'],
    ['Avoid', 'Words like "flawless" or "whitening". Show real skin texture.'],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa, { cellDates: true }), 'January plan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(guide), 'Brand guide');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}
