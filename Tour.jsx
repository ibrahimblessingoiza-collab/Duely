import { useState } from 'react';
import { Icon, ClientDot } from './ui';
import { APP_NAME } from '../lib/logic';

// Small drawn previews so each step shows what the screen looks like.
const Mini = {
  welcome: () => (
    <div className="mini mini-welcome">
      <div className="brand-mark big">{APP_NAME[0]}</div>
      <div className="mini-chips"><span className="flag flag-overdue">2d overdue</span><span className="flag flag-today">Due today</span><span className="flag flag-risk">At risk</span></div>
    </div>
  ),
  clients: () => (
    <div className="mini mini-cards">
      {[['Bloom Skincare', '#ec4899', '1 day before post'], ['Swift Logistics', '#3b82f6', '2 days before post'], ['Mama Put Kitchen', '#f59e0b', '1 day before post']].map(([n, c, l]) => (
        <div key={n} className="mini-card" style={{ '--client': c }}><b><ClientDot color={c} /> {n}</b><span>{l}</span></div>
      ))}
    </div>
  ),
  import: () => (
    <div className="mini mini-sheet">
      <div className="mini-row head"><span>Date</span><span>Type</span><span>Topic</span></div>
      <div className="mini-row"><span>2 Jan</span><span className="fmt fmt-single">▢ Single</span><span>New year goals</span></div>
      <div className="mini-row"><span>3 Jan</span><span className="fmt fmt-carousel">❐ Carousel</span><span>Morning routine</span></div>
      <div className="mini-row"><span>3 Jan</span><span className="fmt fmt-motion">▶ Motion</span><span>Serum ASMR</span></div>
    </div>
  ),
  today: () => (
    <div className="mini mini-today">
      <div className="mini-stats"><div><b className="text-red">3</b>Overdue</div><div><b>2</b>Today</div><div><b className="text-amber">3</b>At risk</div></div>
      <div className="mini-bar"><span style={{ width: '72%' }} /></div><small>This week: 21h of 30h</small>
    </div>
  ),
  task: () => (
    <div className="mini mini-task">
      <div className="mini-tabs"><span className="on">Details</span><span>Copy & brief</span><span>Inspiration</span><span>✦ AI help</span></div>
      <div className="mini-pipe">{['To do', 'In progress', 'Sent', 'Revisions', 'Delivered'].map((s, i) => <span key={s} className={i < 3 ? 'on' : ''}>{s}</span>)}</div>
    </div>
  ),
  inspo: () => (
    <div className="mini mini-inspo">
      <div style={{ background: 'linear-gradient(135deg,#fde2e4,#f28fad)' }} /><div style={{ background: 'linear-gradient(135deg,#ffb703,#d62828)' }} /><div style={{ background: 'linear-gradient(135deg,#064e3b,#10b981)' }} />
      <span className="mini-ai">✦ How do I adapt this for Bloom?</span>
    </div>
  ),
  reminders: () => (
    <div className="mini mini-rem">
      {['2 days before', '1 day before', 'Morning of (8am)'].map((r) => <span key={r} className="toggle-chip on">✓ {r}</span>)}
      <span className="btn small soft"><Icon name="bell" size={13} /> Export to phone calendar</span>
    </div>
  ),
  reports: () => (
    <div className="mini mini-rep">
      {[['Bloom', 8, 12, '#ec4899'], ['Swift', 2, 3, '#3b82f6'], ['Kora', 5, 8, '#10b981']].map(([n, d, t, c]) => (
        <div key={n}><span>{n}</span><div className="mini-bar"><span style={{ width: (d / t) * 100 + '%', background: c }} /></div><small>{d}/{t}</small></div>
      ))}
    </div>
  ),
};

