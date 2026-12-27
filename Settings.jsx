import { useState } from 'react';
import { Field, Icon } from './ui';
import { FORMATS, fmtMinutes } from '../lib/logic';
import { REMINDER_OPTIONS } from '../lib/files';
import { MODE } from '../lib/store';

const DAYS = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];

export default function Settings({ user, settings, onSave, theme, setTheme, onSignOut, onSample, onClearAll, onExportCal, onTour }) {
  const [perm, setPerm] = useState(() => { try { return window.Notification?.permission || 'unsupported'; } catch { return 'unsupported'; } });
  const [s, setS] = useState(settings);
  const [saved, setSaved] = useState(false);
  const save = () => { onSave(s); setSaved(true); setTimeout(() => setSaved(false), 1500); };
  const toggleDay = (d) => setS({ ...s, workDays: s.workDays.includes(d) ? s.workDays.filter((x) => x !== d) : [...s.workDays, d] });
  const weekly = s.workDays.length * s.dailyCapacityHours;

  return (
    <div className="page narrow">
      <header className="page-head"><div><h1>Settings</h1><p className="muted">{user.email}</p></div></header>

      <section className="panel">
        <h2>Your capacity</h2>
        <p className="muted small">Used to warn you before a day or week overloads.</p>
        <div className="grid-form">
          <Field label="Design hours per working day" hint={`≈ ${weekly}h per week`}>
            <input type="number" min="1" max="16" step="0.5" value={s.dailyCapacityHours}
              onChange={(e) => setS({ ...s, dailyCapacityHours: Number(e.target.value) })} />
          </Field>
          <Field label="Flag as at risk when due within (days)" hint="…and not started, or waiting on the SMM">
            <input type="number" min="1" max="7" value={s.atRiskDays} onChange={(e) => setS({ ...s, atRiskDays: Number(e.target.value) })} />
          </Field>
          <Field label="Working days" full>
            <div className="seg multi">
              {DAYS.map(([l, d]) => <button type="button" key={d} className={s.workDays.includes(d) ? 'on' : ''} onClick={() => toggleDay(d)}>{l}</button>)}
            </div>
          </Field>
          <Field label="Default delivery lead (days before post)" hint="New clients start with this; each client can override it">
            <input type="number" min="0" max="14" value={s.defaultLeadDays} onChange={(e) => setS({ ...s, defaultLeadDays: Number(e.target.value) })} />
          </Field>
        </div>
      </section>

      <section className="panel">
        <h2>Time per format</h2>
        <p className="muted small">Default estimate for new tasks. You can still change it on any task.</p>
        <div className="grid-form">
          {Object.entries(FORMATS).map(([k, v]) => (
            <Field key={k} label={`${v.label} (minutes)`} hint={fmtMinutes(s.formatMinutes[k])}>
              <input type="number" min="5" step="5" value={s.formatMinutes[k]}
                onChange={(e) => setS({ ...s, formatMinutes: { ...s.formatMinutes, [k]: Number(e.target.value) } })} />
            </Field>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Reminders</h2>
        <p className="muted small">Default reminders added to every new and imported task. You can change them per task.</p>
        <div className="chip-row">
          {REMINDER_OPTIONS.map((o) => {
            const on = s.reminders.includes(o.key);
            return <button type="button" key={o.key} className={`toggle-chip ${on ? 'on' : ''}`}
              onClick={() => setS({ ...s, reminders: on ? s.reminders.filter((x) => x !== o.key) : [...s.reminders, o.key] })}>{on && <Icon name="check" size={12} />} {o.label}</button>;
          })}
        </div>
        <div className="reminder-ways">
          <div><strong>1. Phone calendar (most reliable)</strong>
            <p className="small muted">Exports every upcoming deadline with its reminders. Open the file on the phone and add it to Google or Apple Calendar: alarms ring even offline and when this app is closed. Re-export after big changes or imports.</p>
            <button type="button" className="btn small soft" onClick={onExportCal}><Icon name="bell" size={13} /> Export deadlines to calendar</button></div>
          <div><strong>2. Notifications from the app</strong>
            <p className="small muted">Pop-up reminders while the app is open or installed on the home screen.</p>
            {perm === 'granted' ? <span className="badge">On</span> : perm === 'unsupported' ? <span className="small muted">Not available in this browser preview.</span>
              : <button type="button" className="btn small ghost" onClick={async () => { try { setPerm(await Notification.requestPermission()); } catch { setPerm('unsupported'); } }}>Turn on notifications</button>}</div>
          <div><strong>3. Push to the phone when the app is closed</strong>
            <p className="small muted">Comes with the Firebase setup (Cloud Messaging and a small scheduled function).</p></div>
        </div>
      </section>

      <section className="panel">
        <h2>Imports & deadlines</h2>
        <div className="grid-form">
          <Field label="Dates like 03/04 in sheets mean">
            <select value={s.dateOrder} onChange={(e) => setS({ ...s, dateOrder: e.target.value })}>
              <option value="DMY">3 April (day first, UK/Nigeria)</option><option value="MDY">March 4 (month first, US)</option>
            </select>
          </Field>
          <label className="check full plain">
            <input type="checkbox" checked={s.skipWeekends} onChange={(e) => setS({ ...s, skipWeekends: e.target.checked })} />
            <span>If a delivery deadline falls on a weekend, move it back to Friday</span>
          </label>
        </div>
      </section>

      <div className="row gap-s"><button className="btn primary" onClick={save}>{saved ? 'Saved ✓' : 'Save settings'}</button></div>

      <section className="panel">
        <h2>Appearance</h2>
        <div className="seg">
          <button className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}><Icon name="sun" size={14} /> Light</button>
          <button className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}><Icon name="moon" size={14} /> Dark</button>
        </div>
      </section>

      <section className="panel">
        <h2>Account & data</h2>
        <p className="small muted">
          {MODE === 'firebase' ? 'Connected to Firebase. Your data syncs across devices, works offline, and only you can read it.'
            : 'Demo mode: data is saved in this browser only. Connect Firebase to sync and share with other users.'}
        </p>
        <div className="row gap-s wrap">
          <button className="btn ghost" onClick={onTour}>Show the app tour</button>
          <button className="btn ghost" onClick={onSample}>Load sample data</button>
          <button className="btn danger-ghost" onClick={onClearAll}>Delete all my data</button>
          <button className="btn ghost" onClick={onSignOut}><Icon name="logout" size={14} /> Log out</button>
        </div>
      </section>
    </div>
  );
}
