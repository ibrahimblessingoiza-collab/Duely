import { useMemo, useState } from 'react';
import { Icon, ClientDot, CopyBtn, FormatTag, Empty } from './ui';
import { FORMATS, todayKey, addDays, startOfWeek, fromKey, toKey, fmtDate, diffDays } from '../lib/logic';

const PERIODS = [
  ['week', 'This week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['next30', 'Next 30 days'], ['custom', 'Custom'],
];

function range(p, custom) {
  const t = todayKey(), d = fromKey(t);
  if (p === 'week') { const s = startOfWeek(t); return [s, addDays(s, 6)]; }
  if (p === 'month') return [toKey(new Date(d.getFullYear(), d.getMonth(), 1)), toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  if (p === 'lastmonth') return [toKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)), toKey(new Date(d.getFullYear(), d.getMonth(), 0))];
  if (p === 'next30') return [t, addDays(t, 30)];
  return [custom.from || t, custom.to || addDays(t, 30)];
}

const SEG = [
  ['delivered', 'Delivered', 'var(--green)'],
  ['sent', 'Waiting for approval', 'var(--purple)'],
  ['working', 'In progress / revisions', 'var(--accent)'],
  ['todo', 'Not started', 'var(--muted)'],
];

function stats(list, today) {
  const s = { total: list.length, delivered: 0, sent: 0, working: 0, todo: 0, overdue: 0, onTime: 0, deliveredWithDate: 0, revisions: 0, formats: {} };
  list.forEach((t) => {
    if (t.status === 'delivered') s.delivered++;
    else if (t.status === 'sent') s.sent++;
    else if (t.status === 'in_progress' || t.status === 'revisions') s.working++;
    else s.todo++;
    if (!t.done && t.due && t.due < today) s.overdue++;
    if (t.done && t.deliveredAt && t.due) { s.deliveredWithDate++; if (t.deliveredAt <= t.due) s.onTime++; }
    s.revisions += Number(t.revisions) || 0;
    s.formats[t.format] = (s.formats[t.format] || 0) + 1;
  });
  s.toGo = s.total - s.delivered;
  return s;
}

