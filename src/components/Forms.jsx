import { useState, useMemo } from 'react';
import { Modal, Field } from './ui';
import {
  FORMATS, STATUSES, PLATFORMS, CLIENT_COLORS, deliveryDate, fmtDate, fmtMinutes, addDays,
} from '../lib/logic';

/* ---------------- Task form ---------------- */
export function TaskForm({ task, clients, settings, onSave, onDelete, onClose }) {
  const isNew = !task?.id;
  const [f, setF] = useState(() => ({
    title: '', clientId: clients[0]?.id || '', format: 'single', platform: 'Instagram',
    postDate: '', deadline: '', status: 'todo', estMinutes: '', notes: '',
    waitingOnAssets: false, revisions: 0, deliveryLink: '',
    ...task,
  }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const client = clients.find((c) => c.id === f.clientId);
  const autoDue = useMemo(() => deliveryDate({ ...f, deadline: '' }, client, settings), [f, client, settings]);
  const defaultMins = settings.formatMinutes[f.format];

  const save = (e) => {
    e.preventDefault();
    const data = { ...f, estMinutes: f.estMinutes === '' ? null : Number(f.estMinutes), revisions: Number(f.revisions) || 0 };
    delete data.id; delete data.client; delete data.due; delete data.days; delete data.flag; delete data.done; delete data.est; delete data.remaining;
    onSave(data);
  };

  return (
    <Modal title={isNew ? 'New task' : 'Edit task'} onClose={onClose} wide
      footer={<>
        {!isNew && <button type="button" className="btn danger-ghost" onClick={onDelete}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" form="task-form">{isNew ? 'Add task' : 'Save'}</button>
      </>}>
      <form id="task-form" onSubmit={save} className="grid-form">
        <Field label="What needs designing?" full>
          <input required autoFocus value={f.title} onChange={set('title')} placeholder="e.g. Black Friday sale carousel" />
        </Field>
        <Field label="Client">
          <select value={f.clientId} onChange={set('clientId')}>
            <option value="">No client (personal)</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Format">
          <select value={f.format} onChange={set('format')}>
            {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Field label="Platform">
          <select value={f.platform} onChange={set('platform')}>
            {PLATFORMS.map((p) => <option key={p}>{p}</option>)}
          </select>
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
          hint={f.deadline ? <button type="button" className="link-btn" onClick={() => setF({ ...f, deadline: '' })}>Reset to automatic</button>
            : autoDue ? `Automatic: ${fmtDate(autoDue)} (${client?.leadDays ?? settings.defaultLeadDays}d before post)` : 'Set a post date or pick a date'}>
          <input type="date" value={f.deadline || autoDue || ''} onChange={set('deadline')} />
        </Field>
        <Field label="Estimated time (minutes)" hint={`Default for ${FORMATS[f.format].short.toLowerCase()}: ${fmtMinutes(defaultMins)}`}>
          <input type="number" min="5" step="5" value={f.estMinutes ?? ''} onChange={set('estMinutes')} placeholder={String(defaultMins)} />
        </Field>
        <Field label="Revision rounds">
          <input type="number" min="0" value={f.revisions} onChange={set('revisions')} />
        </Field>
        <Field label="Delivery / file link" full>
          <input type="url" value={f.deliveryLink} onChange={set('deliveryLink')} placeholder="Google Drive, Canva, Figma link…" />
        </Field>
        <Field label="Notes (copy, references, feedback)" full>
          <textarea rows="3" value={f.notes} onChange={set('notes')} />
        </Field>
        <label className="check full">
          <input type="checkbox" checked={!!f.waitingOnAssets} onChange={set('waitingOnAssets')} />
          <span>Waiting on brief, copy or assets from the social media manager</span>
        </label>
      </form>
    </Modal>
  );
}

/* ---------------- Client form ---------------- */
export function ClientForm({ client, settings, onSave, onDelete, onClose }) {
  const isNew = !client?.id;
  const [f, setF] = useState(() => ({
    name: '', industry: '', tone: '', brief: '', color: CLIENT_COLORS[Math.floor(Math.random() * CLIENT_COLORS.length)],
    leadDays: settings.defaultLeadDays, quotaCount: '', quotaPeriod: '',
    smm: '', smmContact: '', brandColors: '', brandFonts: '', brandLinks: '',
    ...client,
  }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const swatches = (f.brandColors || '').split(/[,\s]+/).filter((c) => /^#?[0-9a-f]{3,8}$/i.test(c)).map((c) => (c.startsWith('#') ? c : '#' + c));

  const save = (e) => {
    e.preventDefault();
    const data = { ...f, leadDays: Number(f.leadDays) || 0, quotaCount: f.quotaCount === '' ? null : Number(f.quotaCount) };
    delete data.id;
    onSave(data);
  };

  return (
    <Modal title={isNew ? 'New client' : `Edit ${client.name}`} onClose={onClose} wide
      footer={<>
        {!isNew && <button type="button" className="btn danger-ghost" onClick={onDelete}>Delete client</button>}
        <span className="spacer" />
        <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" form="client-form">{isNew ? 'Add client' : 'Save'}</button>
      </>}>
      <form id="client-form" onSubmit={save} className="grid-form">
        <Field label="Client / brand name">
          <input required autoFocus value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Industry">
          <input value={f.industry} onChange={set('industry')} placeholder="e.g. Beauty, Fintech, Food" />
        </Field>
        <Field label="Colour in the app" full>
          <div className="swatch-row">
            {CLIENT_COLORS.map((c) => (
              <button type="button" key={c} className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }}
                onClick={() => setF({ ...f, color: c })} aria-label={`Colour ${c}`} />
            ))}
          </div>
        </Field>
        <Field label="Brand tone" full hint="Used later for caption generation">
          <input value={f.tone} onChange={set('tone')} placeholder="e.g. Warm, playful, uses Pidgin sparingly" />
        </Field>
        <Field label="Short brief" full>
          <textarea rows="3" value={f.brief} onChange={set('brief')} placeholder="What they sell, who they talk to, what they care about" />
        </Field>

        <div className="form-section full">Deadlines & quota</div>
        <Field label="Deliver how many days before post?" hint={`Delivery deadline = post date − ${f.leadDays || 0} day(s)`}>
          <input type="number" min="0" max="14" value={f.leadDays} onChange={set('leadDays')} />
        </Field>
        <Field label="Deliverable quota (optional)">
          <div className="row gap-s">
            <input type="number" min="1" value={f.quotaCount ?? ''} onChange={set('quotaCount')} placeholder="e.g. 12" style={{ width: 90 }} />
            <select value={f.quotaPeriod} onChange={set('quotaPeriod')}>
              <option value="">No quota</option>
              <option value="week">per week</option>
              <option value="month">per month</option>
            </select>
          </div>
        </Field>

        <div className="form-section full">Social media manager</div>
        <Field label="Name">
          <input value={f.smm} onChange={set('smm')} />
        </Field>
        <Field label="WhatsApp / email">
          <input value={f.smmContact} onChange={set('smmContact')} />
        </Field>

        <div className="form-section full">Brand notes</div>
        <Field label="Brand colours (hex, comma separated)">
          <input value={f.brandColors} onChange={set('brandColors')} placeholder="#0B3D91, #FFC107" />
          {swatches.length > 0 && <div className="swatch-row small">{swatches.map((c) => <span key={c} className="swatch-static" style={{ background: c }} title={c} />)}</div>}
        </Field>
        <Field label="Fonts">
          <input value={f.brandFonts} onChange={set('brandFonts')} placeholder="Montserrat, Inter" />
        </Field>
        <Field label="Design guide" full hint="Logo rules, do's and don'ts, sizes. Imported brand-guide tabs land here.">
          <textarea rows="4" value={f.designGuide || ''} onChange={set('designGuide')} />
        </Field>
        <Field label="Brand kit & approved designs (links)" full hint="One per line: Drive folder, Canva brand kit, past approved posts">
          <textarea rows="2" value={f.brandLinks} onChange={set('brandLinks')} />
        </Field>
      </form>
    </Modal>
  );
}

export const nextWeekday = (k) => addDays(k, 1);
