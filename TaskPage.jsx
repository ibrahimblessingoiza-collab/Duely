import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Field, Icon, Tabs, CopyBtn, Spinner, StoredImg, FormatTag, FlagTag, ClientDot } from './ui';
import {
  FORMATS, STATUSES, PLATFORMS, deliveryDate, fmtDate, fmtMinutes, APP_NAME,
} from '../lib/logic';
import { REMINDER_OPTIONS, buildIcs, saveFile, googleCalendarLink, compressImage, svgToDataUrl } from '../lib/files';
import * as AI from '../lib/ai';
import * as store from '../lib/store';

const STRIP = ['id', 'client', 'due', 'days', 'flag', 'done', 'est', 'remaining', 'missing'];

export default function TaskPage({ user, task, clients, settings, inspo, onSave, onDelete, onClose, onPatch, onAddInspo, startTab }) {
  const isNew = !task?.id;
  const [tab, setTab] = useState(startTab || 'details');
  const [f, setF] = useState(() => ({
    title: '', clientId: clients[0]?.id || '', format: 'single', platform: 'Instagram',
    postDate: '', deadline: '', status: 'todo', estMinutes: '', notes: '',
    waitingOnAssets: false, revisions: 0, deliveryLink: '',
    copy: '', caption: '', designNotes: '', refLinks: '', checklist: [], inspoIds: [],
    reminders: settings.reminders, ai: {},
    ...task,
  }));
  const [dirty, setDirty] = useState(false);
  const upd = (patch) => { setF((x) => ({ ...x, ...patch })); setDirty(true); };
  const set = (k) => (e) => upd({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const client = clients.find((c) => c.id === f.clientId);
  const autoDue = useMemo(() => deliveryDate({ ...f, deadline: '' }, client, settings), [f, client, settings]);
  const due = f.deadline || autoDue;
  const linked = (f.inspoIds || []).map((id) => inspo.find((i) => i.id === id)).filter(Boolean);

  const clean = (data) => {
    const d = { ...data, estMinutes: data.estMinutes === '' || data.estMinutes === null ? null : Number(data.estMinutes), revisions: Number(data.revisions) || 0 };
    STRIP.forEach((k) => delete d[k]);
    return d;
  };
  const save = (e) => { e?.preventDefault(); if (!f.title.trim()) { setTab('details'); return; } onSave(clean(f)); };

  // AI results are saved straight away on existing tasks so nothing is lost on a weak network.
  const setAi = (key, value) => {
    const ai = { ...(f.ai || {}), [key]: value };
    setF((x) => ({ ...x, ai }));
    if (!isNew) onPatch(task.id, { ai });
  };

  const calendarFile = () => saveFile(`${f.title.slice(0, 40).replace(/[^\w -]/g, '') || 'task'}.ics`,
    buildIcs([{ ...f, id: task?.id || 'new', due, client }], APP_NAME), 'text/calendar');

  const missingCopy = !f.copy && f.format !== 'other';

  return (
    <Modal title={isNew ? 'New task' : f.title || 'Task'} onClose={onClose} wide full
      footer={<>
        {!isNew && <button type="button" className="btn danger-ghost" onClick={onDelete}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
        <button className="btn primary" onClick={save}>{isNew ? 'Add task' : dirty ? 'Save changes' : 'Saved'}</button>
      </>}>
      <div className="task-head">
        {client && <span className="client-name"><ClientDot color={client.color} /> {client.name}</span>}
        <FormatTag format={f.format} />
        {due && <span className="meta small">Deliver {fmtDate(due)}</span>}
        {!isNew && <FlagTag flag={task.flag} days={task.days} />}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        ['details', 'Details'],
        ['brief', 'Copy & brief', missingCopy ? '!' : null],
        ['inspo', 'Inspiration', linked.length || null],
        ['ai', <><Icon name="spark" size={14} /> AI help</>],
      ]} />

      {tab === 'details' && (
        <form onSubmit={save} className="grid-form">
          <Field label="What needs designing?" full>
            <input required autoFocus={isNew} value={f.title} onChange={set('title')} placeholder="e.g. Black Friday sale carousel" />
          </Field>
          <Field label="Client">
            <select value={f.clientId} onChange={set('clientId')}>
              <option value="">No client (personal)</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Format">
            <div className="seg fmt-seg">
              {Object.entries(FORMATS).map(([k, v]) => (
                <button type="button" key={k} className={f.format === k ? 'on' : ''} onClick={() => upd({ format: k })}>{v.icon} {v.short}</button>
              ))}
            </div>
          </Field>
          <Field label="Platform">
            <select value={f.platform} onChange={set('platform')}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select>
          </Field>
          <Field label="Status">
            <select value={f.status} onChange={set('status')}>
              {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Post date" hint="When the SMM will publish it">
            <input type="date" value={f.postDate} onChange={set('postDate')} />
          </Field>
          <Field label="Delivery deadline"
            hint={f.deadline ? <button type="button" className="link-btn" onClick={() => upd({ deadline: '' })}>Reset to automatic</button>
              : autoDue ? `Automatic: ${fmtDate(autoDue)}` : 'Set a post date or pick a date'}>
            <input type="date" value={due || ''} onChange={set('deadline')} />
          </Field>
          <Field label="Estimated time (minutes)" hint={`Default for ${FORMATS[f.format].short.toLowerCase()}: ${fmtMinutes(settings.formatMinutes[f.format])}`}>
            <input type="number" min="5" step="5" value={f.estMinutes ?? ''} onChange={set('estMinutes')} placeholder={String(settings.formatMinutes[f.format])} />
          </Field>
          <Field label="Revision rounds">
            <input type="number" min="0" value={f.revisions} onChange={set('revisions')} />
          </Field>
          <label className="check full">
            <input type="checkbox" checked={!!f.waitingOnAssets} onChange={set('waitingOnAssets')} />
            <span>Waiting on brief, copy or assets from the social media manager</span>
          </label>

          <div className="form-section full">Checklist</div>
          <Checklist items={f.checklist || []} onChange={(checklist) => upd({ checklist })} format={f.format} />

          <div className="form-section full">Reminders</div>
          <div className="full chip-row">
            {REMINDER_OPTIONS.map((o) => {
              const on = (f.reminders || []).includes(o.key);
              return <button type="button" key={o.key} className={`toggle-chip ${on ? 'on' : ''}`}
                onClick={() => upd({ reminders: on ? f.reminders.filter((x) => x !== o.key) : [...(f.reminders || []), o.key] })}>
                {on && <Icon name="check" size={12} />} {o.label}</button>;
            })}
          </div>
          {due && <div className="full row gap-s wrap">
            <button type="button" className="btn small soft" onClick={calendarFile}><Icon name="bell" size={13} /> Add to phone calendar</button>
            <a className="btn small ghost" href={googleCalendarLink({ ...f, due, client })} target="_blank" rel="noreferrer">Google Calendar</a>
            <span className="small muted">Calendar reminders ring even when the app is closed or offline.</span>
          </div>}

          <div className="form-section full">Delivery</div>
          <Field label="Final file link" full>
            <input type="url" value={f.deliveryLink} onChange={set('deliveryLink')} placeholder="Google Drive, Canva, Figma link…" />
          </Field>
          <Field label="My notes" full>
            <textarea rows="2" value={f.notes} onChange={set('notes')} placeholder="Feedback, file names, anything to remember" />
          </Field>
        </form>
      )}

      {tab === 'brief' && (
        <div className="grid-form">
          {missingCopy && <div className="notice warn full"><Icon name="alert" size={16} />
            <span>No copy yet. Chase the SMM, or let AI draft some in the <button className="link-btn" onClick={() => setTab('ai')}>AI help</button> tab.</span></div>}
          <Field label={f.format === 'carousel' ? 'On-design copy (slide by slide)' : f.format === 'motion' ? 'On-screen text / script' : 'On-design copy'} full>
            <textarea rows="5" value={f.copy} onChange={set('copy')} placeholder={f.format === 'carousel' ? 'Slide 1: …\nSlide 2: …' : 'Headline, subtext, call to action'} />
            {f.copy && <div className="row gap-s"><CopyBtn text={f.copy} /></div>}
          </Field>
          <Field label="Caption" full>
            <textarea rows="3" value={f.caption} onChange={set('caption')} />
            {f.caption && <div className="row gap-s"><CopyBtn text={f.caption} /></div>}
          </Field>
          <Field label="Design notes from the calendar / SMM" full>
            <textarea rows="3" value={f.designNotes} onChange={set('designNotes')} />
          </Field>
          <Field label="Reference links (one per line)" full>
            <textarea rows="2" value={f.refLinks} onChange={set('refLinks')} placeholder="https://…" />
          </Field>
          {client && (
            <div className="brand-box full">
              <div className="row between"><strong>{client.name} brand notes</strong><span className="small muted">Edit in Clients</span></div>
              <Swatches value={client.brandColors} />
              {client.brandFonts && <div className="small"><span className="muted">Fonts:</span> {client.brandFonts}</div>}
              {client.tone && <div className="small"><span className="muted">Tone:</span> {client.tone}</div>}
              {client.designGuide && <div className="guide-text small">{client.designGuide}</div>}
              {(client.brandLinks || '').split('\n').filter(Boolean).map((l) => (
                /^https:\/\//.test(l.trim()) ? <a key={l} className="brand-link" href={l.trim()} target="_blank" rel="noreferrer"><Icon name="link" size={13} /> {l}</a> : <span key={l} className="small">{l}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'inspo' && (
        <InspoTab user={user} linked={linked} all={inspo} f={f} client={client}
          onLink={(ids) => upd({ inspoIds: ids })} onAddInspo={onAddInspo} />
      )}

      {tab === 'ai' && <AiTab user={user} f={f} client={client} linked={linked} setAi={setAi} upd={upd} />}
    </Modal>
  );
}

/* ---------------- checklist ---------------- */
const PRESETS = {
  single: ['1080x1350 feed (4:5)', '1080x1080 square', '1080x1920 story'],
  carousel: ['Cover slide', 'All slides exported', '1080x1350 (4:5)', 'PDF version for LinkedIn'],
  motion: ['Storyboard', 'Animation', 'Music / SFX', 'Captions burned in', '9:16 export', '1:1 export'],
  other: [],
};
function Checklist({ items, onChange, format }) {
  const [txt, setTxt] = useState('');
  const add = (t) => { if (t.trim()) onChange([...items, { text: t.trim(), done: false }]); };
  return (
    <div className="full checklist">
      {items.map((it, i) => (
        <label key={i} className={`check-item ${it.done ? 'done' : ''}`}>
          <input type="checkbox" checked={it.done} onChange={() => onChange(items.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
          <span>{it.text}</span>
          <button type="button" className="icon-btn tiny" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="x" size={13} /></button>
        </label>
      ))}
      <div className="row gap-s">
        <input value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Add a step or size…"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(txt); setTxt(''); } }} />
        <button type="button" className="btn small ghost" onClick={() => { add(txt); setTxt(''); }}>Add</button>
      </div>
      {!items.length && PRESETS[format]?.length > 0 && (
        <button type="button" className="link-btn" onClick={() => onChange(PRESETS[format].map((t) => ({ text: t, done: false })))}>
          Use the usual {FORMATS[format].short.toLowerCase()} checklist
        </button>
      )}
    </div>
  );
}

export function Swatches({ value }) {
  const sw = (value || '').split(/[,\s]+/).filter((c) => /^#?[0-9a-f]{3,8}$/i.test(c)).map((c) => (c.startsWith('#') ? c : '#' + c));
  if (!sw.length) return null;
  return <div className="swatch-row">{sw.map((x) => (
    <button key={x} type="button" className="swatch-copy" title="Copy hex" onClick={() => navigator.clipboard?.writeText(x).catch(() => {})}>
      <span className="swatch-static" style={{ background: x }} /> {x}
    </button>))}</div>;
}

/* ---------------- inspiration tab ---------------- */
function InspoTab({ user, linked, all, f, client, onLink, onAddInspo }) {
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState('');
  const [picking, setPicking] = useState(false);

  const upload = async (files) => {
    setBusy(true);
    const ids = [];
    for (const file of files) {
      try {
        const data = await compressImage(file);
        const imageId = await store.putImage(user, data);
        const id = await onAddInspo({ imageId, note: '', source: 'Upload', link: '', clientId: f.clientId || '' });
        ids.push(id);
      } catch { /* skip bad file */ }
    }
    onLink([...(f.inspoIds || []), ...ids]);
    setBusy(false);
  };
  const addLink = async () => {
    if (!/^https?:\/\//i.test(link.trim())) return;
    const src = /tiktok/i.test(link) ? 'TikTok' : /instagram/i.test(link) ? 'Instagram' : /pinterest|pin\.it/i.test(link) ? 'Pinterest' : 'Link';
    const id = await onAddInspo({ imageId: '', note: '', source: src, link: link.trim(), clientId: f.clientId || '' });
    onLink([...(f.inspoIds || []), id]);
    setLink('');
  };
  const others = all.filter((i) => !(f.inspoIds || []).includes(i.id) && (!f.clientId || !i.clientId || i.clientId === f.clientId));

  return (
    <div className="stack">
      <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files].filter((x) => x.type.startsWith('image/'))); }}
        onPaste={(e) => { const imgs = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/')); if (imgs.length) upload(imgs); }} tabIndex={0}>
        <Icon name="image" size={22} />
        <div><strong>Add screenshots from TikTok, Instagram, Pinterest…</strong>
          <div className="small muted">Tap to pick from your gallery, drag images here, or paste.</div></div>
        <button type="button" className="btn small primary" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? <Spinner /> : <Icon name="upload" size={14} />} Upload</button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload([...e.target.files])} />
      </div>
      <div className="row gap-s">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste a link to a TikTok, Reel or Pin" />
        <button type="button" className="btn ghost" onClick={addLink}>Save link</button>
      </div>
      {linked.length ? (
        <div className="inspo-grid">
          {linked.map((i) => (
            <div key={i.id} className="inspo-card">
              {i.imageId ? <StoredImg user={user} id={i.imageId} className="inspo-img" /> : <div className="inspo-link-ph"><Icon name="link" size={22} /> {i.source}</div>}
              <div className="inspo-body">
                {i.note && <p className="small">{i.note}</p>}
                {/^https:\/\//.test(i.link || '') && <a className="small" href={i.link} target="_blank" rel="noreferrer">Open on {i.source}</a>}
                <button type="button" className="link-btn" onClick={() => onLink(f.inspoIds.filter((x) => x !== i.id))}>Remove from task</button>
              </div>
            </div>
          ))}
        </div>
      ) : <p className="muted small">No inspiration on this task yet. Added images are used by the AI for visual direction and image prompts.</p>}
      {others.length > 0 && (
        <div>
          <button type="button" className="btn small ghost" onClick={() => setPicking(!picking)}>{picking ? 'Hide' : 'Pick from your inspiration board'} ({others.length})</button>
          {picking && <div className="inspo-grid small-grid">
            {others.map((i) => (
              <button type="button" key={i.id} className="inspo-pick" onClick={() => onLink([...(f.inspoIds || []), i.id])}>
                {i.imageId ? <StoredImg user={user} id={i.imageId} className="inspo-img" /> : <div className="inspo-link-ph"><Icon name="link" /> {i.source}</div>}
                <span className="small">{i.note || i.source}</span>
              </button>
            ))}
          </div>}
        </div>
      )}
      {client && <p className="small muted">Showing board items for {client.name} and untagged ones.</p>}
    </div>
  );
}

/* ---------------- AI tab ---------------- */
function useImages(user, items) {
  return async () => {
    const out = [];
    for (const i of items) { if (i.imageId) { const d = await store.getImage(user, i.imageId); if (d) out.push(d); } }
    return out;
  };
}

function AiCard({ title, desc, action, busy, error, children, highlight }) {
  return (
    <section className={`ai-card ${highlight ? 'hl' : ''}`}>
      <div className="row between gap-s">
        <div><h3>{title}</h3><p className="small muted">{desc}</p></div>
        {action}
      </div>
      {busy && <div className="ai-busy"><Spinner /> Thinking…</div>}
      {error && <div className="notice error">{error}</div>}
      {children}
    </section>
  );
}

function AiTab({ user, f, client, linked, setAi, upd }) {
  const [busy, setBusy] = useState({});
  const [err, setErr] = useState({});
  const [tool, setTool] = useState(AI.PROMPT_TOOLS[0]);
  const [imgOut, setImgOut] = useState(null);
  const loadImgs = useImages(user, linked);
  const ai = f.ai || {};

  const run = async (key, fn) => {
    setBusy((b) => ({ ...b, [key]: true })); setErr((e) => ({ ...e, [key]: null }));
    try { await fn(); } catch (e) { setErr((x) => ({ ...x, [key]: e.message || String(e) })); }
    setBusy((b) => ({ ...b, [key]: false }));
  };
  const btn = (key, label, fn, has) => (
    <button type="button" className={`btn small ${has ? 'ghost' : 'primary'}`} disabled={busy[key]} onClick={() => run(key, fn)}>
      <Icon name="spark" size={13} /> {has ? 'Regenerate' : label}
    </button>
  );
  const needsTitle = !f.title?.trim();

  if (needsTitle) return <p className="muted">Give the task a title in Details first, so the AI knows what it's designing.</p>;

  return (
    <div className="stack ai-stack">
      <p className="small muted">The AI uses the task details, copy, design notes, the client's tone and brand notes{linked.length ? `, plus ${linked.length} inspiration image${linked.length > 1 ? 's' : ''}` : ''}. Results are saved on the task.</p>

      <AiCard title={f.copy ? 'Alternative copy' : 'No copy? Get copy suggestions'} highlight={!f.copy}
        desc={f.format === 'carousel' ? 'Slide-by-slide text for the design' : f.format === 'motion' ? 'Scene-by-scene on-screen text' : 'Headline, subtext and call to action'}
        action={btn('copy', 'Suggest copy', async () => setAi('copy', await AI.suggestCopy(f, client)), ai.copy)} busy={busy.copy} error={err.copy}>
        {ai.copy && <CopyResult r={ai.copy} onUse={(text) => upd({ copy: text })} />}
      </AiCard>

      <AiCard title="Captions" desc={`${f.format === 'single' ? 4 : 2} caption options in the brand's voice`}
        action={btn('captions', 'Write captions', async () => setAi('captions', await AI.captions(f, client)), ai.captions)} busy={busy.captions} error={err.captions}>
        {ai.captions?.captions?.map((c, i) => (
          <div key={i} className="ai-item">
            <div className="small muted">{c.angle}</div>
            <p className="pre">{c.text}</p>
            <div className="row gap-s"><CopyBtn text={c.text} /><button type="button" className="btn small soft" onClick={() => upd({ caption: c.text })}>Use as caption</button></div>
          </div>
        ))}
      </AiCard>

      <AiCard title="Visual direction" desc="Concept, layout, colours, type and the fastest way to build it"
        action={btn('direction', 'Get direction', async () => setAi('direction', await AI.designDirection(f, client, await loadImgs())), ai.direction)} busy={busy.direction} error={err.direction}>
        {ai.direction && <dl className="ai-dl">{Object.entries(ai.direction).map(([k, v]) => (
          <div key={k}><dt>{k.replace(/([A-Z])/g, ' $1')}</dt><dd>{Array.isArray(v) ? v.join(' · ') : String(v)}</dd></div>))}</dl>}
      </AiCard>

      <AiCard title="AI image prompt" desc={linked.length ? 'Recreates the feel of your inspiration, on-brand' : 'Add inspiration images for a closer match'}
        action={<div className="row gap-s wrap">
          <select className="small-select" value={tool} onChange={(e) => setTool(e.target.value)}>{AI.PROMPT_TOOLS.map((t) => <option key={t}>{t}</option>)}</select>
          {btn('prompt', 'Write prompt', async () => setAi('prompt', { ...(await AI.imagePrompt(f, client, await loadImgs(), tool)), tool }), ai.prompt)}
        </div>} busy={busy.prompt} error={err.prompt}>
        {ai.prompt && <div className="ai-item">
          <div className="small muted">For {ai.prompt.tool} · {ai.prompt.aspectRatio}</div>
          <p className="pre prompt-box">{ai.prompt.prompt}</p>
          {ai.prompt.negative && <p className="small"><span className="muted">Avoid:</span> {ai.prompt.negative}</p>}
          {ai.prompt.tips?.length > 0 && <ul className="small tips">{ai.prompt.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>}
          <CopyBtn text={ai.prompt.prompt} label="Copy prompt" />
        </div>}
      </AiCard>

      <AiCard title="Layout mockup" desc="A quick visual of how it could look, to react to before opening Canva or Figma"
        action={btn('mockup', 'Draw mockup', async () => setAi('mockup', await AI.mockupSvg(f, client, await loadImgs())), ai.mockup)} busy={busy.mockup} error={err.mockup}>
        {ai.mockup && <div className="mockup-wrap"><img src={svgToDataUrl(ai.mockup)} alt="AI layout mockup" className="mockup" /></div>}
        <GeminiImage f={f} prompt={ai.prompt?.prompt} loadImgs={loadImgs} out={imgOut} setOut={setImgOut} />
      </AiCard>
    </div>
  );
}

function GeminiImage({ f, prompt, loadImgs, out, setOut }) {
  const [ok, setOk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { AI.canGenerateImages().then(setOk); }, []);
  if (ok === null) return null;
  if (!ok) return <p className="small muted">Full image generation (Gemini) switches on in the live app once Firebase is connected.</p>;
  const go = async () => {
    setBusy(true); setErr(null);
    try { setOut(await AI.generateImage(prompt || `A finished social media ${f.format} design: ${f.title}. ${f.copy || ''}`, await loadImgs())); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <button type="button" className="btn small soft" onClick={go} disabled={busy}>{busy ? <Spinner /> : <Icon name="image" size={13} />} Generate an image with Gemini</button>
      {err && <div className="notice error">{err}</div>}
      {out && <img src={out} alt="Generated" className="mockup" />}
    </div>
  );
}

function CopyResult({ r, onUse }) {
  if (r.slides) {
    const text = r.slides.map((s) => `Slide ${s.slide}: ${s.headline}${s.body ? ' | ' + s.body : ''}`).join('\n');
    return <div className="ai-item">
      {r.slides.map((s) => <p key={s.slide} className="small"><strong>Slide {s.slide}:</strong> {s.headline}{s.body && <span className="muted"> · {s.body}</span>}</p>)}
      {r.note && <p className="small muted">{r.note}</p>}
      <div className="row gap-s"><CopyBtn text={text} /><button type="button" className="btn small soft" onClick={() => onUse(text)}>Use as copy</button></div>
    </div>;
  }
  if (r.scenes) {
    const text = r.scenes.map((s) => `${s.time}: ${s.onScreenText} (${s.visual})`).join('\n');
    return <div className="ai-item">
      {r.scenes.map((s, i) => <p key={i} className="small"><strong>{s.time}</strong> {s.onScreenText} <span className="muted">· {s.visual}</span></p>)}
      <div className="row gap-s"><CopyBtn text={text} /><button type="button" className="btn small soft" onClick={() => onUse(text)}>Use as script</button></div>
    </div>;
  }
  return (r.options || []).map((o, i) => {
    const text = [o.headline, o.subtext, o.cta].filter(Boolean).join('\n');
    return <div key={i} className="ai-item">
      <p><strong>{o.headline}</strong></p>{o.subtext && <p className="small">{o.subtext}</p>}{o.cta && <p className="small muted">CTA: {o.cta}</p>}
      <div className="row gap-s"><CopyBtn text={text} /><button type="button" className="btn small soft" onClick={() => onUse(text)}>Use this</button></div>
    </div>;
  });
}
