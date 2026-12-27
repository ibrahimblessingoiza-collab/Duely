// File helpers: image compression, downloads, calendar (.ics) export.

import { fmtDate, addDays } from './logic';

/* ---------- images ---------- */
const loadImg = (src) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = () => rej(new Error('Could not read that image'));
  img.src = src;
});

const readAsDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

// Shrinks a photo/screenshot to max 1280px JPEG (~100-250KB) so it syncs fast on weak networks.
export async function compressImage(fileOrDataUrl, max = 1280, quality = 0.8) {
  const src = typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await readAsDataURL(fileOrDataUrl);
  const img = await loadImg(src);
  const scale = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max));
  const w = Math.round((img.naturalWidth || max) * scale), h = Math.round((img.naturalHeight || max) * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', quality);
}

// Data URL (jpeg/png/svg) -> JPEG Blob, for sending to the AI.
export async function dataUrlToJpegBlob(dataUrl, max = 1024) {
  const jpeg = dataUrl.startsWith('data:image/jpeg') ? dataUrl : await compressImage(dataUrl, max, 0.85);
  const res = await fetch(jpeg);
  return res.blob();
}

export const svgToDataUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

/* ---------- downloads ---------- */
// Uses the Claude preview's download capability when running inside it, else a normal browser download.
export async function saveFile(filename, data, type = 'text/plain') {
  try {
    const dl = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 3000))]) : null;
    if (dl) { await dl.save({ filename, data }); return true; }
  } catch { /* fall back */ }
  try {
    const blob = new Blob([data], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  } catch { return false; }
}

/* ---------- calendar reminders (.ics) ---------- */
// Each task becomes an all-day event on its delivery date with one alarm per reminder.
// Imported into Google Calendar / Apple Calendar on the phone, the alarms ring even offline
// and even when the app is closed.
const esc = (s = '') => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (k) => k.replace(/-/g, '');
const fold = (line) => line.length <= 74 ? line : line.match(/.{1,73}/g).join('\r\n ');

export const REMINDER_OPTIONS = [
  { key: '3d', label: '3 days before', mins: 3 * 1440 - 9 * 60 },
  { key: '2d', label: '2 days before', mins: 2 * 1440 - 9 * 60 },
  { key: '1d', label: '1 day before', mins: 1440 - 9 * 60 },
  { key: 'morning', label: 'Morning of (8am)', mins: -8 * 60 },
  { key: 'noon', label: 'Midday of (12pm)', mins: -12 * 60 },
];
// mins = minutes BEFORE midnight at the start of the delivery day (negative = after).

export function buildIcs(tasks, appName) {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${appName}//Deliverables//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${appName} deadlines`];
  tasks.forEach((t) => {
    if (!t.due) return;
    const title = `${t.client?.name ? t.client.name + ': ' : ''}${t.title}`;
    const desc = [
      `Deliver by ${fmtDate(t.due, { weekday: 'long', day: 'numeric', month: 'long' })}`,
      t.postDate ? `Posts ${fmtDate(t.postDate)}` : '',
      `Format: ${t.format}`, t.platform ? `Platform: ${t.platform}` : '',
      t.copy ? `Copy: ${t.copy}` : '', t.notes ? `Notes: ${t.notes}` : '',
    ].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${t.id}@duely`, `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${ymd(t.due)}`, `DTEND;VALUE=DATE:${ymd(addDays(t.due, 1))}`,
      fold(`SUMMARY:${esc('Deliver: ' + title)}`), fold(`DESCRIPTION:${esc(desc)}`), 'TRANSP:TRANSPARENT');
    (t.reminders || []).forEach((r) => {
      const opt = REMINDER_OPTIONS.find((o) => o.key === r);
      if (!opt) return;
      const trig = opt.mins >= 0 ? `-PT${opt.mins}M` : `PT${-opt.mins}M`;
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(title)}`), `TRIGGER:${trig}`, 'END:VALARM');
    });
    lines.push('END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

// Moment a reminder should fire, as a Date (for in-app notifications).
export function reminderTime(dueKey, key) {
  const opt = REMINDER_OPTIONS.find((o) => o.key === key);
  if (!opt || !dueKey) return null;
  const [y, m, d] = dueKey.split('-').map(Number);
  return new Date(new Date(y, m - 1, d).getTime() - opt.mins * 60000);
}

export const googleCalendarLink = (t) => {
  const title = `Deliver: ${t.client?.name ? t.client.name + ': ' : ''}${t.title}`;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${ymd(t.due)}/${ymd(addDays(t.due, 1))}`, details: t.notes || '' });
  return `https://calendar.google.com/calendar/render?${p}`;
};
