import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import * as store from './lib/store';
import { APP_NAME, withDefaults, enrich, sampleData, todayKey, CLIENT_COLORS, fmtDate, addDays } from './lib/logic';
import { buildIcs, saveFile, reminderTime, REMINDER_OPTIONS } from './lib/files';
import { Icon, Modal } from './components/ui';
import Auth from './components/Auth';
import Today from './components/Today';
import Calendar from './components/Calendar';
import Tasks from './components/Tasks';
import Clients from './components/Clients';
import Settings from './components/Settings';
import InspoBoard, { AddInspo } from './components/Inspo';
import TaskPage from './components/TaskPage';
import ImportWizard from './components/ImportWizard';
import { ClientForm } from './components/Forms';
import Reports from './components/Reports';
import Tour from './components/Tour';

const VIEWS = [
  ['today', 'Today', 'today'],
  ['calendar', 'Calendar', 'calendar'],
  ['tasks', 'Tasks', 'tasks'],
  ['inspo', 'Inspo', 'image'],
  ['clients', 'Clients', 'clients'],
  ['reports', 'Reports', 'chart'],
  ['settings', 'Settings', 'settings'],
];

const readTheme = () => {
  try { return localStorage.getItem('duely:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  catch { return 'light'; }
};
const readView = () => { const h = location.hash.replace(/^#\/?/, ''); return VIEWS.some(([k]) => k === h) ? h : 'today'; };
const lsGet = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

// Link shared into the installed app from TikTok / Instagram (PWA share target).
const readShare = () => {
  try {
    const p = new URLSearchParams(location.search);
    const text = p.get('share_text') || '', url = p.get('share_url') || (text.match(/https?:\/\/\S+/) || [])[0] || '';
    if (!url && !text) return null;
    history.replaceState(null, '', location.pathname + '#inspo');
    return { link: url, note: p.get('share_title') || text.replace(url, '').trim() };
  } catch { return null; }
};

export default function App() {
  const [user, setUser] = useState(undefined);
  const [theme, setThemeState] = useState(readTheme);
  const [view, setView] = useState(readView);
  const [rawClients, setClients] = useState([]);
  const [rawTasks, setTasks] = useState([]);
  const [inspo, setInspo] = useState([]);
  const [rawSettings, setSettingsRaw] = useState({});
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const setSettings = (v) => { setSettingsRaw(v); setSettingsLoaded(true); };
  const [touring, setTouring] = useState(false);
  const [taskModal, setTaskModal] = useState(null);   // { task, tab }
  const [clientModal, setClientModal] = useState(null);
  const [importing, setImporting] = useState(false);
  const [addingInspo, setAddingInspo] = useState(() => readShare());
  const [fabOpen, setFabOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [ask, setAsk] = useState(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  const setTheme = (t) => { setThemeState(t); try { localStorage.setItem('duely:theme', t); } catch { /* ignore */ } };
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => store.onAuth(setUser), []);
  useEffect(() => {
    const on = () => setView(readView());
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener('hashchange', on); window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  const go = (v) => { location.hash = v; setView(v); window.scrollTo(0, 0); };

  useEffect(() => {
    if (!user) { setClients([]); setTasks([]); setInspo([]); setSettingsRaw({}); setSettingsLoaded(false); return; }
    const u = [
      store.subscribe(user, 'clients', setClients),
      store.subscribe(user, 'tasks', setTasks),
      store.subscribe(user, 'inspo', setInspo),
      store.subscribeSettings(user, setSettings),
    ];
    return () => u.forEach((f) => f());
  }, [user]);

  const settings = useMemo(() => withDefaults(rawSettings), [rawSettings]);
  const clients = useMemo(() => [...rawClients].sort((a, b) => a.name.localeCompare(b.name)), [rawClients]);
  const clientsById = useMemo(() => Object.fromEntries(clients.map((c) => [c.id, c])), [clients]);
  const [day, setDay] = useState(todayKey());
  useEffect(() => { const i = setInterval(() => setDay(todayKey()), 60000); return () => clearInterval(i); }, []);
  const tasks = useMemo(() => enrich(rawTasks, clientsById, settings), [rawTasks, clientsById, settings, day]); // eslint-disable-line

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2600); };
  const guard = async (fn, ok) => { try { const r = await fn(); if (ok) flash(ok); return r; } catch (e) { flash('Error: ' + (e.message || e)); } };

  /* ---------- tasks ---------- */
  // Record the day a design was delivered (used by Reports for on-time rates).
  const stamp = (data, prev) => {
    if (!('status' in data)) return data;
    if (data.status === 'delivered' && prev?.status !== 'delivered') return { ...data, deliveredAt: prev?.deliveredAt || todayKey() };
    if (data.status !== 'delivered') return { ...data, deliveredAt: null };
    return data;
  };
  const patchTask = useCallback((id, data) => guard(() => store.updateItem(user, 'tasks', id, stamp(data, rawTasks.find((t) => t.id === id)))), [user, rawTasks]); // eslint-disable-line
  const openTask = (t, tab) => setTaskModal({ task: t, tab });
  const newTask = (prefill = {}) => setTaskModal({ task: { reminders: settings.reminders, ...prefill } });
  const saveTask = (data) => guard(async () => {
    const prev = taskModal.task?.id ? rawTasks.find((t) => t.id === taskModal.task.id) : null;
    if (taskModal.task?.id) await store.updateItem(user, 'tasks', taskModal.task.id, stamp(data, prev));
    else await store.addItem(user, 'tasks', stamp(data, null));
    setTaskModal(null);
  }, taskModal?.task?.id ? 'Task saved' : 'Task added');
  const deleteTask = () => {
    const t = taskModal.task;
    setAsk({ text: `Delete "${t.title}"? This can't be undone.`, yes: 'Delete task',
      onYes: () => guard(async () => { await store.removeItem(user, 'tasks', t.id); setTaskModal(null); }, 'Task deleted') });
  };

  /* ---------- clients ---------- */
  const saveClient = (data) => guard(async () => {
    if (clientModal?.id) await store.updateItem(user, 'clients', clientModal.id, data);
    else await store.addItem(user, 'clients', data);
    setClientModal(null);
  }, 'Client saved');
  const deleteClient = () => {
    const n = rawTasks.filter((t) => t.clientId === clientModal.id).length;
    setAsk({ text: `Delete ${clientModal.name}${n ? ` and their ${n} task(s)` : ''}? This can't be undone.`, yes: 'Delete client', onYes: () => guard(async () => {
      for (const t of rawTasks.filter((x) => x.clientId === clientModal.id)) await store.removeItem(user, 'tasks', t.id);
      await store.removeItem(user, 'clients', clientModal.id);
      setClientModal(null);
    }, 'Client deleted') });
  };

  /* ---------- inspiration ---------- */
  const addInspo = (data) => store.addItem(user, 'inspo', data);
  const attach = (taskId, inspoId) => {
    const t = rawTasks.find((x) => x.id === taskId);
    if (t) guard(() => store.updateItem(user, 'tasks', taskId, { inspoIds: [...new Set([...(t.inspoIds || []), inspoId])] }), 'Attached to task');
  };
  const addInspoItems = (items, taskId) => guard(async () => {
    const ids = [];
    for (const it of items) ids.push(await addInspo(it));
    if (taskId) {
      const t = rawTasks.find((x) => x.id === taskId);
      if (t) await store.updateItem(user, 'tasks', taskId, { inspoIds: [...(t.inspoIds || []), ...ids] });
    }
    setAddingInspo(null);
  }, `Saved ${items.length > 1 ? items.length + ' items' : 'inspiration'}`);
  const removeInspo = (item) => setAsk({ text: 'Delete this inspiration? It will be removed from any tasks too.', yes: 'Delete', onYes: () => guard(async () => {
    for (const t of rawTasks.filter((x) => (x.inspoIds || []).includes(item.id))) await store.updateItem(user, 'tasks', t.id, { inspoIds: t.inspoIds.filter((i) => i !== item.id) });
    await store.removeItem(user, 'inspo', item.id);
    await store.removeImage(user, item.imageId);
  }, 'Deleted') });

  /* ---------- import ---------- */
  const doImport = ({ clientId, newClient, guides, rows, source }) => guard(async () => {
    let cid = clientId;
    if (newClient) cid = await store.addItem(user, 'clients', { name: newClient, color: CLIENT_COLORS[rawClients.length % CLIENT_COLORS.length], leadDays: settings.defaultLeadDays, tone: '', brief: '', industry: '' });
    const byName = Object.fromEntries(rawClients.map((c) => [c.name.toLowerCase(), c.id]));
    let made = 0;
    for (const r of rows) {
      let rc = cid;
      if (!rc && r.clientName) {
        const key = r.clientName.toLowerCase();
        if (!byName[key]) byName[key] = await store.addItem(user, 'clients', { name: r.clientName, color: CLIENT_COLORS[(rawClients.length + made) % CLIENT_COLORS.length], leadDays: settings.defaultLeadDays });
        rc = byName[key];
      }
      const { clientName, ...rest } = r; // eslint-disable-line no-unused-vars
      await store.addItem(user, 'tasks', {
        ...rest, clientId: rc || '', status: 'todo', estMinutes: null, notes: '', deliveryLink: '', deadline: '',
        waitingOnAssets: false, revisions: 0, reminders: settings.reminders, checklist: [], inspoIds: [], ai: {}, importedFrom: source,
      });
      made++;
    }
    if (guides.length && cid) {
      const c = rawClients.find((x) => x.id === cid);
      const existing = c?.designGuide || '';
      await store.updateItem(user, 'clients', cid, { designGuide: [existing, ...guides].filter(Boolean).join('\n\n') });
    }
    setImporting(false);
    go('tasks');
    return made;
  }, `Imported ${rows.length} task${rows.length === 1 ? '' : 's'}`);

  /* ---------- sample data ---------- */
  const seed = async (u) => {
    const { clients: sc, tasks: st, inspo: si } = sampleData();
    const ids = {}, iids = {};
    for (const c of sc) { const { key, ...rest } = c; ids[key] = await store.addItem(u, 'clients', rest); }
    const byTitle = {};
    for (const i of si) { iids[i.key] = await store.addItem(u, 'inspo', { imageId: i.image, note: i.note, source: i.source, link: i.link, clientId: ids[i.client] || '' }); if (i.task) (byTitle[i.task] ||= []).push(iids[i.key]); }
    const def = withDefaults(rawSettings).reminders;
    for (const t of st) {
      const { c, post, ...rest } = t; // eslint-disable-line no-unused-vars
      await store.addItem(u, 'tasks', {
        estMinutes: null, notes: '', deliveryLink: '', waitingOnAssets: false, deadline: '', copy: '', caption: '', designNotes: '', refLinks: '',
        checklist: [], reminders: def, ai: {}, ...rest, inspoIds: byTitle[rest.title] || [], revisions: rest.revisions || 0, clientId: c ? ids[c] : '',
        deliveredAt: rest.status === 'delivered' ? addDays(rest.postDate, rest.revisions >= 2 ? 0 : -((sc.find((x) => x.key === c)?.leadDays ?? 1) + 2)) : null,
      });
    }
  };
  const loadSample = () => guard(async () => { await seed(user); go('today'); }, 'Sample data loaded');
  const seeding = useRef(false);
  useEffect(() => {
    if (!user || store.MODE !== 'local' || store.wasSeeded(user) || seeding.current) return;
    seeding.current = true;
    store.markSeeded(user);
    if (!store.hasLocalData(user)) seed(user).finally(() => { seeding.current = false; });
  }, [user]); // eslint-disable-line

  const clearAll = () => setAsk({ text: 'Delete ALL your clients, tasks and inspiration? This can\'t be undone.', yes: 'Delete everything', onYes: () => guard(async () => {
    for (const t of rawTasks) await store.removeItem(user, 'tasks', t.id);
    for (const c of rawClients) await store.removeItem(user, 'clients', c.id);
    for (const i of inspo) { await store.removeItem(user, 'inspo', i.id); await store.removeImage(user, i.imageId); }
  }, 'Everything deleted') });

  /* ---------- reminders ---------- */
  const exportCalendar = () => {
    const upcoming = tasks.filter((t) => !t.done && t.due && t.due >= todayKey());
    return saveFile(`${APP_NAME}-deadlines.ics`, buildIcs(upcoming, APP_NAME), 'text/calendar').then((ok) => {
      if (ok) { flash(`${upcoming.length} deadlines exported`); store.saveSettings(user, { calendarExported: true }); }
    });
  };
  // While the app is open (or installed and running), fire due reminders as notifications.
  useEffect(() => {
    if (!user) return;
    const check = () => {
      const fired = lsGet('duely:fired', {});
      const now = Date.now();
      tasks.filter((t) => !t.done && t.due).forEach((t) => (t.reminders || []).forEach((r) => {
        const at = reminderTime(t.due, r)?.getTime();
        const key = `${t.id}:${t.due}:${r}`;
        if (!at || fired[key] || at > now || now - at > 12 * 3600e3) return;
        fired[key] = now;
        const label = REMINDER_OPTIONS.find((o) => o.key === r)?.label || '';
        const body = `${t.client?.name ? t.client.name + ': ' : ''}${t.title}. Deliver ${fmtDate(t.due)}.`;
        try { if (window.Notification?.permission === 'granted') new Notification(`${APP_NAME} · ${label}`, { body, tag: key }); } catch { /* ignore */ }
        flash(`⏰ ${body}`);
      }));
      lsSet('duely:fired', fired);
    };
    check();
    const i = setInterval(check, 60000);
    return () => clearInterval(i);
  }, [user, tasks]); // eslint-disable-line

  const showTour = touring || (settingsLoaded && !rawSettings.tourDone);
  const endTour = (action) => {
    setTouring(false);
    store.saveSettings(user, { tourDone: true });
    if (action === 'import') setImporting(true);
    if (action === 'client') { go('clients'); setClientModal({}); }
  };

  if (user === undefined) return <div className="splash"><div className="brand-mark big">{APP_NAME[0]}</div></div>;
  if (!user) return <Auth theme={theme} toggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />;

  const urgent = tasks.filter((t) => t.flag === 'overdue' || t.flag === 'today').length;
  const common = { tasks, clients, settings, onOpen: openTask, onPatch: patchTask, onNew: newTask, onImport: () => setImporting(true) };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">{APP_NAME[0]}</div><span>{APP_NAME}</span></div>
        <button className="btn primary block" onClick={() => setImporting(true)}><Icon name="upload" size={15} /> Import calendar</button>
        <nav>
          {VIEWS.map(([k, label, icon]) => (
            <button key={k} className={`nav-item ${view === k ? 'on' : ''}`} onClick={() => go(k)}>
              <Icon name={icon} /> <span>{label === 'Inspo' ? 'Inspiration' : label}</span>
              {k === 'today' && urgent > 0 && <span className="nav-badge">{urgent}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          {store.MODE === 'local' && <div className="demo-pill" title="Data is stored in this browser until Firebase is connected">Demo mode</div>}
          <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="mobile-top">
          <div className="brand"><div className="brand-mark">{APP_NAME[0]}</div><span>{APP_NAME}</span></div>
          <div className="row">
            <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme"><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
            <button className={`icon-btn ${view === 'reports' ? 'on' : ''}`} onClick={() => go('reports')} aria-label="Reports"><Icon name="chart" /></button>
            <button className={`icon-btn ${view === 'settings' ? 'on' : ''}`} onClick={() => go('settings')} aria-label="Settings"><Icon name="settings" /></button>
          </div>
        </div>
        {!online && <div className="offline-bar"><Icon name="wifi" size={14} /> You're offline. Keep working: changes are saved on this device and sync when the network is back.</div>}

        {view === 'today' && <Today user={user} {...common} onSample={loadSample} go={go} onExportCal={exportCalendar}
          inspo={inspo} onHideChecklist={() => store.saveSettings(user, { checklistHidden: true })} onTour={() => setTouring(true)} />}
        {view === 'reports' && <Reports tasks={tasks} clients={clients} />}
        {view === 'calendar' && <Calendar {...common} />}
        {view === 'tasks' && <Tasks {...common} />}
        {view === 'inspo' && <InspoBoard user={user} inspo={inspo} clients={clients} tasks={tasks}
          onAdd={addInspoItems} onPatch={(id, d) => guard(() => store.updateItem(user, 'inspo', id, d))} onRemove={removeInspo}
          onCreateTask={(p) => newTask(p)} onAttach={attach} />}
        {view === 'clients' && <Clients {...common} onEdit={setClientModal} onNewClient={() => setClientModal({})} />}
        {view === 'settings' && <Settings key={JSON.stringify(rawSettings)} user={user} settings={settings}
          onSave={(s) => guard(() => store.saveSettings(user, s), 'Settings saved')} onExportCal={exportCalendar}
          theme={theme} setTheme={setTheme} onSignOut={store.signOut} onSample={loadSample} onClearAll={clearAll} onTour={() => setTouring(true)} />}
      </main>

      <nav className="tabbar">
        {VIEWS.filter(([k]) => k !== 'settings' && k !== 'reports').map(([k, label, icon]) => (
          <button key={k} className={view === k ? 'on' : ''} onClick={() => go(k)}>
            <Icon name={icon} size={20} /><span>{label}</span>
            {k === 'today' && urgent > 0 && <span className="nav-badge">{urgent}</span>}
          </button>
        ))}
      </nav>
      {view !== 'settings' && view !== 'reports' && (
        <div className={`fab-wrap ${fabOpen ? 'open' : ''}`}>
          {fabOpen && <div className="fab-menu" onClick={() => setFabOpen(false)}>
            <button onClick={() => newTask()}><Icon name="plus" size={16} /> New task</button>
            <button onClick={() => setImporting(true)}><Icon name="upload" size={16} /> Import calendar sheet</button>
            <button onClick={() => setAddingInspo({})}><Icon name="image" size={16} /> Save inspiration</button>
          </div>}
          <button className="fab" onClick={() => setFabOpen(!fabOpen)} aria-label="Add"><Icon name={fabOpen ? 'x' : 'plus'} size={24} /></button>
        </div>
      )}

      {taskModal && <TaskPage key={taskModal.task?.id || 'new'} user={user} task={taskModal.task} startTab={taskModal.tab} clients={clients} settings={settings} inspo={inspo}
        onSave={saveTask} onDelete={deleteTask} onClose={() => setTaskModal(null)} onPatch={patchTask} onAddInspo={addInspo} />}
      {clientModal && <ClientForm client={clientModal} settings={settings} onSave={saveClient} onDelete={deleteClient} onClose={() => setClientModal(null)} />}
      {importing && <ImportWizard clients={clients} tasks={tasks} settings={settings} onImport={doImport} onClose={() => setImporting(false)} />}
      {addingInspo && <AddInspo user={user} clients={clients} tasks={tasks} preset={addingInspo} onClose={() => setAddingInspo(null)} onSave={addInspoItems} />}
      {ask && (
        <Modal title="Are you sure?" onClose={() => setAsk(null)}
          footer={<><span className="spacer" /><button className="btn ghost" onClick={() => setAsk(null)}>Cancel</button>
            <button className="btn danger" onClick={() => { ask.onYes(); setAsk(null); }}>{ask.yes}</button></>}>
          <p style={{ margin: 0 }}>{ask.text}</p>
        </Modal>
      )}
      {showTour && <Tour onDone={() => endTour()} onAction={endTour} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
