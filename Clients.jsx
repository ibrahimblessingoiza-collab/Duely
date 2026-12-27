import { useState } from 'react';
import { Icon, Empty, Modal } from './ui';
import { TaskCard } from './Tasks';
import { quotaProgress, rank } from '../lib/logic';

const swatchesOf = (s) => (s || '').split(/[,\s]+/).filter((c) => /^#?[0-9a-f]{3,8}$/i.test(c)).map((c) => (c.startsWith('#') ? c : '#' + c));
const linksOf = (s) => (s || '').split(/\n+/).map((x) => x.trim()).filter(Boolean);

function ClientDetail({ c, tasks, onEdit, onClose, onOpen, onPatch, onNew }) {
  const mine = tasks.filter((t) => t.clientId === c.id).sort(rank);
  const open = mine.filter((t) => !t.done);
  const sw = swatchesOf(c.brandColors);
  return (
    <Modal title={c.name} onClose={onClose} wide
      footer={<><span className="spacer" />
        <button className="btn ghost" onClick={onEdit}><Icon name="edit" size={14} /> Edit client</button>
        <button className="btn primary" onClick={() => onNew({ clientId: c.id })}><Icon name="plus" size={14} /> Task for {c.name}</button></>}>
      <div className="detail-grid">
        <div>
          <div className="kv"><span>Industry</span><strong>{c.industry || '—'}</strong></div>
          <div className="kv"><span>Tone</span><strong>{c.tone || '—'}</strong></div>
          <div className="kv"><span>Deliver</span><strong>{c.leadDays ?? 1} day(s) before post</strong></div>
          <div className="kv"><span>Social media manager</span><strong>{c.smm || '—'}{c.smmContact ? ` · ${c.smmContact}` : ''}</strong></div>
          {c.brief && <p className="brief">{c.brief}</p>}
        </div>
        <div className="brand-box">
          <div className="small muted">Brand notes</div>
          {sw.length > 0 && <div className="swatch-row">{sw.map((x) => <span key={x} className="swatch-static lg" style={{ background: x }} title={x}><em>{x}</em></span>)}</div>}
          {c.brandFonts && <div className="kv"><span>Fonts</span><strong>{c.brandFonts}</strong></div>}
          {c.designGuide && <div className="kv"><span>Design guide</span><div className="guide-text small">{c.designGuide}</div></div>}
          {linksOf(c.brandLinks).map((l) => (
            <a key={l} className="brand-link" href={/^https?:/.test(l) ? l : undefined} target="_blank" rel="noreferrer"><Icon name="link" size={13} /> {l}</a>
          ))}
          {!sw.length && !c.brandFonts && !c.brandLinks && !c.designGuide && <p className="muted small">No brand colours, fonts or reference links yet.</p>}
        </div>
      </div>
      <h3 className="sub">Open work ({open.length})</h3>
      {open.length ? <div className="card-grid">{open.map((t) => <TaskCard key={t.id} t={t} onOpen={onOpen} onPatch={onPatch} compact />)}</div>
        : <p className="muted">Nothing open for this client.</p>}
    </Modal>
  );
}

export default function Clients({ clients, tasks, onEdit, onNewClient, onOpen, onPatch, onNew }) {
  const [viewing, setViewing] = useState(null);
  const current = viewing && clients.find((c) => c.id === viewing);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Clients</h1><p className="muted">{clients.length} brand{clients.length === 1 ? '' : 's'}</p></div>
        <button className="btn primary" onClick={onNewClient}><Icon name="plus" size={16} /> New client</button>
      </header>

      {!clients.length && <Empty title="No clients yet" text="Each brand gets its tone, brief, delivery lead time, quota and brand notes."
        action={<button className="btn primary" onClick={onNewClient}>Add your first client</button>} />}

      <div className="client-grid">
        {clients.map((c) => {
          const mine = tasks.filter((t) => t.clientId === c.id);
          const open = mine.filter((t) => !t.done);
          const overdue = open.filter((t) => t.flag === 'overdue').length;
          const q = quotaProgress(c, tasks);
          return (
            <button key={c.id} className="client-card" style={{ '--client': c.color }} onClick={() => setViewing(c.id)}>
              <div className="client-band" />
              <div className="client-body">
                <div className="row between">
                  <h3>{c.name}</h3>
                  {overdue > 0 && <span className="flag flag-overdue">{overdue} overdue</span>}
                </div>
                <p className="small muted">{[c.industry, c.smm].filter(Boolean).join(' · ') || 'No details yet'}</p>
                {c.tone && <p className="tone">“{c.tone}”</p>}
                <div className="client-stats">
                  <span><strong>{open.length}</strong> open</span>
                  <span><strong>{mine.length - open.length}</strong> delivered</span>
                  <span><strong>{c.leadDays ?? 1}d</strong> lead</span>
                </div>
                {q && <>
                  <div className="bar thin"><span style={{ width: Math.min(100, (q.delivered / q.target) * 100) + '%', background: c.color }} /></div>
                  <span className="small muted">{q.delivered}/{q.target} this {c.quotaPeriod}</span>
                </>}
                <div className="swatch-row small">{swatchesOf(c.brandColors).map((x) => <span key={x} className="swatch-static" style={{ background: x }} />)}</div>
              </div>
            </button>
          );
        })}
      </div>

      {current && <ClientDetail c={current} tasks={tasks} onClose={() => setViewing(null)}
        onEdit={() => { setViewing(null); onEdit(current); }} onOpen={onOpen} onPatch={onPatch}
        onNew={(p) => { setViewing(null); onNew(p); }} />}
    </div>
  );
}