const STEPS = [
  ['welcome', `Welcome to ${APP_NAME}`, 'Every client\'s designs in one place, ranked by when you have to hand them over, not when they post. No more finding out at 11pm that something was due today.'],
  ['clients', '1. Add your clients', 'For each brand, add its tone, a short brief, brand colours and fonts, and how many days before posting the social media manager needs the design. That lead time sets every deadline automatically.'],
  ['import', '2. Import the content calendar', 'When the social media manager sends the month\'s plan as an Excel sheet, tap Import. The app reads the dates, splits posts into single image, carousel and motion, and pulls out the copy and design notes. You just check and confirm.'],
  ['today', '3. Start every day on Today', 'Today shows what\'s overdue, due today and at risk, what to do first, which posts still have no copy, and whether this week has more work than you have hours.'],
  ['task', '4. Everything for one design in one place', 'Tap any task to see its copy, caption, design notes and brand colours, attach inspiration, and move it along: To do, In progress, Sent for approval, Revisions, Delivered.'],
  ['inspo', '5. Save inspiration as you scroll', 'Screenshot anything on TikTok, Instagram or Pinterest and save it to the Inspiration board. AI can explain how to adapt it for a client, write an image prompt, or draft copy and captions.'],
  ['reminders', '6. Never miss a deadline', 'Pick reminders on each task (2 days, 1 day, morning of). Export them to your phone calendar once and they ring even when the app is closed or the network is bad.'],
  ['reports', '7. Know where each client stands', 'Reports shows how many designs you\'ve delivered for each client, how many are with them for approval, and how many are still to go, ready to send as an update.'],
];

export default function Tour({ onDone, onAction }) {
  const [i, setI] = useState(0);
  const last = i === STEPS.length;
  const [key, title, text] = STEPS[Math.min(i, STEPS.length - 1)];
  const Pic = Mini[key];
  return (
    <div className="overlay tour-overlay">
      <div className="tour" role="dialog" aria-modal="true" aria-label="App tour">
        <button className="icon-btn tour-skip" onClick={onDone} aria-label="Skip tour"><Icon name="x" /></button>
        {!last ? (
          <>
            <div className="tour-pic"><Pic /></div>
            <h2>{title}</h2>
            <p>{text}</p>
          </>
        ) : (
          <>
            <div className="tour-pic"><Mini.welcome /></div>
            <h2>Where do you want to start?</h2>
            <div className="tour-actions">
              <button className="btn primary block" onClick={() => onAction('import')}><Icon name="upload" size={15} /> Import a content calendar</button>
              <button className="btn ghost block" onClick={() => onAction('client')}><Icon name="clients" size={15} /> Add my first client</button>
              <button className="btn ghost block" onClick={() => onAction('explore')}>Just look around</button>
            </div>
          </>
        )}
        <div className="tour-foot">
          <div className="dots">{[...STEPS, 0].map((_, j) => <span key={j} className={j === i ? 'on' : ''} />)}</div>
          <div className="row gap-s">
            {i > 0 && <button className="btn ghost small" onClick={() => setI(i - 1)}>Back</button>}
            {!last && <button className="btn primary small" onClick={() => setI(i + 1)}>{i === 0 ? 'Show me' : 'Next'}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

// Getting-started checklist on Today; ticks itself as things get done.
export function GettingStarted({ clients, tasks, inspo, settings, onHide, go, onImport, onTour }) {
  const items = [
    ['Add your clients with their lead time', clients.length > 0, () => go('clients')],
    ['Import a content calendar (or add tasks)', tasks.length > 0, onImport],
    ['Save a piece of inspiration', inspo.length > 0, () => go('inspo')],
    ['Try AI help on a task', tasks.some((t) => t.ai && Object.keys(t.ai).length), () => go('tasks')],
    ['Send reminders to your phone calendar', !!settings.calendarExported, () => go('settings')],
  ];
  const done = items.filter((x) => x[1]).length;
  if (settings.checklistHidden || done === items.length) return null;
  return (
    <section className="getting-started">
      <div className="row between">
        <div><strong>Getting started</strong> <span className="small muted">{done} of {items.length} done</span></div>
        <div className="row gap-s"><button className="link-btn" onClick={onTour}>Replay tour</button><button className="link-btn" onClick={onHide}>Hide</button></div>
      </div>
      <div className="bar thin"><span style={{ width: (done / items.length) * 100 + '%' }} /></div>
      <div className="gs-list">
        {items.map(([label, ok, act]) => (
          <button key={label} className={`gs-item ${ok ? 'ok' : ''}`} onClick={act}>
            <span className="gs-tick">{ok ? <Icon name="check" size={13} /> : null}</span>{label}
          </button>
        ))}
      </div>
    </section>
  );
}
