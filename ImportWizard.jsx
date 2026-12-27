import { useMemo, useRef, useState } from 'react';
import { Modal, Icon, Spinner, FormatTag } from './ui';
import { FORMATS, PLATFORMS, fmtDate, CLIENT_COLORS } from '../lib/logic';
import {
  FIELDS, readWorkbook, readPasted, findHeaderRow, guessMapping, buildRows, looksLikeCalendar,
  sheetAsText, sampleWorkbook, defaultMonth,
} from '../lib/importer';
import * as AI from '../lib/ai';

const cellText = (v) => (v instanceof Date ? v.toDateString() : String(v ?? '').trim());

export default function ImportWizard({ clients, tasks, settings, onImport, onClose }) {
  const [step, setStep] = useState('source');
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [newClient, setNewClient] = useState('');
  const [sheets, setSheets] = useState([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [headerIdx, setHeaderIdx] = useState(0);
  const [map, setMap] = useState({});
  const [dateOrder, setDateOrder] = useState(settings.dateOrder || 'DMY');
  const [month, setMonth] = useState(defaultMonth());
  const [keepExtra, setKeepExtra] = useState(true);
  const [rows, setRows] = useState([]);
  const [guideTabs, setGuideTabs] = useState({}); // sheetIdx -> {use, text}
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [fileName, setFileName] = useState('');
  const fileRef = useRef(null);

  const sheet = sheets[sheetIdx];
  const headers = useMemo(() => (sheet?.rows[headerIdx] || []).map((h, i) => cellText(h) || `Column ${i + 1}`), [sheet, headerIdx]);

  const load = (parsed, name) => {
    if (!parsed.length) { setErr('That file looks empty.'); return; }
    setSheets(parsed); setFileName(name); setErr('');
    const cal = parsed.findIndex((s) => looksLikeCalendar(s.rows));
    const idx = cal >= 0 ? cal : 0;
    setSheetIdx(idx);
    const g = {};
    parsed.forEach((s, i) => { if (i !== idx && !looksLikeCalendar(s.rows)) g[i] = { use: true, text: sheetAsText(s.rows) }; });
    setGuideTabs(g);
    prepare(parsed[idx]);
    setStep('map');
  };
  const prepare = (s) => {
    const h = findHeaderRow(s.rows);
    setHeaderIdx(h);
    setMap(guessMapping((s.rows[h] || []).map(cellText), s.rows.slice(h + 1), dateOrder));
  };
  const onFile = async (file) => {
    if (!file) return;
    try { load(readWorkbook(await file.arrayBuffer()), file.name); }
    catch { setErr('Could not read that file. Save it as .xlsx or .csv and try again.'); }
  };

  const aiMap = async () => {
    setBusy('map'); setErr('');
    try {
      const sample = sheet.rows.slice(headerIdx + 1, headerIdx + 13).map((r) => r.map(cellText));
      const m = await AI.mapSheetWithAI(headers, sample);
      const next = {};
      FIELDS.forEach(([k]) => { next[k] = Number.isInteger(m[k]) && m[k] < headers.length ? m[k] : null; });
      setMap(next);
      if (m.dateOrder === 'MDY' || m.dateOrder === 'DMY') setDateOrder(m.dateOrder);
    } catch (e) { setErr(e.message); }
    setBusy('');
  };

  const toReview = () => {
    if (map.date === null || map.date === undefined) { setErr('Pick which column holds the post date.'); return; }
    const built = buildRows(sheet.rows, headerIdx, map, { dateOrder, month, keepExtra });
    // flag duplicates already in the app
    const cid = clientId;
    built.forEach((r) => {
      r.dup = tasks.some((t) => t.clientId === cid && t.postDate === r.date && t.title.toLowerCase() === r.title.toLowerCase());
      if (r.dup) r.include = false;
    });
    setRows(built); setErr(''); setStep('review');
  };

  const aiFormats = async () => {
    setBusy('fmt'); setErr('');
    try {
      const targets = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.include && !r.formatSure);
      const items = targets.map(({ r }) => [r.formatRaw, r.platform, r.title, r.copy.slice(0, 120), r.designNotes.slice(0, 120)].filter(Boolean).join(' | '));
      if (!items.length) { setBusy(''); return; }
      const out = await AI.classifyFormats(items);
      setRows((rs) => rs.map((r, i) => {
        const t = targets.findIndex((x) => x.i === i);
        if (t < 0) return r;
        const v = out[t];
        if (v === 'skip') return { ...r, include: false, aiNote: 'AI: not a design task' };
        return FORMATS[v] ? { ...r, format: v, formatSure: true, aiNote: 'AI checked' } : r;
      }));
    } catch (e) { setErr(e.message); }
    setBusy('');
  };

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.include);
  const counts = Object.keys(FORMATS).map((k) => [k, chosen.filter((r) => r.format === k).length]).filter(([, n]) => n);
  const unsure = chosen.filter((r) => !r.formatSure).length;

  const doImport = async () => {
    setBusy('import'); setErr('');
    try {
      const guides = [];
      for (const [i, g] of Object.entries(guideTabs)) {
        if (!g.use) continue;
        let text = g.text;
        if (g.ai) { try { text = await AI.brandGuideFromSheet(g.text); } catch { /* keep raw */ } }
        guides.push(`From "${sheets[i].name}" tab:\n${text}`);
      }
      await onImport({
        clientId, newClient: newClient.trim(), guides,
        rows: chosen.map((r) => ({
          title: r.title, format: r.format, platform: PLATFORMS.includes(r.platform) ? r.platform : (r.platform ? 'Other' : 'Instagram'),
          postDate: r.date || '', copy: r.copy, caption: r.caption,
          designNotes: [r.designNotes, r.time && `Post time: ${r.time}`, r.platform && !PLATFORMS.includes(r.platform) && `Platform: ${r.platform}`, ...r.extra].filter(Boolean).join('\n'),
          refLinks: r.link, clientName: r.clientName,
        })),
        source: fileName,
      });
    } catch (e) { setErr(e.message || String(e)); setBusy(''); }
  };

  return (
    <Modal title="Import a content calendar" onClose={onClose} wide full
      footer={<>
        {step !== 'source' && <button className="btn ghost" onClick={() => setStep(step === 'review' ? 'map' : 'source')}>Back</button>}
        <span className="spacer" />
        {step === 'map' && <button className="btn primary" onClick={toReview}>Preview tasks</button>}
        {step === 'review' && <button className="btn primary" disabled={!chosen.length || busy === 'import'} onClick={doImport}>
          {busy === 'import' ? <Spinner /> : null} Import {chosen.length} task{chosen.length === 1 ? '' : 's'}</button>}
      </>}>
      <ol className="steps">
        {['Upload', 'Match columns', 'Check & import'].map((s, i) => (
          <li key={s} className={['source', 'map', 'review'].indexOf(step) >= i ? 'on' : ''}>{s}</li>))}
      </ol>
      {err && <div className="notice error">{err}</div>}

      {step === 'source' && (
        <div className="stack">
          <div className="grid-form">
            <label className="field">
              <span className="field-label">Which client is this calendar for?</span>
              <select value={newClient ? '__new' : clientId} onChange={(e) => { if (e.target.value === '__new') { setNewClient(' '); } else { setNewClient(''); setClientId(e.target.value); } }}>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="__new">+ New client…</option>
                <option value="">The sheet has a client column</option>
              </select>
            </label>
            {newClient !== '' && <label className="field"><span className="field-label">New client name</span>
              <input autoFocus value={newClient.trimStart()} onChange={(e) => setNewClient(e.target.value)} placeholder="e.g. Bloom Skincare" /></label>}
          </div>
          <div className="drop big" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}>
            <Icon name="file" size={26} />
            <div><strong>Upload the sheet the social media manager sent</strong>
              <div className="small muted">Excel (.xlsx, .xls) or .csv. Messy is fine: extra title rows, merged dates, mixed date styles, "Static" / "Slides" / "Reel" wording.</div></div>
            <button className="btn primary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} /> Choose file</button>
            <input ref={fileRef} type="file" hidden accept=".xlsx,.xls,.csv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => onFile(e.target.files[0])} />
          </div>
          <details className="paste">
            <summary>Or paste straight from Google Sheets</summary>
            <textarea rows="5" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Select the cells in Google Sheets, copy, and paste here (include the header row)" />
            <button className="btn small ghost" disabled={!paste.trim()} onClick={() => load(readPasted(paste), 'Pasted cells')}>Use pasted cells</button>
          </details>
          <button className="link-btn left" onClick={() => load(readWorkbook(sampleWorkbook()), 'Sample messy calendar.xlsx')}>Try it with a sample messy sheet</button>
        </div>
      )}

      {step === 'map' && sheet && (
        <div className="stack">
          <div className="row gap-s wrap">
            <span className="small muted"><Icon name="file" size={13} /> {fileName}</span>
            {sheets.length > 1 && <select className="small-select" value={sheetIdx} onChange={(e) => { const i = +e.target.value; setSheetIdx(i); prepare(sheets[i]); }}>
              {sheets.map((s, i) => <option key={i} value={i}>Tab: {s.name}</option>)}
            </select>}
            <select className="small-select" value={headerIdx} onChange={(e) => { const h = +e.target.value; setHeaderIdx(h); setMap(guessMapping(sheet.rows[h].map(cellText), sheet.rows.slice(h + 1), dateOrder)); }}>
              {sheet.rows.slice(0, 15).map((r, i) => <option key={i} value={i}>Headers on row {i + 1}: {r.map(cellText).filter(Boolean).slice(0, 3).join(', ').slice(0, 40)}</option>)}
            </select>
            <button className="btn small soft" onClick={aiMap} disabled={busy === 'map'}>{busy === 'map' ? <Spinner /> : <Icon name="spark" size={13} />} Let AI match the columns</button>
          </div>
          <p className="small muted">I've guessed which column is which. Fix anything that's wrong.</p>
          <div className="map-grid">
            {FIELDS.map(([k, label]) => {
              const i = map[k];
              const sample = i !== null && i !== undefined ? sheet.rows.slice(headerIdx + 1).map((r) => cellText(r[i])).find(Boolean) : '';
              return (
                <label key={k} className={`map-row ${i !== null && i !== undefined ? 'set' : ''}`}>
                  <span className="field-label">{label}{k === 'date' && ' *'}</span>
                  <select value={i ?? ''} onChange={(e) => setMap({ ...map, [k]: e.target.value === '' ? null : +e.target.value })}>
                    <option value="">Not in this sheet</option>
                    {headers.map((h, ci) => <option key={ci} value={ci}>{h}</option>)}
                  </select>
                  <span className="map-sample small muted">{sample ? `e.g. ${sample.slice(0, 60)}` : ''}</span>
                </label>
              );
            })}
          </div>
          <div className="row gap-s wrap small">
            <label className="row gap-s">Dates like 03/04 mean
              <select className="small-select" value={dateOrder} onChange={(e) => setDateOrder(e.target.value)}>
                <option value="DMY">3 April (day first)</option><option value="MDY">March 4 (month first)</option>
              </select></label>
            <label className="row gap-s">Month for day-only dates <input type="month" className="small-select" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
            <label className="row gap-s"><input type="checkbox" checked={keepExtra} onChange={(e) => setKeepExtra(e.target.checked)} /> Put any other columns into the task's design notes</label>
          </div>
          {Object.keys(guideTabs).length > 0 && (
            <div className="brand-box">
              <strong>Other tabs that look like brand or design guides</strong>
              {Object.entries(guideTabs).map(([i, g]) => (
                <div key={i} className="stack">
                  <label className="row gap-s"><input type="checkbox" checked={g.use} onChange={(e) => setGuideTabs({ ...guideTabs, [i]: { ...g, use: e.target.checked } })} />
                    Save "{sheets[i].name}" into the client's design guide</label>
                  <label className="row gap-s small"><input type="checkbox" checked={!!g.ai} onChange={(e) => setGuideTabs({ ...guideTabs, [i]: { ...g, ai: e.target.checked } })} />
                    Let AI tidy it into a short design guide</label>
                  <pre className="guide-text small">{g.text.slice(0, 400)}{g.text.length > 400 ? '…' : ''}</pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 'review' && (
        <div className="stack">
          <div className="row gap-s wrap">
            <strong>{chosen.length} tasks</strong>
            {counts.map(([k, n]) => <span key={k} className="row gap-s small"><FormatTag format={k} /> {n}</span>)}
            {unsure > 0 && <span className="badge warn">{unsure} format{unsure > 1 ? 's' : ''} guessed</span>}
            <span className="spacer" />
            {unsure > 0 && <button className="btn small soft" onClick={aiFormats} disabled={busy === 'fmt'}>{busy === 'fmt' ? <Spinner /> : <Icon name="spark" size={13} />} Let AI check formats</button>}
          </div>
          {rows.some((r) => !r.date) && <p className="small text-amber">Rows without a readable date are unticked. Add a date to include them.</p>}
          <div className="review-list">
            {rows.map((r, i) => (
              <div key={i} className={`review-row ${r.include ? '' : 'off'}`}>
                <input type="checkbox" checked={r.include} onChange={(e) => setRow(i, { include: e.target.checked })} aria-label="Include" />
                <div className="review-main">
                  <input className="review-title" value={r.title} onChange={(e) => setRow(i, { title: e.target.value })} />
                  <div className="row gap-s wrap">
                    <input type="date" className={`small-select ${r.date ? '' : 'warn-input'}`} value={r.date || ''} onChange={(e) => setRow(i, { date: e.target.value, include: !!e.target.value })} />
                    <select className={`small-select ${r.formatSure ? '' : 'warn-input'}`} value={r.format} onChange={(e) => setRow(i, { format: e.target.value, formatSure: true })}>
                      {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    {r.platform && <span className="small muted">{r.platform}</span>}
                    {r.rawDate && !r.date && <span className="small text-amber">"{r.rawDate}" not understood</span>}
                    {r.dup && <span className="badge">Already in the app</span>}
                    {r.aiNote && <span className="badge">{r.aiNote}</span>}
                    {r.formatRaw && <span className="small muted">Sheet said: {r.formatRaw}</span>}
                  </div>
                  {(r.copy || r.designNotes || r.caption) && <div className="small muted review-snips">
                    {r.copy && <span><b>Copy:</b> {r.copy.slice(0, 110)}{r.copy.length > 110 ? '…' : ''}</span>}
                    {r.caption && <span><b>Caption:</b> {r.caption.slice(0, 80)}{r.caption.length > 80 ? '…' : ''}</span>}
                    {r.designNotes && <span><b>Design:</b> {r.designNotes.slice(0, 90)}</span>}
                  </div>}
                </div>
                {r.date && <span className="small muted nowrap">{fmtDate(r.date)}</span>}
              </div>
            ))}
          </div>
          <p className="small muted">Delivery deadlines are worked out from each post date and the client's lead time. Your default reminders are added to every task.</p>
        </div>
      )}
    </Modal>
  );
}

export { CLIENT_COLORS };