export default function Reports({ tasks, clients }) {
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [from, to] = range(period, custom);
  const today = todayKey();
  const label = period === 'custom' ? `${fmtDate(from)} – ${fmtDate(to)}` : PERIODS.find((p) => p[0] === period)[1].toLowerCase();

  // A design belongs to the period by its post date (or delivery date if no post date).
  const inPeriod = useMemo(() => tasks.filter((t) => { const k = t.postDate || t.due; return k && k >= from && k <= to; }), [tasks, from, to]);
  const all = stats(inPeriod, today);
  const rows = clients.map((c) => {
    const list = inPeriod.filter((t) => t.clientId === c.id);
    const s = stats(list, today);
    const target = c.quotaCount ? Number(c.quotaCount) * (c.quotaPeriod === 'week' ? Math.max(1, Math.round((diffDays(to, from) + 1) / 7)) : 1) : null;
    const next = list.filter((t) => !t.done && t.due).sort((a, b) => (a.due < b.due ? -1 : 1))[0];
    return { c, s, target, next };
  }).filter((r) => r.s.total > 0 || r.target);

  // Delivered per week, last 8 weeks (by delivery date recorded).
  const weeks = useMemo(() => {
    const start = addDays(startOfWeek(today), -7 * 7);
    return Array.from({ length: 8 }, (_, i) => {
      const ws = addDays(start, i * 7), we = addDays(ws, 6);
      return { ws, n: tasks.filter((t) => t.done && t.deliveredAt && t.deliveredAt >= ws && t.deliveredAt <= we).length };
    });
  }, [tasks, today]);
  const maxW = Math.max(1, ...weeks.map((w) => w.n));

  const clientMsg = ({ c, s, target, next }) => {
    const who = c.smm ? c.smm.split(' ')[0] : 'there';
    const goal = target && target > s.total ? ` The plan for ${label} is ${target} designs, so ${target - s.total} still need to be added to the calendar.` : '';
    return `Hi ${who}, quick update on ${c.name} for ${label}: ${s.delivered} of ${s.total} designs delivered` +
      (s.sent ? `, ${s.sent} waiting for your approval` : '') +
      (s.toGo - s.sent > 0 ? `, and ${s.toGo - s.sent} still in the works` : '') + '.' +
      (next ? ` Next one coming is "${next.title}" on ${fmtDate(next.due, { weekday: 'long', day: 'numeric', month: 'short' })}.` : '') + goal;
  };
  const fullText = [`Design report: ${label}`, `${all.delivered} delivered, ${all.toGo} to go (${all.sent} waiting for approval)`, '',
    ...rows.map(({ c, s, target }) => `${c.name}: ${s.delivered}/${s.total} delivered, ${s.toGo} to go${target ? `, target ${target}` : ''}${s.overdue ? `, ${s.overdue} overdue` : ''}`)].join('\n');

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Reports</h1><p className="muted">Designs delivered and still to go, per client, for {label}</p></div>
        <CopyBtn text={fullText} label="Copy full report" small={false} />
      </header>
      <div className="row gap-s wrap filters-row">
        {PERIODS.map(([k, l]) => <button key={k} className={`toggle-chip ${period === k ? 'on' : ''}`} onClick={() => setPeriod(k)}>{l}</button>)}
        {period === 'custom' && <>
          <input type="date" className="small-select" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          <input type="date" className="small-select" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
        </>}
      </div>

      {!inPeriod.length && <Empty title="Nothing planned in this period" text="Pick another period, or import a content calendar to see delivery numbers here." />}

      {inPeriod.length > 0 && <>
        <div className="stat-row rep-stats">
          <div className="stat"><span className="stat-num text-green">{all.delivered}</span><span className="stat-label">Delivered</span></div>
          <div className="stat"><span className="stat-num">{all.toGo}</span><span className="stat-label">Still to go</span></div>
          <div className="stat"><span className="stat-num text-purple">{all.sent}</span><span className="stat-label">Waiting for approval</span></div>
          <div className="stat"><span className={`stat-num ${all.overdue ? 'text-red' : ''}`}>{all.overdue}</span><span className="stat-label">Overdue</span></div>
          <div className="stat"><span className="stat-num">{all.deliveredWithDate ? Math.round((all.onTime / all.deliveredWithDate) * 100) + '%' : '–'}</span><span className="stat-label">Delivered on time</span></div>
        </div>

        <div className="legend">{SEG.map(([k, l, c]) => <span key={k}><i style={{ background: c }} />{l}</span>)}</div>

        <div className="rep-list">
          {rows.map((r) => {
            const { c, s, target, next } = r;
            const denom = Math.max(s.total, target || 0, 1);
            return (
              <article key={c.id} className="rep-card" style={{ '--client': c.color }}>
                <div className="row between gap-s wrap">
                  <h3 className="row gap-s"><ClientDot color={c.color} /> {c.name}</h3>
                  <div className="rep-big"><b>{s.delivered}</b> of {s.total} delivered · <b>{s.toGo}</b> to go</div>
                </div>
                <div className="stack-bar" role="img" aria-label={`${s.delivered} delivered, ${s.sent} waiting for approval, ${s.working} in progress, ${s.todo} not started${target ? `, target ${target}` : ''}`}>
                  {SEG.map(([k, , col]) => s[k] > 0 && <span key={k} style={{ width: (s[k] / denom) * 100 + '%', background: col }} title={`${s[k]}`} >{s[k]}</span>)}
                  {target && target > s.total && <span className="gap" style={{ width: ((target - s.total) / denom) * 100 + '%' }} title="Not on the calendar yet">{target - s.total}</span>}
                </div>
                <div className="row gap-s wrap small muted">
                  {s.sent > 0 && <span>{s.sent} waiting for approval</span>}
                  {s.working > 0 && <span>{s.working} in progress</span>}
                  {s.todo > 0 && <span>{s.todo} not started</span>}
                  {s.overdue > 0 && <span className="text-red">{s.overdue} overdue</span>}
                  {target && <span>Target {target}{target > s.total ? <b className="text-amber"> ({target - s.total} not planned yet)</b> : ''}</span>}
                  {s.revisions > 0 && <span>{s.revisions} revision round{s.revisions > 1 ? 's' : ''}</span>}
                  {s.deliveredWithDate > 0 && <span>{Math.round((s.onTime / s.deliveredWithDate) * 100)}% on time</span>}
                </div>
                <div className="row gap-s wrap">
                  {Object.entries(s.formats).map(([f, n]) => <span key={f} className="row gap-s small"><FormatTag format={f} /> {n}</span>)}
                  {next && <span className="small muted">Next: {next.title}, {fmtDate(next.due)}</span>}
                </div>
                <div className="row gap-s wrap">
                  <CopyBtn text={clientMsg(r)} label="Copy update for SMM" />
                  <a className="btn small ghost" href={`https://wa.me/?text=${encodeURIComponent(clientMsg(r))}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
                </div>
              </article>
            );
          })}
        </div>
      </>}

      <section className="group">
        <div className="group-head"><h2>Designs delivered per week</h2><span className="small muted">Last 8 weeks, all clients</span></div>
        <div className="week-chart">
          {weeks.map((w) => (
            <div key={w.ws} className="wk">
              <span className="wk-n">{w.n || ''}</span>
              <div className="wk-bar" style={{ height: (w.n / maxW) * 100 + '%' }} />
              <span className="wk-l">{fmtDate(w.ws, { day: 'numeric', month: 'short' })}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export { FORMATS };
