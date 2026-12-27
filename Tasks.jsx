import { useMemo, useState } from 'react';
import { Icon, StatusPill, FormatTag, FlagTag, ClientDot, Empty } from './ui';
import { FORMATS, STATUSES, fmtDate, fmtMinutes, rank, todayKey, addDays } from '../lib/logic';

const NEXT = { todo: 'in_progress', in_progress: 'sent', sent: 'delivered', revisions: 'sent' };
const NEXT_LABEL = { todo: 'Start', in_progress: 'Send for approval', sent: 'Mark delivered', revisions: 'Resend' };

export function TaskCard({ t, onOpen, onPatch, compact }) {
  const next = NEXT[t.status];
  return (
    <article className={`task-card ${t.done ? 'is-done' : ''} ${t.flag ? 'card-' + t.flag : ''}`}
      style={{ '--client': t.client?.color || '#94a3b8' }}>
      <button className="task-main" onClick={() => onOpen(t)}>
        <div className="task-top">
          <span className="client-name"><ClientDot color={t.client?.color} />{t.client?.name || 'Personal'}</span>
          <FlagTag flag={t.flag} days={t.days} />
        </div>
        <div className="task-title">{t.title}</div>
        <div className="task-meta">
          <FormatTag format={t.format} />
          {t.platform && <span className="meta">{t.platform}</span>}
          <span className="meta"><Icon name="clock" size={13} /> {fmtMinutes(t.est)}</span>
          {t.due && <span className="meta">Deliver {fmtDate(t.due)}</span>}
          {!compact && t.postDate && <span className="meta subtle">Posts {fmtDate(t.postDate)}</span>}
        </div>
        {(t.waitingOnAssets || t.revisions > 0 || t.deliveryLink || t.missing?.length || t.inspoIds?.length || t.checklist?.length) && (
          <div className="task-badges">
            {t.missing?.includes('copy') && !t.waitingOnAssets && <span className="badge warn">No copy yet</span>}
            {t.inspoIds?.length > 0 && <span className="badge"><Icon name="image" size={12} /> {t.inspoIds.length}</span>}
            {t.checklist?.length > 0 && <span className="badge"><Icon name="check" size={12} /> {t.checklist.filter((c) => c.done).length}/{t.checklist.length}</span>}
            {t.waitingOnAssets && <span className="badge warn">Waiting on SMM</span>}
            {t.revisions > 0 && <span className="badge">{t.revisions} revision{t.revisions > 1 ? 's' : ''}</span>}
            {t.deliveryLink && <span className="badge"><Icon name="link" size={12} /> File</span>}
          </div>
        )}
      </button>
      <div className="task-actions">
        <select className={`status-select tone-${STATUSES[t.status]?.tone}`} value={t.status}
          onChange={(e) => onPatch(t.id, { status: e.target.value, ...(e.target.value === 'revisions' && t.status !== 'revisions' ? { revisions: (t.revisions || 0) + 1 } : {}) })}
          aria-label="Status">
          {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        {next && <button className="btn small soft" onClick={() => onPatch(t.id, { status: next })}>{NEXT_LABEL[t.status]}</button>}
      </div>
    </article>
  );
}

function TaskTable({ list, clients, onOpen, onPatch }) {
  return (
    <div className="table-wrap">
      <table className="dbtable">
        <thead><tr><th>Task</th><th>Client</th><th>Format</th><th>Status</th><th>Post date</th><th>Deliver</th><th>Time</th><th>Copy</th></tr></thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className={t.flag ? 'row-' + t.flag : t.done ? 'row-done' : ''}>
              <td><button className="cell-title" onClick={() => onOpen(t)}>{t.title}</button>{t.flag && <FlagTag flag={t.flag} days={t.days} />}</td>
              <td><select className="cell-select" value={t.clientId || ''} onChange={(e) => onPatch(t.id, { clientId: e.target.value })}>
                <option value="">None</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></td>
              <td><select className={`cell-select fmt-${t.format}`} value={t.format} onChange={(e) => onPatch(t.id, { format: e.target.value, estMinutes: null })}>
                {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.short}</option>)}</select></td>
              <td><select className={`cell-select tone-${STATUSES[t.status]?.tone}`} value={t.status} onChange={(e) => onPatch(t.id, { status: e.target.value })}>
                {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></td>
              <td><input type="date" className="cell-select" value={t.postDate || ''} onChange={(e) => onPatch(t.id, { postDate: e.target.value })} /></td>
              <td className="nowrap">{t.due ? fmtDate(t.due) : '—'}</td>
              <td className="nowrap">{fmtMinutes(t.est)}</td>
              <td>{t.copy ? <span className="small clamp1">{t.copy}</span> : <button className="link-btn" onClick={() => onOpen(t, 'ai')}>Missing: get AI copy</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const readMode = () => { try { return localStorage.getItem('duely:taskview') || 'cards'; } catch { return 'cards'; } };

export default function Tasks({ tasks, clients, onOpen, onPatch, onNew, onImport }) {
  const [mode, setModeS] = useState(readMode);
  const setMode = (m) => { setModeS(m); try { localStorage.setItem('duely:taskview', m); } catch { /* ignore */ } };
  const [q, setQ] = useState('');
  const [client, setClient] = useState('');
  const [format, setFormat] = useState('');
  const [status, setStatus] = useState('');
  const [showDone, setShowDone] = useState(false);

  const groups = useMemo(() => {
    const today = todayKey(), week = addDays(today, 7);
    const list = tasks
      .filter((t) => !q || (t.title + ' ' + (t.notes || '') + ' ' + (t.copy || '') + ' ' + (t.client?.name || '')).toLowerCase().includes(q.toLowerCase()))
      .filter((t) => !client || t.clientId === client)
      .filter((t) => !format || t.format === format)
      .filter((t) => !status || t.status === status)
      .sort(rank);
    const g = { Overdue: [], Today: [], 'Next 7 days': [], Later: [], 'No date': [], Delivered: [] };
    list.forEach((t) => {
      if (t.done) g.Delivered.push(t);
      else if (!t.due) g['No date'].push(t);
      else if (t.due < today) g.Overdue.push(t);
      else if (t.due === today) g.Today.push(t);
      else if (t.due <= week) g['Next 7 days'].push(t);
      else g.Later.push(t);
    });
    return g;
  }, [tasks, q, client, format, status]);

  const openCount = tasks.filter((t) => !t.done).length;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Tasks</h1>
          <p className="muted">{openCount} open · ranked by delivery deadline</p>
        </div>
        <div className="row gap-s">
          <div className="seg small">
            <button className={mode === 'cards' ? 'on' : ''} onClick={() => setMode('cards')} aria-label="Card view"><Icon name="grid" size={14} /> Cards</button>
            <button className={mode === 'table' ? 'on' : ''} onClick={() => setMode('table')} aria-label="Table view"><Icon name="table" size={14} /> Table</button>
          </div>
          <button className="btn ghost hide-m" onClick={onImport}><Icon name="upload" size={15} /> Import sheet</button>
          <button className="btn primary" onClick={() => onNew()}><Icon name="plus" size={16} /> New task</button>
        </div>
      </header>

      <div className="filters">
        <input className="search" placeholder="Search tasks…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={client} onChange={(e) => setClient(e.target.value)}>
          <option value="">All clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={format} onChange={(e) => setFormat(e.target.value)}>
          <option value="">All formats</option>
          {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      {tasks.length === 0 && (
        <Empty title="No tasks yet" text="Import the content calendar your social media manager sent, or add a task by hand."
          action={<div className="row gap-s center"><button className="btn primary" onClick={onImport}>Import a sheet</button><button className="btn ghost" onClick={() => onNew()}>Add a task</button></div>} />
      )}

      {mode === 'table' && tasks.length > 0 && <TaskTable list={Object.values(groups).flat().filter((t) => showDone || !t.done)} clients={clients} onOpen={onOpen} onPatch={onPatch} />}
      {mode === 'table' && groups.Delivered.length > 0 && <button className="link-btn" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} delivered ({groups.Delivered.length})</button>}

      {mode === 'cards' && Object.entries(groups).map(([name, list]) => {
        if (!list.length) return null;
        if (name === 'Delivered') return (
          <section key={name} className="group">
            <button className="group-head toggle" onClick={() => setShowDone(!showDone)}>
              <h2>Delivered <span className="count">{list.length}</span></h2>
              <span className="muted small">{showDone ? 'Hide' : 'Show'}</span>
            </button>
            {showDone && <div className="card-grid">{list.map((t) => <TaskCard key={t.id} t={t} onOpen={onOpen} onPatch={onPatch} />)}</div>}
          </section>
        );
        const mins = list.reduce((s, t) => s + t.remaining, 0);
        return (
          <section key={name} className={`group group-${name.split(' ')[0].toLowerCase()}`}>
            <div className="group-head">
              <h2>{name} <span className="count">{list.length}</span></h2>
              {mins > 0 && <span className="muted small">{fmtMinutes(mins)} of work</span>}
            </div>
            <div className="card-grid">{list.map((t) => <TaskCard key={t.id} t={t} onOpen={onOpen} onPatch={onPatch} />)}</div>
          </section>
        );
      })}
    </div>
  );
}
