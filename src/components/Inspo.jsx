import { useRef, useState } from 'react';
import { Icon, Modal, Field, StoredImg, Spinner, CopyBtn, ClientDot, Empty, useImage } from './ui';
import { compressImage } from '../lib/files';
import { FORMATS, fmtDate } from '../lib/logic';
import * as store from '../lib/store';
import * as AI from '../lib/ai';

const sourceOf = (link) => (/tiktok/i.test(link) ? 'TikTok' : /instagram/i.test(link) ? 'Instagram' : /pinterest|pin\.it/i.test(link) ? 'Pinterest' : /behance/i.test(link) ? 'Behance' : /dribbble/i.test(link) ? 'Dribbble' : 'Link');

export function AddInspo({ user, clients, tasks, preset = {}, onSave, onClose }) {
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [f, setF] = useState({ link: preset.link || '', note: preset.note || '', clientId: preset.clientId || '', taskId: preset.taskId || '' });
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const pick = async (list) => {
    const imgs = [...list].filter((x) => x.type.startsWith('image/'));
    setFiles((a) => [...a, ...imgs]);
    const p = await Promise.all(imgs.map((x) => compressImage(x, 600, 0.7).catch(() => null)));
    setPreviews((a) => [...a, ...p.filter(Boolean)]);
  };
  const save = async () => {
    setBusy(true);
    const items = [];
    for (const file of files) {
      try { const imageId = await store.putImage(user, await compressImage(file)); items.push({ imageId }); } catch { /* skip */ }
    }
    if (!items.length && f.link.trim()) items.push({ imageId: '' });
    await onSave(items.map((it) => ({ ...it, link: f.link.trim(), source: f.link ? sourceOf(f.link) : 'Upload', note: f.note, clientId: f.clientId })), f.taskId);
    setBusy(false);
  };
  const open = tasks.filter((t) => !t.done && (!f.clientId || t.clientId === f.clientId));
  return (
    <Modal title="Save inspiration" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy || (!files.length && !f.link.trim())} onClick={save}>{busy ? <Spinner /> : null} Save</button></>}>
      <div className="stack">
        <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}
          onPaste={(e) => pick(e.clipboardData.files)} tabIndex={0}>
          <Icon name="image" size={22} />
          <div><strong>Screenshots or saved images</strong><div className="small muted">From your gallery, or paste/drag on a computer</div></div>
          <button type="button" className="btn small primary" onClick={() => ref.current?.click()}><Icon name="upload" size={14} /> Choose</button>
          <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
        </div>
        {previews.length > 0 && <div className="thumb-row">{previews.map((p, i) => <img key={i} src={p} alt="" />)}</div>}
        <Field label="Link (TikTok, Reel, Pin…)"><input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></Field>
        <Field label="What do you like about it?"><textarea rows="2" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. the type animation, the colour grading…" /></Field>
        <div className="grid-form">
          <Field label="For client (optional)">
            <select value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value, taskId: '' })}>
              <option value="">Any / not sure yet</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Attach to a task (optional)">
            <select value={f.taskId} onChange={(e) => setF({ ...f, taskId: e.target.value })}>
              <option value="">Not yet</option>{open.map((t) => <option key={t.id} value={t.id}>{t.title}{t.due ? ` · ${fmtDate(t.due)}` : ''}</option>)}
            </select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function InspoDetail({ user, item, clients, tasks, onPatch, onDelete, onClose, onCreateTask, onAttach }) {
  const img = useImage(user, item.imageId);
  const [clientId, setClientId] = useState(item.clientId || clients[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState(item.note || '');
  const [taskId, setTaskId] = useState('');
  const client = clients.find((c) => c.id === clientId);
  const r = item.ai?.[clientId];
  const usedIn = tasks.filter((t) => (t.inspoIds || []).includes(item.id));

  const adapt = async () => {
    setBusy(true); setErr('');
    try { const out = await AI.adaptInspiration(img, note, client); onPatch(item.id, { ai: { ...(item.ai || {}), [clientId]: out } }); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const fmt = r?.bestFormat ? (Object.keys(FORMATS).find((k) => r.bestFormat.toLowerCase().includes(k)) || 'single') : 'single';

  return (
    <Modal title="Inspiration" onClose={onClose} wide full
      footer={<><button className="btn danger-ghost" onClick={onDelete}>Delete</button><span className="spacer" />
        <button className="btn ghost" onClick={onClose}>Close</button></>}>
      <div className="inspo-detail">
        <div>
          {img ? <img src={img} alt="" className="inspo-full" /> : <div className="inspo-link-ph tall"><Icon name="link" size={26} /> {item.source}</div>}
          {/^https:\/\//.test(item.link || '') && <a className="btn small ghost mt" href={item.link} target="_blank" rel="noreferrer"><Icon name="link" size={13} /> Open on {item.source}</a>}
        </div>
        <div className="stack">
          <Field label="Your note"><textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== item.note && onPatch(item.id, { note })} /></Field>
          <Field label="Client">
            <select value={clientId} onChange={(e) => { setClientId(e.target.value); onPatch(item.id, { clientId: e.target.value }); }}>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <button className="btn primary" onClick={adapt} disabled={busy || !client}>{busy ? <Spinner /> : <Icon name="spark" size={14} />} {r ? 'Re-do' : 'How do I adapt this for'} {client?.name}?</button>
          {err && <div className="notice error">{err}</div>}
          {r && <dl className="ai-dl">
            {[['What works', r.whatWorks], ['Adapt it like this', r.adaptation], ['Visual direction', r.visualDirection], ['Best format', r.bestFormat], ['Best timing', r.bestTiming]].map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            {r.copyIdeas?.length > 0 && <div><dt>Headline ideas</dt><dd>{r.copyIdeas.map((c, i) => <div key={i} className="row gap-s between">{c}<CopyBtn text={c} label="" /></div>)}</dd></div>}
          </dl>}
          <div className="row gap-s wrap">
            <button className="btn soft" onClick={() => onCreateTask({ title: r?.suggestedTitle || note.slice(0, 60) || 'Design from inspiration', clientId, format: fmt, inspoIds: [item.id], copy: r?.copyIdeas?.[0] || '', designNotes: r ? `${r.adaptation}\n${r.visualDirection}` : note })}>
              <Icon name="plus" size={14} /> Turn into a task</button>
            <select className="small-select" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
              <option value="">Attach to existing task…</option>
              {tasks.filter((t) => !t.done && !(t.inspoIds || []).includes(item.id)).map((t) => <option key={t.id} value={t.id}>{t.client?.name ? t.client.name + ': ' : ''}{t.title}</option>)}
            </select>
            {taskId && <button className="btn small ghost" onClick={() => { onAttach(taskId, item.id); setTaskId(''); }}>Attach</button>}
          </div>
          {usedIn.length > 0 && <p className="small muted">Used in: {usedIn.map((t) => t.title).join(', ')}</p>}
        </div>
      </div>
    </Modal>
  );
}

export default function InspoBoard({ user, inspo, clients, tasks, onAdd, onPatch, onRemove, onCreateTask, onAttach }) {
  const [client, setClient] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(null);
  const list = [...inspo].filter((i) => !client || i.clientId === client).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const byId = Object.fromEntries(clients.map((c) => [c.id, c]));
  const current = open && inspo.find((i) => i.id === open);

  return (
    <div className="page page-wide">
      <header className="page-head">
        <div><h1>Inspiration</h1><p className="muted">Save what catches your eye, then let AI turn it into on-brand ideas</p></div>
        <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Save inspiration</button>
      </header>
      <div className="row gap-s wrap filters-row">
        <button className={`toggle-chip ${!client ? 'on' : ''}`} onClick={() => setClient('')}>All ({inspo.length})</button>
        {clients.map((c) => <button key={c.id} className={`toggle-chip ${client === c.id ? 'on' : ''}`} onClick={() => setClient(c.id)}>
          <ClientDot color={c.color} size={8} /> {c.name} ({inspo.filter((i) => i.clientId === c.id).length})</button>)}
      </div>
      {!list.length && <Empty title="Nothing saved yet" text="Screenshot anything on TikTok, Instagram or Pinterest that you'd like to recreate, and save it here. On a phone, tap Save inspiration and pick from your gallery."
        action={<button className="btn primary" onClick={() => setAdding(true)}>Save your first one</button>} />}
      <div className="masonry">
        {list.map((i) => {
          const used = tasks.filter((t) => (t.inspoIds || []).includes(i.id)).length;
          return (
            <button key={i.id} className="inspo-tile" onClick={() => setOpen(i.id)}>
              {i.imageId ? <StoredImg user={user} id={i.imageId} className="inspo-img" /> : <div className="inspo-link-ph"><Icon name="link" size={22} /> {i.source}</div>}
              <div className="inspo-body">
                {i.note && <p className="small clamp">{i.note}</p>}
                <div className="row gap-s wrap small muted">
                  {byId[i.clientId] && <span className="row gap-s"><ClientDot color={byId[i.clientId].color} size={8} />{byId[i.clientId].name}</span>}
                  <span>{i.source}</span>
                  {used > 0 && <span className="badge">In {used} task{used > 1 ? 's' : ''}</span>}
                  {i.ai && Object.keys(i.ai).length > 0 && <span className="badge"><Icon name="spark" size={11} /> AI ideas</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {adding && <AddInspo user={user} clients={clients} tasks={tasks} preset={{ clientId: client }}
        onClose={() => setAdding(false)} onSave={async (items, taskId) => { await onAdd(items, taskId); setAdding(false); }} />}
      {current && <InspoDetail user={user} item={current} clients={clients} tasks={tasks} onPatch={onPatch} onClose={() => setOpen(null)}
        onDelete={() => { onRemove(current); setOpen(null); }} onCreateTask={(p) => { setOpen(null); onCreateTask(p); }} onAttach={onAttach} />}
    </div>
  );
}
