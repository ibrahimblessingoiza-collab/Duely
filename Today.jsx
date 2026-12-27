import { useMemo, useState } from 'react';
import { TaskCard } from './Tasks';
import { Icon, Empty, ClientDot, CopyBtn } from './ui';
import { MODE } from '../lib/store';
import { GettingStarted } from './Tour';
import {
  rank, todayKey, addDays, startOfWeek, weekLoad, fmtMinutes, fmtDate, quotaProgress,
} from '../lib/logic';

function chaseMessage(t) {
  const who = t.client?.smm ? t.client.smm.split(' ')[0] : 'there';
  return `Hi ${who}, quick one on "${t.title}" for ${t.client?.name || 'the client'}. ` +
    `It's due to you on ${fmtDate(t.due, { weekday: 'long', day: 'numeric', month: 'short' })}, ` +
    `so could you send over the copy and any assets today? That way I can deliver on time. Thanks!`;
}

export default function Today({ user, tasks, clients, settings, onOpen, onPatch, onNew, onSample, go, onImport, onExportCal, inspo = [], onHideChecklist, onTour }) {
  const [copied, setCopied] = useState(null);
  const today = todayKey();
  const open = tasks.filter((t) => !t.done);

  const stats = useMemo(() => ({
    overdue: open.filter((t) => t.flag === 'overdue'),
    today: open.filter((t) => t.flag === 'today'),
    risk: open.filter((t) => t.flag === 'risk'),
  }), [open]);

  const thisWeek = weekLoad(tasks, startOfWeek(today), settings);
  const nextWeek = weekLoad(tasks, addDays(startOfWeek(today), 7), settings);

  // Focus list: everything overdue or due in the next 3 days, ranked.
  const focus = open.filter((t) => t.due && t.due <= addDays(today, 3)).sort(rank);
  const todayMins = focus.filter((t) => t.due <= today).reduce((s, t) => s + t.remaining, 0);
  const capacityMins = settings.dailyCapacityHours * 60;
  const waiting = open.filter((t) => t.waitingOnAssets).sort(rank);
  const missingCopy = open.filter((t) => t.missing?.includes('copy') && t.due && t.due <= addDays(today, 7)).sort(rank);
  const planText = [`Today's plan (${fmtDate(today)})`, ...focus.map((t, i) => `${i + 1}. ${t.client?.name ? t.client.name + ': ' : ''}${t.title} (${t.format}, ${fmtMinutes(t.est)}) deliver ${fmtDate(t.due)}${t.flag === 'overdue' ? ' OVERDUE' : ''}`)].join('\n');
  const quotas = clients.map((c) => ({ c, q: quotaProgress(c, tasks) })).filter((x) => x.q);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const copy = async (t) => {
    try { await navigator.clipboard.writeText(chaseMessage(t)); setCopied(t.id); }
    catch { setCopied('fail:' + t.id); }
    setTimeout(() => setCopied(null), 4000);
  };

  if (!tasks.length && !clients.length) {
    return (
      <div className="page">
        <header className="page-head"><div><h1>{greet}, {user.name}</h1><p className="muted">{fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div></header>
        <Empty title="Let's set you up"
          text="Add your clients first (with how many days before posting they need designs), then add tasks. Or load sample data to look around."
          action={<div className="row gap-s center">
            <button className="btn primary" onClick={() => go('clients')}>Add a client</button>
            <button className="btn ghost" onClick={onImport}>Import a calendar sheet</button>
            <button className="btn ghost" onClick={onSample}>Load sample data</button>
          </div>} />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{greet}, {user.name}</h1>
          <p className="muted">{fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {MODE === 'local' && <p className="small sample-line">Showing made-up sample clients and tasks. Clear them in Settings when you're ready.</p>}
        </div>
        <div className="row gap-s hide-m">
          <button className="btn ghost" onClick={onImport}><Icon name="upload" size={15} /> Import sheet</button>
          <button className="btn primary" onClick={() => onNew()}><Icon name="plus" size={16} /> New task</button>
        </div>
      </header>

      <GettingStarted clients={clients} tasks={tasks} inspo={inspo} settings={settings} onHide={onHideChecklist} go={go} onImport={onImport} onTour={onTour} />

      <div className="stat-row">
        <div className={`stat ${stats.overdue.length ? 'stat-red' : ''}`}>
          <span className="stat-num">{stats.overdue.length}</span><span className="stat-label">Overdue</span>
        </div>
        <div className={`stat ${stats.today.length ? 'stat-blue' : ''}`}>
          <span className="stat-num">{stats.today.length}</span><span className="stat-label">Due today</span>
        </div>
        <div className={`stat ${stats.risk.length ? 'stat-amber' : ''}`}>
          <span className="stat-num">{stats.risk.length}</span><span className="stat-label">At risk</span>
        </div>
        <div className="stat stat-wide">
          <div className="row between">
            <span className="stat-label">This week</span>
            <span className="small"><strong>{fmtMinutes(thisWeek.minutes)}</strong> / {fmtMinutes(thisWeek.capacity)}</span>
          </div>
          <div className="bar"><span className={thisWeek.pct > 1 ? 'over' : thisWeek.pct > 0.85 ? 'near' : ''} style={{ width: Math.min(100, thisWeek.pct * 100) + '%' }} /></div>
          <span className="small muted">Next week: {fmtMinutes(nextWeek.minutes)} planned</span>
        </div>
      </div>

      {(thisWeek.pct > 1 || nextWeek.pct > 1) && (
        <div className="notice warn">
          <Icon name="alert" size={16} />
          <span>
            {thisWeek.pct > 1 ? `This week has ${fmtMinutes(thisWeek.minutes - thisWeek.capacity)} more work than your capacity. `
              : `Next week is already over capacity by ${fmtMinutes(nextWeek.minutes - nextWeek.capacity)}. `}
            Push back on the latest, least-started items now rather than working nights later.
          </span>
        </div>
      )}

      <section className="group">
        <div className="group-head">
          <h2>Do these first</h2>
          <span className={`small ${todayMins > capacityMins ? 'text-red' : 'muted'}`}>
            {fmtMinutes(todayMins)} due by today · capacity {fmtMinutes(capacityMins)}/day
          </span>
        </div>
        {focus.length ? (
          <div className="card-grid">{focus.map((t) => <TaskCard key={t.id} t={t} onOpen={onOpen} onPatch={onPatch} />)}</div>
        ) : <p className="muted pad">Nothing due in the next 3 days. Good time to get ahead on next week.</p>}
      </section>

      <div className="plan-bar">
        <div className="grow"><strong>Today's plan</strong>
          <div className="small muted">{focus.filter((t) => t.due <= today).length} to deliver · {missingCopy.length} still missing copy · reminders on your phone calendar</div></div>
        <CopyBtn text={planText} label="Copy plan" />
        <a className="btn small ghost" href={`https://wa.me/?text=${encodeURIComponent(planText)}`} target="_blank" rel="noreferrer">WhatsApp it to me</a>
        <button className="btn small soft" onClick={onExportCal}><Icon name="bell" size={13} /> Reminders to phone calendar</button>
      </div>

      {missingCopy.length > 0 && (
        <section className="group">
          <div className="group-head"><h2>Missing copy</h2><span className="muted small">Chase the SMM, or let AI draft it</span></div>
          <div className="chase-list">
            {missingCopy.slice(0, 6).map((t) => (
              <div key={t.id} className="chase">
                <ClientDot color={t.client?.color} />
                <div className="grow"><div className="strong">{t.title}</div><div className="small muted">{t.client?.name || 'Personal'} · deliver {fmtDate(t.due)}</div></div>
                <button className="btn small soft" onClick={() => onOpen(t, 'ai')}><Icon name="spark" size={13} /> AI copy</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {waiting.length > 0 && (
        <section className="group">
          <div className="group-head"><h2>Chase the social media managers</h2><span className="muted small">Blocked until they send copy or assets</span></div>
          <div className="chase-list">
            {waiting.map((t) => (
              <div key={t.id} className="chase">
                <ClientDot color={t.client?.color} />
                <div className="grow">
                  <div className="strong">{t.title}</div>
                  <div className="small muted">{t.client?.smm || t.client?.name || 'Personal'} · deliver {fmtDate(t.due)}</div>
                  {copied === 'fail:' + t.id && <textarea readOnly rows="3" className="chase-text" value={chaseMessage(t)} onFocus={(e) => e.target.select()} />}
                </div>
                <button className="btn small soft" onClick={() => copy(t)}>
                  <Icon name="copy" size={14} /> {copied === t.id ? 'Copied' : 'Copy reminder'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {quotas.length > 0 && (
        <section className="group">
          <div className="group-head"><h2>Client quotas</h2></div>
          <div className="quota-grid">
            {quotas.map(({ c, q }) => (
              <button key={c.id} className="quota" onClick={() => go('clients')}>
                <div className="row between"><span className="strong"><ClientDot color={c.color} /> {c.name}</span>
                  <span className="small muted">per {c.quotaPeriod}</span></div>
                <div className="bar"><span style={{ width: Math.min(100, (q.delivered / q.target) * 100) + '%', background: c.color }} /></div>
                <span className="small muted">{q.delivered} delivered · {q.planned} planned · target {q.target}
                  {q.planned < q.target && <strong className="text-amber"> ({q.target - q.planned} not on the calendar yet)</strong>}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
