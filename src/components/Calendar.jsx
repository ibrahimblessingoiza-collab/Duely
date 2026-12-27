import { useMemo, useState } from 'react';
import { Icon, ClientDot, FlagTag } from './ui';
import { TaskCard } from './Tasks';
import { FORMATS, toKey, fromKey, todayKey, addDays, startOfWeek, fmtDate, fmtMinutes, rank } from '../lib/logic';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Calendar({ tasks, clients, settings, onOpen, onPatch, onNew, onImport }) {
  const today = todayKey();
  const [cursor, setCursor] = useState(today);      // any date inside the visible period
  const [view, setView] = useState('month');         // month | week
  const [by, setBy] = useState('due');               // due | postDate
  const [selected, setSelected] = useState(today);
  const [client, setClient] = useState('');

  const days = useMemo(() => {
    if (view === 'week') { const s = startOfWeek(cursor); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
    const d = fromKey(cursor);
    const first = toKey(new Date(d.getFullYear(), d.getMonth(), 1));
    const start = startOfWeek(first);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const cells = Math.ceil((((fromKey(first).getDay() + 6) % 7) + last.getDate()) / 7) * 7;
    return Array.from({ length: cells }, (_, i) => addDays(start, i));
  }, [cursor, view]);

  const byDay = useMemo(() => {
    const m = {};
    tasks.filter((t) => !client || t.clientId === client).forEach((t) => {
      const k = by === 'due' ? t.due : t.postDate;
      if (k) (m[k] ||= []).push(t);
    });
    Object.values(m).forEach((l) => l.sort(rank));
    return m;
  }, [tasks, by, client]);

  const month = fromKey(cursor).getMonth();
  const capacity = settings.dailyCapacityHours * 60;
  const shift = (n) => {
    if (view === 'week') setCursor(addDays(cursor, 7 * n));
    else { const d = fromKey(cursor); setCursor(toKey(new Date(d.getFullYear(), d.getMonth() + n, 1))); }
  };
  const title = view === 'week'
    ? `${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`
    : fromKey(cursor).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const selTasks = byDay[selected] || [];

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div className="row gap-s cal-nav">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous"><Icon name="left" /></button>
          <h1 className="cal-title">{title}</h1>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Next"><Icon name="right" /></button>
          <button className="btn small ghost" onClick={() => { setCursor(today); setSelected(today); }}>Today</button>
        </div>
        <div className="row gap-s wrap">
          <div className="seg small">
            <button className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Month</button>
            <button className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>Week</button>
          </div>
          <div className="seg small">
            <button className={by === 'due' ? 'on' : ''} onClick={() => setBy('due')}>Delivery dates</button>
            <button className={by === 'postDate' ? 'on' : ''} onClick={() => setBy('postDate')}>Post dates</button>
          </div>
          <button className="btn small ghost hide-m" onClick={onImport}><Icon name="upload" size={13} /> Import sheet</button>
          <select value={client} onChange={(e) => setClient(e.target.value)} className="small-select">
            <option value="">All clients</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </header>

      <div className={`cal cal-${view}`}>
        {DOW.map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {days.map((k) => {
          const list = byDay[k] || [];
          const load = by === 'due' ? list.filter((t) => !t.done).reduce((s, t) => s + t.remaining, 0) : 0;
          const pct = capacity ? load / capacity : 0;
          const isWorkDay = settings.workDays.includes(fromKey(k).getDay());
          const max = view === 'week' ? 12 : 3;
          return (
            <div key={k} role="button" tabIndex={0}
              className={`cal-day ${k === today ? 'is-today' : ''} ${k === selected ? 'is-sel' : ''} ${view === 'month' && fromKey(k).getMonth() !== month ? 'is-out' : ''} ${!isWorkDay ? 'is-off' : ''}`}
              onClick={() => setSelected(k)} onDoubleClick={() => onNew({ postDate: by === 'postDate' ? k : '', deadline: by === 'due' ? k : '' })}
              onKeyDown={(e) => e.key === 'Enter' && setSelected(k)}>
              <div className="cal-day-head">
                <span className="cal-num">{fromKey(k).getDate()}</span>
                {load > 0 && <span className={`cal-load ${pct > 1 ? 'over' : pct > 0.85 ? 'near' : ''}`} title={`${fmtMinutes(load)} of work`}>{fmtMinutes(load)}</span>}
              </div>
              <div className="cal-chips">
                {list.slice(0, max).map((t) => (
                  <button key={t.id} className={`chip ${t.done ? 'done' : ''} ${t.flag ? 'chip-' + t.flag : ''}`}
                    style={{ '--client': t.client?.color || '#94a3b8' }}
                    onClick={(e) => { e.stopPropagation(); onOpen(t); }} title={`${t.client?.name || ''}: ${t.title}`}>
                    <span className="chip-icon">{FORMATS[t.format]?.icon}</span>{t.title}
                  </button>
                ))}
                {list.length > max && <span className="more">+{list.length - max} more</span>}
              </div>
              <div className="cal-dots">{list.slice(0, 5).map((t) => <ClientDot key={t.id} color={t.client?.color} size={6} />)}</div>
            </div>
          );
        })}
      </div>
      <p className="muted small hint-line">Tip: double-click a day to add a task on it. Numbers in the corner are hours of work due that day.</p>

      <section className="group day-panel">
        <div className="group-head">
          <h2>{fmtDate(selected, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <button className="btn small soft" onClick={() => onNew({ postDate: by === 'postDate' ? selected : '', deadline: by === 'due' ? selected : '' })}>
            <Icon name="plus" size={14} /> Add on this day
          </button>
        </div>
        {selTasks.length ? (
          <div className="card-grid">{selTasks.map((t) => <TaskCard key={t.id} t={t} onOpen={onOpen} onPatch={onPatch} />)}</div>
        ) : <p className="muted pad">Nothing {by === 'due' ? 'due to deliver' : 'posting'} on this day.</p>}
      </section>
    </div>
  );
}

export { FlagTag };
