// Data layer with two backends:
//  - "firebase": used automatically once VITE_FIREBASE_* values are set in .env
//  - "local":    demo mode, everything stays in this browser (localStorage)
// The rest of the app only talks to the functions exported here, so switching
// to Firebase later needs no UI changes.

import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut as fbSignOut, updateProfile,
  sendPasswordResetEmail,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, setDoc, getDoc, serverTimestamp,
} from 'firebase/firestore';

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const MODE = cfg.apiKey && cfg.projectId ? 'firebase' : 'local';

/* ------------------------------------------------------------------ */
/* Firebase backend                                                    */
/* ------------------------------------------------------------------ */
let fb = null;
if (MODE === 'firebase') {
  const app = initializeApp(cfg);
  // App Check proves requests come from this app (required by Firebase AI Logic).
  const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_KEY;
  if (siteKey) {
    try {
      if (import.meta.env.VITE_APPCHECK_DEBUG === 'true') self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: true });
    } catch (e) { console.warn('App Check not started', e); }
  }
  // Offline-first: everything is cached on the device and syncs when the network returns.
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  fb = { app, auth: getAuth(app), db };
}
export const firebaseApp = () => fb?.app || null;

const userCol = (uid, name) => collection(fb.db, 'users', uid, name);

/* ------------------------------------------------------------------ */
/* Local (demo) backend                                                */
/* ------------------------------------------------------------------ */
const LS = {
  get(k, fallback) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const memory = {}; // fallback when localStorage throws
const lget = (k, f) => { const v = LS.get(k, undefined); return v === undefined ? (memory[k] ?? f) : v; };
const lset = (k, v) => { memory[k] = v; LS.set(k, v); };

const listeners = {}; // key -> Set(cb)
const emit = (key) => (listeners[key] || new Set()).forEach((cb) => cb(lget(key, [])));
const authListeners = new Set();
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */
export function onAuth(cb) {
  if (MODE === 'firebase') {
    return onAuthStateChanged(fb.auth, (u) =>
      cb(u ? { uid: u.uid, email: u.email, name: u.displayName || u.email.split('@')[0] } : null));
  }
  authListeners.add(cb);
  cb(lget('duely:session', null));
  return () => authListeners.delete(cb);
}

export async function signUp(email, password, name) {
  if (MODE === 'firebase') {
    const cred = await createUserWithEmailAndPassword(fb.auth, email, password);
    if (name) await updateProfile(cred.user, { displayName: name });
    return;
  }
  return localSignIn(email, name);
}

export async function signIn(email, password) {
  if (MODE === 'firebase') { await signInWithEmailAndPassword(fb.auth, email, password); return; }
  return localSignIn(email);
}

export async function resetPassword(email) {
  if (MODE === 'firebase') return sendPasswordResetEmail(fb.auth, email);
  throw new Error('Password reset works once Firebase is connected.');
}

function localSignIn(email, name) {
  // Demo mode: no real passwords. Each email gets its own separate data in this browser.
  const id = 'local_' + email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const profiles = lget('duely:profiles', {});
  if (!profiles[id]) profiles[id] = { name: name || email.split('@')[0] };
  else if (name) profiles[id].name = name;
  lset('duely:profiles', profiles);
  const session = { uid: id, email, name: profiles[id].name };
  lset('duely:session', session);
  authListeners.forEach((cb) => cb(session));
}

export async function signOut() {
  if (MODE === 'firebase') return fbSignOut(fb.auth);
  lset('duely:session', null);
  authListeners.forEach((cb) => cb(null));
}

// Subscribe to one of the user's collections ("clients" | "tasks").
export function subscribe(user, name, cb) {
  if (MODE === 'firebase') {
    return onSnapshot(userCol(user.uid, name), (snap) =>
      cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }
  const key = `duely:${user.uid}:${name}`;
  (listeners[key] ||= new Set()).add(cb);
  cb(lget(key, []));
  return () => listeners[key].delete(cb);
}

export async function addItem(user, name, data) {
  const now = new Date().toISOString();
  if (MODE === 'firebase') {
    const ref = await addDoc(userCol(user.uid, name), { ...data, createdAt: now, _ts: serverTimestamp() });
    return ref.id;
  }
  const key = `duely:${user.uid}:${name}`;
  const id = uid();
  lset(key, [...lget(key, []), { id, ...data, createdAt: now }]);
  emit(key);
  return id;
}

export async function updateItem(user, name, id, data) {
  const patch = { ...data, updatedAt: new Date().toISOString() };
  if (MODE === 'firebase') return updateDoc(doc(fb.db, 'users', user.uid, name, id), patch);
  const key = `duely:${user.uid}:${name}`;
  lset(key, lget(key, []).map((x) => (x.id === id ? { ...x, ...patch } : x)));
  emit(key);
}

export async function removeItem(user, name, id) {
  if (MODE === 'firebase') return deleteDoc(doc(fb.db, 'users', user.uid, name, id));
  const key = `duely:${user.uid}:${name}`;
  lset(key, lget(key, []).filter((x) => x.id !== id));
  emit(key);
}

// Per-user settings (capacity, default times, etc.) stored as one document.
export function subscribeSettings(user, cb) {
  if (MODE === 'firebase') {
    return onSnapshot(doc(fb.db, 'users', user.uid, 'meta', 'settings'), (d) => cb(d.exists() ? d.data() : {}));
  }
  const key = `duely:${user.uid}:settings`;
  (listeners[key] ||= new Set()).add(cb);
  cb(lget(key, {}));
  return () => listeners[key].delete(cb);
}

export async function saveSettings(user, data) {
  if (MODE === 'firebase') {
    return setDoc(doc(fb.db, 'users', user.uid, 'meta', 'settings'), data, { merge: true });
  }
  const key = `duely:${user.uid}:settings`;
  lset(key, { ...lget(key, {}), ...data });
  (listeners[key] || new Set()).forEach((cb) => cb(lget(key, {})));
}

// Demo-mode helpers: has this account been given sample data yet?
export const wasSeeded = (user) => !!lget(`duely:${user.uid}:seeded`, false);
export const markSeeded = (user) => lset(`duely:${user.uid}:seeded`, true);
export const hasLocalData = (user) =>
  lget(`duely:${user.uid}:clients`, []).length > 0 || lget(`duely:${user.uid}:tasks`, []).length > 0;

/* ------------------------------------------------------------------ */
/* Images (inspiration screenshots, references)                        */
/* Stored as compressed JPEG data URLs: in Firestore (users/{uid}/images) */
/* when connected, or in this browser's IndexedDB in demo mode.        */
/* No Firebase Storage needed, so it works on the free plan.           */
/* ------------------------------------------------------------------ */
const imgCache = new Map();
let idbP = null;
function idb() {
  if (idbP) return idbP;
  idbP = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('duely-images', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return idbP;
}
const idbDo = async (mode, fn) => {
  try {
    const db = await idb();
    return await new Promise((res, rej) => {
      const tx = db.transaction('img', mode); const st = tx.objectStore('img');
      const req = fn(st); tx.oncomplete = () => res(req?.result); tx.onerror = () => rej(tx.error);
    });
  } catch { return undefined; }
};

export async function putImage(user, dataUrl) {
  const id = 'img_' + uid();
  imgCache.set(id, dataUrl);
  if (MODE === 'firebase') {
    await setDoc(doc(fb.db, 'users', user.uid, 'images', id), { data: dataUrl, createdAt: new Date().toISOString() });
  } else {
    const ok = await idbDo('readwrite', (st) => st.put(dataUrl, `${user.uid}/${id}`));
    if (ok === undefined) memory['img:' + id] = dataUrl;
  }
  return id;
}

export async function getImage(user, id) {
  if (!id) return null;
  if (id.startsWith('data:')) return id; // inline (sample data)
  if (imgCache.has(id)) return imgCache.get(id);
  let v = null;
  if (MODE === 'firebase') {
    const d = await getDoc(doc(fb.db, 'users', user.uid, 'images', id));
    v = d.exists() ? d.data().data : null;
  } else {
    v = (await idbDo('readonly', (st) => st.get(`${user.uid}/${id}`))) || memory['img:' + id] || null;
  }
  if (v) imgCache.set(id, v);
  return v;
}

export async function removeImage(user, id) {
  if (!id || id.startsWith('data:')) return;
  imgCache.delete(id);
  if (MODE === 'firebase') return deleteDoc(doc(fb.db, 'users', user.uid, 'images', id));
  await idbDo('readwrite', (st) => st.delete(`${user.uid}/${id}`));
}
