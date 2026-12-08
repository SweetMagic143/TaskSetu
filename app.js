// TaskSetu v3.4 (final) – Official Task Manager (Firebase PWA)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, updatePassword, EmailAuthProvider, reauthenticateWithCredential, deleteUser, sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc,
  collection, query, where, onSnapshot, getDocs, arrayUnion, arrayRemove, limit, serverTimestamp, terminate, clearIndexedDbPersistence
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getMessaging, getToken, isSupported } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js";
import { firebaseConfig, appSettings } from "./firebase-config.js";

/* ============ helpers ============ */
const APP_VERSION = '3.4.1';
// Must match the domain list in firestore.rules (okUser function)
const ALLOWED_DOMAINS = ['hpcl.in', 'gmail.com'];
// Must match verifiedEmail() in firestore.rules and REQUIRE_VERIFIED in the Worker.
// Set to false ONLY if HPCL mail blocks Firebase verification emails (see guide, Step 2B).
const REQUIRE_VERIFIED = true;
// Attachments: extension -> MIME. The same list is enforced in firestore.rules.
const FILE_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const MIME_EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
const tsMs = v => typeof v === 'number' ? v : (v && typeof v.toMillis === 'function') ? v.toMillis() : 0;
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => (s ?? '').toString().replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rnd = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => ALPH[x % ALPH.length]).join('');
const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmt = ms => ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const fmtD = s => s ? new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const fmtDms = ms => ms ? new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
const DEFPIC = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='%23dfe5ef'/><circle cx='20' cy='15' r='7' fill='%23fff'/><ellipse cx='20' cy='35' rx='13' ry='10' fill='%23fff'/></svg>";
const GRPPIC = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><rect width='40' height='40' fill='%23e7eefb'/><circle cx='13' cy='17' r='5' fill='%237d9bd6'/><circle cx='27' cy='17' r='5' fill='%237d9bd6'/><circle cx='20' cy='14' r='6' fill='%231857c4'/><ellipse cx='20' cy='32' rx='12' ry='8' fill='%231857c4'/></svg>";
// v3.3 security: only real base64 images are ever placed in src="..." (blocks HTML/script injection through photos)
const IMG_OK = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const pic = p => (typeof p === 'string' && IMG_OK.test(p)) ? p : DEFPIC, gpic = p => (typeof p === 'string' && IMG_OK.test(p)) ? p : GRPPIC;
// v3.3 security: every ID that is placed inside onclick="..." is reduced to safe characters
const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const sid = v => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);
const sids = a => Array.isArray(a) ? a.map(sid).filter(Boolean) : [];
function clean(kind, id, d) {
  if (!SAFE_ID.test(id || '') || !d) return null;
  const o = { ...d, id };
  if (kind === 'users') { o.shortId = sid(o.shortId); }
  if (kind === 'groups') { o.admin = sid(o.admin); o.admins = sids(o.admins); o.members = sids(o.members); o.name = String(o.name || ''); }
  if (kind === 'tasks') {
    ['by', 'to', 'groupId'].forEach(k => o[k] = sid(o[k])); o.viewers = sids(o.viewers); o.remindedAt = tsMs(o.remindedAt);
    o.history = (Array.isArray(o.history) ? o.history : []).map(h => ({ ...h, by: sid(h && h.by), files: (Array.isArray(h && h.files) ? h.files : []).map(f => ({ id: sid(f && f.id), name: String((f && f.name) || 'file') })) }));
  }
  if (kind === 'ann') { ['groupId', 'by', 'editedBy'].forEach(k => o[k] = sid(o[k])); o.viewers = sids(o.viewers); }
  if (kind === 'notes') { ['from', 'to', 'taskId', 'groupId', 'annId'].forEach(k => o[k] = sid(o[k])); }
  return o;
}
const cleanAll = (kind, snap) => snap.docs.map(d => clean(kind, d.id, d.data())).filter(Boolean);
const STATUS = { Pending: 'Pending', Submitted: 'Under Review', Completed: 'Completed', Redo: 'Re-do' };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200); };
const AUTH_MSG = {
  'auth/invalid-credential': 'Wrong email or password', 'auth/wrong-password': 'Wrong email or password', 'auth/user-not-found': 'No account with this email. Please sign up.',
  'auth/email-already-in-use': 'This email is already registered. Please login.', 'auth/weak-password': 'Password must be at least 8 characters',
  'auth/invalid-email': 'Invalid email address', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes.',
  'auth/network-request-failed': 'No internet connection', 'permission-denied': 'Not allowed (permission). If this is new, ask the app admin to check the rules.', 'auth/requires-recent-login': 'Please logout and login again, then retry'
};
const err = e => { console.error(e); toast(AUTH_MSG[e?.code] || ('Error: ' + (e?.message || e))); };
const go = p => { location.hash = '#/' + p; };
const route = () => location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return sid(decodeURIComponent(x)); } catch (e) { return ''; } });
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const latin = s => (s ?? '').toString().replace(/[–—]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();

/* ============ state ============ */
const S = {
  user: null, me: null, authReady: false, profileLoaded: false, tasks: [], groups: [], announcements: [], notes: [], users: {}, pending: new Set(), missing: new Set(), retryAt: {},
  unsub: [], firstNotes: true, authView: 'login', deferredPrompt: null, tmpPhoto: null, tmpGroupPhoto: null, results: null,
  pushOn: false, pushSupported: false, pushErr: '', reviewMode: null, setOpen: false,
  rf: { scope: 'all', member: '', status: '', role: '', from: '', to: '' }, gf: {}, raf: { scope: '', status: '', from: '', to: '' }, gfav: false, delOpen: false
};
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.deferredPrompt = e; refresh(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data && e.data.type === 'TS_NAV' && e.data.hash) location.hash = e.data.hash;
  });
}

const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PASTE');
let auth, db, msgReady = Promise.resolve(null);
if (!configured) {
  app.innerHTML = `<div class="center"><img src="icons/icon-192.png" width="96"><h2>Setup pending</h2><p>Paste your Firebase config in <b>firebase-config.js</b>.</p></div>`;
} else {
  const fb = initializeApp(firebaseConfig);
  // Optional App Check (blocks scripted access). Enabled only when appCheckKey is set in firebase-config.js
  if (appSettings.appCheckKey && !String(appSettings.appCheckKey).startsWith('PASTE')) {
    try { initializeAppCheck(fb, { provider: new ReCaptchaV3Provider(appSettings.appCheckKey), isTokenAutoRefreshEnabled: true }); } catch (e) { console.warn('App Check', e); }
  }
  auth = getAuth(fb);
  db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  msgReady = isSupported().then(ok => ok ? getMessaging(fb) : null).catch(() => null);
  boot();
}

/* ============ boot ============ */
function boot() {
  const r = route();
  if (r[0] === 'join' && r[1]) localStorage.setItem('ts_join', r[1].toUpperCase());
  onAuthStateChanged(auth, u => {
    S.unsub.forEach(f => f()); S.unsub = [];
    Object.assign(S, {
      user: u, me: null, authReady: true, profileLoaded: false,
      tasks: [], groups: [], announcements: [], notes: [],
      users: {}, pending: new Set(), missing: new Set(), retryAt: {},
      firstNotes: true, pushOn: false, pushErr: '', tmpPhoto: null, tmpGroupPhoto: null,
      results: null, reviewMode: null, gf: {}, delOpen: false, setOpen: false
    });
    if (!u) return render();
    // v3.4: unverified email → show the verify screen only; no data is loaded (rules would refuse it anyway)
    if (REQUIRE_VERIFIED && !u.emailVerified) {
      S.profileLoaded = true;
      const k = 'ts_vsent_' + u.uid;
      if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); sendEmailVerification(u).catch(e => console.warn('verify mail', e)); }
      return render();
    }
    S.unsub.push(onSnapshot(doc(db, 'users', u.uid), d => {
      const wasNew = !S.me;
      S.me = d.exists() ? clean('users', d.id, d.data()) : null;
      if (S.me) S.users[u.uid] = S.me;
      S.profileLoaded = true;
      if (S.me && wasNew) setupPush(false);
      refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'groups'), where('members', 'array-contains', u.uid)), s => {
      S.groups = cleanAll('groups', s); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'announcements'), where('viewers', 'array-contains', u.uid)), snap => {
      S.announcements = cleanAll('ann', snap).sort((a, b) => (b.at || 0) - (a.at || 0)); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'tasks'), where('viewers', 'array-contains', u.uid)), s => {
      S.tasks = cleanAll('tasks', s).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'notifications'), where('to', '==', u.uid)), s => {
      if (!S.firstNotes) s.docChanges().forEach(c => { if (c.type === 'added' && !c.doc.data().read) inAppAlert(c.doc.data().msg); });
      S.firstNotes = false;
      S.notes = cleanAll('notes', s).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 100);
      if (navigator.setAppBadge) { const n = unread(); n ? navigator.setAppBadge(n).catch(() => { }) : navigator.clearAppBadge?.().catch(() => { }); }
      refresh();
    }, err));
    render();
  });
  window.addEventListener('hashchange', () => { S.reviewMode = null; render(); window.scrollTo(0, 0); });
}

/* ============ push notifications (FCM) ============ */
const vapidOk = () => !!appSettings.vapidKey && !appSettings.vapidKey.startsWith('PASTE');
const pushEndpointOk = () => !!appSettings.pushEndpoint && !appSettings.pushEndpoint.startsWith('PASTE');
async function setupPush(ask) {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    if (ask) toast(isIOS && !standalone() ? 'iPhone: first install via Safari → Share → Add to Home Screen, then open from the icon' : 'Notifications not supported on this browser');
    return;
  }
  if (ask && Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') { toast('Permission not given. Enable it in phone Settings → Notifications → TaskSetu.'); render(); return; }
  }
  if (Notification.permission !== 'granted') return;
  if (!vapidOk()) { S.pushErr = 'VAPID key missing in firebase-config.js'; if (ask) toast('Admin: VAPID key not set in firebase-config.js'); render(); return; }
  const messaging = await msgReady;
  if (!messaging) { S.pushErr = 'Push not supported on this browser'; if (ask) toast(S.pushErr); render(); return; }
  try {
    const reg = await navigator.serviceWorker.ready;
    const token = await getToken(messaging, { vapidKey: appSettings.vapidKey, serviceWorkerRegistration: reg });
    if (!token) throw new Error('No token returned');
    const old = localStorage.getItem('ts_token');
    if (old && old !== token) { try { await deleteDoc(doc(db, 'users', me(), 'tokens', old)); } catch (e) { } }
    await setDoc(doc(db, 'users', me(), 'tokens', token), { at: Date.now(), ua: navigator.userAgent.slice(0, 150) });
    localStorage.setItem('ts_token', token); S.pushOn = true; S.pushErr = '';
    if (ask) toast('🔔 Phone notifications enabled');
  } catch (e) {
    console.error('push', e); S.pushOn = false; S.pushErr = e.code || e.message;
    if (ask) toast('Could not enable push: ' + S.pushErr);
  }
  render();
}
async function sendPush(body) {
  if (!pushEndpointOk() || !S.user) return null;
  try {
    const t = await S.user.getIdToken();
    const r = await fetch(appSettings.pushEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(body), keepalive: true });
    return await r.json().catch(() => ({ ok: r.ok }));
  } catch (e) { console.warn('push send failed', e); return { error: e.message }; }
}
function inAppAlert(msg) {
  toast('🔔 ' + msg);
  // If server push is not active, show a system notification while the app is running in background
  if (!S.pushOn && document.hidden && 'Notification' in window && Notification.permission === 'granted')
    navigator.serviceWorker?.ready.then(r => r.showNotification('TaskSetu', { body: msg, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }));
}

/* ============ render plumbing ============ */
function refresh() {
  const a = document.activeElement;
  if (a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && app.contains(a)) { updateBadge(); return; }
  render();
}
const done = () => { document.activeElement?.blur(); render(); };
function updateBadge() { const b = $('#badge'); if (!b) return; const n = unread(); b.textContent = n; b.hidden = !n; }
const unread = () => S.notes.filter(n => !n.read).length;
const uname = id => S.users[id]?.name || (S.missing.has(id) ? 'Former member' : '…');
async function ensureUsers(ids) {
  const now = Date.now();
  const miss = [...new Set(ids)].filter(id => id && !S.users[id] && !S.pending.has(id) && !S.missing.has(id) && !((S.retryAt[id] || 0) > now));
  if (!miss.length) return;
  miss.forEach(id => S.pending.add(id));
  await Promise.all(miss.map(async id => {
    try {
      const d = await getDoc(doc(db, 'users', id));
      if (d.exists()) { const u = clean('users', d.id, d.data()); if (u) S.users[id] = u; }
      else S.missing.add(id);
    } catch (e) { S.retryAt[id] = Date.now() + 30000; }   // wait 30 s before retrying (prevents a read loop)
    finally { S.pending.delete(id); }
  }));
  refresh();
}

function openPhoto(src) {
  if (!src) return;
  const o = document.createElement('div');
  o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.92);z-index:100;display:flex;align-items:center;justify-content:center;padding:16px';
  const img = document.createElement('img'); img.src = src; img.alt = 'Picture';
  img.style.cssText = 'max-width:100%;max-height:90vh;object-fit:contain;border-radius:8px';
  o.appendChild(img); o.onclick = () => o.remove(); document.body.appendChild(o);
}
function render() {
  if (!configured) return;
  if (!S.authReady) { app.innerHTML = `<div class="center"><img src="icons/icon-192.png" width="96"><div class="spin"></div></div>`; return; }
  if (!S.user) { app.innerHTML = authView(); return; }
  if (REQUIRE_VERIFIED && !S.user.emailVerified) { app.innerHTML = verifyView(); return; }
  if (!S.profileLoaded) { app.innerHTML = `<div class="center"><div class="spin"></div><p class="muted">Loading…</p></div>`; return; }
  if (!S.me) { app.innerHTML = `<header class="top"><img class="logo" src="icons/mark.png"><div class="n"><b>Welcome to TaskSetu</b><small>Last step: create your profile</small></div></header><main>${profileView(true)}</main>`; return; }
  const pj = localStorage.getItem('ts_join');
  if (pj) { localStorage.removeItem('ts_join'); go('join/' + pj); return; }
  const [v, a, b] = route();
  const V = { home, list, task, assign, group, groupedit, newgroup, join, search, reports, member, announcement, announcements, profile: () => profileView(false), notes };
  const view = V[v] ? v : 'home';
  app.innerHTML = header() + `<main>${V[view](a, b)}</main>` + nav(view);
  ensureUsers([...S.tasks.flatMap(t => [t.by, t.to]), ...S.groups.flatMap(g => g.members), ...S.notes.map(n => n.from)]);
}

function header() {
  const n = unread();
  return `<header class="top"><img class="logo" src="icons/mark.png" alt="" onclick="App.go('home')">
  <div class="n"><small>Welcome,</small><b>${esc(S.me.name)}</b></div>
  <button class="bell" onclick="App.go('notes')" aria-label="Notifications">🔔<i id="badge" ${n ? '' : 'hidden'}>${n}</i></button>
  <img class="av" src="${pic(S.me.photo)}" onclick="App.go('profile')" alt=""></header>`;
}
function nav(v) {
  const it = [['home', '🏠', 'Home'], ['search', '📝', 'Assign'], ['reports', '📊', 'Reports'], ['join', '🔗', 'Join'], ['profile', '👤', 'Profile']];
  return `<nav class="nav">${it.map(([k, i, l]) => `<a class="${v === k ? 'on' : ''}" onclick="App.go('${k}')"><span>${i}</span>${l}</a>`).join('')}</nav>`;
}
const back = () => `<button class="back" onclick="history.length>1?history.back():App.go('home')">← Back</button>`;
const pwField = (id, ph, ac) => `<div class="pw"><input id="${id}" type="password" placeholder="${ph}" autocomplete="${ac}"><button type="button" onclick="App.togglePw('${id}',this)">Show</button></div>`;

/* ============ auth (email + password, works with any official domain) ============ */
function installHint() {
  if (standalone()) return '';
  if (S.deferredPrompt) return `<button class="b ok full" onclick="App.install()">📲 Install TaskSetu App</button>`;
  if (isIOS) return `<div class="banner info">📲 <div>Install on iPhone: open in <b>Safari</b> → tap <b>Share</b> → <b>Add to Home Screen</b>. Then login from the app icon.</div></div>`;
  return '';
}
function authView() {
  const v = S.authView;
  const hero = `<div class="hero"><img src="icons/icon-512.png" alt="TaskSetu"><p class="muted">Official Task Assignment &amp; Tracking</p></div>`;
  if (v === 'signup') return hero + `<main><div class="card"><h2>Create Account</h2><p class="muted">One-time sign up. Use your official email.</p>
    <label>Email <span class="req">*</span></label><input id="em" type="email" inputmode="email" autocomplete="email" placeholder="name@hpcl.in">
    <label>Create password <span class="req">*</span></label>${pwField('pw', 'Minimum 8 characters', 'new-password')}
    <label>Confirm password <span class="req">*</span></label>${pwField('pw2', 'Re-enter password', 'new-password')}
    <button class="b full" id="sbtn" onclick="App.signup()">Create Account</button>
    <p class="muted" style="text-align:center">Already registered? <button class="link" onclick="App.authView('login')">Login</button></p></div>${installHint()}</main>`;
  if (v === 'forgot') return hero + `<main><div class="card"><h2>Reset Password</h2>
    <label>Registered email</label><input id="em" type="email" inputmode="email" autocomplete="email">
    <button class="b full" onclick="App.reset()">Send Reset Link</button>
    <p class="muted">Not received in 5 minutes? Check Junk/Quarantine. Official mail servers may block it – contact the app admin.</p>
    <button class="link" onclick="App.authView('login')">← Back to Login</button></div></main>`;
  return hero + `<main><div class="card"><h2>Login</h2>
    <label>Email</label><input id="em" type="email" inputmode="email" autocomplete="username" placeholder="name@hpcl.in">
    <label>Password</label>${pwField('pw', 'Your password', 'current-password')}
    <button class="b full" id="lbtn" onclick="App.login()">Login</button>
    <div class="row" style="justify-content:space-between"><button class="link" onclick="App.authView('forgot')">Forgot password?</button>
    <button class="link" onclick="App.authView('signup')">New user? Sign up</button></div></div>${installHint()}</main>`;
}

function verifyView() {
  return `<div class="hero"><img src="icons/icon-512.png" alt="TaskSetu"><p class="muted">Official Task Assignment &amp; Tracking</p></div><main><div class="card">
  <h2>📧 Verify your email</h2>
  <p>We sent a verification link to <b>${esc(S.user.email)}</b>. Open that email, tap the link, then come back and tap <b>I have verified</b>.</p>
  <p class="muted">Not received in 5 minutes? Check Junk / Quarantine. The email comes from <b>noreply@tasksetu-7bdad.firebaseapp.com</b>.</p>
  <button class="b full" id="vbtn" onclick="App.checkVerified()">I have verified</button>
  <div class="grid2" style="margin-top:4px"><button class="b s" id="vres" onclick="App.resendVerify()">Resend email</button><button class="b s" onclick="App.logout(true)">Logout</button></div>
  </div></main>`;
}

/* ============ task filters ============ */
const me = () => S.user.uid;
const isSelf = t => t.by === t.to;
const F = {
  pending: [t => t.to === me() && t.status !== 'Completed', 'My Pending Tasks'],
  review: [t => t.by === me() && !isSelf(t) && t.status === 'Submitted', 'Waiting for My Review'],
  assigned: [t => t.by === me() && !isSelf(t) && t.status !== 'Completed', 'Assigned by Me (Open)'],
  completed: [t => (t.to === me() || t.by === me()) && t.status === 'Completed', 'Completed Tasks'],
  self: [t => isSelf(t) && t.to === me(), 'My Self Tasks'],
  overdue: [t => (t.to === me() || t.by === me()) && isOverdue(t), 'Overdue Tasks']
};
const count = k => S.tasks.filter(F[k][0]).length;
const isOverdue = t => !!t.target && t.status !== 'Completed' && t.target < todayStr();
const ago = ms => { if (!ms) return ''; const m = Math.round((Date.now() - ms) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; return fmtDms(ms); };
const REMIND_GAP = 30 * 60 * 1000;
const canRemind = t => t.by === me() && !isSelf(t) && (t.status === 'Pending' || t.status === 'Redo');
const annExp = a => a.expiresOn ?? a.target ?? '';
const annActive = a => !a.cancelled && (!annExp(a) || annExp(a) >= todayStr());
const adminGroups = () => S.groups.filter(isAdmin);
const sortTasks = l => l.slice().sort((a, b) => {
  const ca = a.status === 'Completed', cb = b.status === 'Completed';
  if (ca !== cb) return ca ? 1 : -1;
  if (!ca) { const ta = a.target || '9999', tb = b.target || '9999'; if (ta !== tb) return ta < tb ? -1 : 1; }
  return (b.updatedAt || 0) - (a.updatedAt || 0);
});

/* ============ home ============ */
function home() {
  const notifBanner = (!('Notification' in window) || Notification.permission !== 'granted')
    ? `<div class="banner">🔔 <div class="f" style="flex:1">${isIOS && !standalone() ? 'Install the app (Share → Add to Home Screen) to get notifications.' : 'Turn on notifications to get task alerts.'}</div>${isIOS && !standalone() ? '' : `<button class="b sm" onclick="App.enablePush()">Enable</button>`}</div>` : '';
  const od = count('overdue'), act = S.announcements.filter(annActive);
  const annTop = act.length ? `<div class="annstrip">
    <div class="row"><b class="f">📢 Announcements</b>${act.length > 2 ? `<button class="link" style="padding:0" onclick="App.go('announcements')">View all (${act.length})</button>` : `<button class="link" style="padding:0" onclick="App.go('announcements')">Open</button>`}</div>
    ${act.slice(0, 2).map(a => `<div class="annmini" onclick="App.go('announcements')"><b>${esc(a.title)}</b><span>${esc(a.groupName || '')}${annExp(a) ? ' · till ' + fmtD(annExp(a)) : ''}</span></div>`).join('')}</div>` : '';
  return `${annTop}${notifBanner}${installHint()}
  <div class="tiles">
    <div class="tile t-pend" onclick="App.go('list/pending')"><div class="ic">⏳</div><div><b>${count('pending')}</b><span>My Pending</span></div></div>
    <div class="tile t-rev" onclick="App.go('list/review')"><div class="ic">🔍</div><div><b>${count('review')}</b><span>To Review</span></div></div>
    <div class="tile t-asg" onclick="App.go('list/assigned')"><div class="ic">📤</div><div><b>${count('assigned')}</b><span>Assigned by Me</span></div></div>
    <div class="tile t-done" onclick="App.go('list/completed')"><div class="ic">✅</div><div><b>${count('completed')}</b><span>Completed</span></div></div></div>
  ${od ? `<div class="banner" style="cursor:pointer;background:#fdf0ef;border-color:#efb1ac;color:#8c1d1d" onclick="App.go('list/overdue')">⚠️ <b>${od}</b> task(s) overdue – tap to view</div>` : ''}
  <div class="quick"><button class="b" onclick="App.go('search')">📝 Assign Task</button><button class="b o" onclick="App.go('assign/${sid(me())}')">🙋 Self Task</button></div>
  ${groupsBlock()}`;
}
/* ---- My Groups: rows, sort, pin, favourite ---- */
const GSORT = { recent: 'Recent activity', az: 'Name A–Z', za: 'Name Z–A', new: 'Newest first', old: 'Oldest first' };
const gActivity = g => Math.max(g.createdAt || 0,
  ...S.tasks.filter(t => t.groupId === g.id).map(t => t.updatedAt || t.createdAt || 0),
  ...S.announcements.filter(a => a.groupId === g.id).map(a => a.editedAt || a.at || 0));
const pinned = () => sids(S.me?.pinnedGroups), favs = () => sids(S.me?.favGroups);
function sortedGroups() {
  const mode = localStorage.getItem('ts_gsort') || 'recent', only = S.gfav, pin = pinned(), fav = favs();
  let l = S.groups.slice(); if (only) l = l.filter(g => fav.includes(g.id));
  const cmp = { recent: (a, b) => gActivity(b) - gActivity(a), az: (a, b) => a.name.localeCompare(b.name), za: (a, b) => b.name.localeCompare(a.name),
    new: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), old: (a, b) => (a.createdAt || 0) - (b.createdAt || 0) }[mode] || (() => 0);
  return l.sort((a, b) => (pin.includes(b.id) - pin.includes(a.id)) || cmp(a, b));
}
function groupsBlock() {
  const mode = localStorage.getItem('ts_gsort') || 'recent', l = sortedGroups(), pin = pinned(), fav = favs();
  return `<div class="row ghead"><h3 class="f">My Groups (${S.groups.length})</h3><button class="b o sm" onclick="App.go('newgroup')">＋ New</button></div>
  ${S.groups.length ? `<div class="row gctl"><select onchange="App.gsort(this.value)">${Object.entries(GSORT).map(([k, v]) => `<option value="${k}" ${k === mode ? 'selected' : ''}>↕ ${v}</option>`).join('')}</select>
   <span class="chip ${S.gfav ? '' : 'on'}" onclick="App.gfavOnly(false)">All</span><span class="chip ${S.gfav ? 'on' : ''}" onclick="App.gfavOnly(true)">★ Favourites</span></div>` : ''}
  <div class="glist">${l.map(g => {
    const open = S.tasks.filter(t => t.groupId === g.id && t.status !== 'Completed').length, act = gActivity(g);
    return `<div class="grow" onclick="App.go('group/${sid(g.id)}')"><img src="${gpic(g.photo)}" alt="">
     <div class="f"><b>${pin.includes(g.id) ? '📌 ' : ''}${esc(g.name)}${fav.includes(g.id) ? ' <span class="star">★</span>' : ''}</b>
     <small>${g.members.length} member${g.members.length === 1 ? '' : 's'}${open ? ' · ' + open + ' open' : ''}${act ? ' · ' + ago(act) : ''}</small></div>
     <button class="dots" aria-label="Options" onclick="event.stopPropagation();App.gmenu('${sid(g.id)}')">⋮</button></div>`;
  }).join('') || `<div class="empty">${S.gfav ? 'No favourite groups yet. Tap ⋮ on a group → Add to favourites.' : 'No groups yet. Tap ＋ New to create one.'}</div>`}</div>`;
}
function sheet(title, items) {
  document.querySelector('.sheetbg')?.remove();
  const bg = document.createElement('div'); bg.className = 'sheetbg';
  bg.innerHTML = `<div class="sheet"><div class="sh-t">${esc(title)}</div>${items.map((it, i) => `<button data-i="${i}" class="${it.danger ? 'danger' : ''}">${esc(it.label)}</button>`).join('')}<button data-i="x" class="cancel">Cancel</button></div>`;
  bg.onclick = e => { const i = e.target.dataset?.i; if (e.target === bg || i === 'x') return bg.remove(); if (i !== undefined) { bg.remove(); items[+i].run(); } };
  document.body.appendChild(bg);
}
function taskCard(t, opt = {}) {
  const self = isSelf(t), mine = t.by === me();
  const who = self ? '<span class="badge st-Self">Self task</span>'
    : mine ? `Assigned to: <b>${esc(uname(t.to))}</b>` : `Assigned by: <b>${esc(uname(t.by))}</b>`;
  const remind = opt.remind && canRemind(t)
    ? `<div class="cardact"><span class="muted">${t.remindedAt ? '🔔 Reminded ' + ago(t.remindedAt) : ''}</span><button class="b o sm" onclick="event.stopPropagation();App.remind('${t.id}')">🔔 Remind</button></div>` : '';
  return `<div class="card tc ${t.status}" onclick="App.go('task/${t.id}')">
  <div class="row"><div class="tt f">${esc(t.title)}</div><span class="badge st-${t.status}">${STATUS[t.status]}</span></div>
  <div class="meta">${who}${t.target ? `<br>Target date: <b>${fmtD(t.target)}</b>${isOverdue(t) ? ' <span class="badge st-Overdue">Overdue</span>' : ''}` : ''}${t.groupName ? `<br>Group: ${esc(t.groupName)}` : ''}</div>${remind}</div>`;
}
function list(k) {
  const key = F[k] ? k : 'pending', f = F[key], l = sortTasks(S.tasks.filter(f[0]));
  return back() + `<div class="row"><h3 class="f">${f[1]} (${l.length})</h3>${l.length ? `<button class="b s sm" onclick="App.quickExport('${key}','xlsx')">⬇ Excel</button> <button class="b s sm" onclick="App.quickExport('${key}','pdf')">⬇ PDF</button>` : ''}</div>
  ${l.map(t => taskCard(t, { remind: key === 'assigned' || key === 'overdue' })).join('') || '<div class="empty">No tasks here 👍</div>'}`;
}

/* ============ task detail ============ */
function task(id) {
  const t = S.tasks.find(x => x.id === id);
  if (!t) return back() + '<div class="empty">Task not found or you do not have access.</div>';
  const self = isSelf(t), hist = t.history || [], last = hist[hist.length - 1];
  const histItem = x => `<div class="hist"><b>${esc(uname(x.by))}</b> <span class="muted">· ${fmt(x.at)}</span>
    <div style="white-space:pre-wrap;margin-top:3px">${esc(x.msg)}</div>
    ${(x.files || []).map(f => `<span class="file" onclick="App.dl('${f.id}')">📎 ${esc(f.name)}</span>`).join('')}</div>`;
  let h = back() + `<div class="card">
  <div class="row" style="align-items:flex-start"><h2 class="f" style="margin:0">${esc(t.title)}</h2><span class="badge st-${t.status}">${STATUS[t.status]}</span></div>
  <p class="desc">${esc(t.details) || '<span class="muted">No description</span>'}</p>
  <div class="kv">🎯 Target date: <b>${t.target ? fmtD(t.target) : 'Not set'}</b> ${isOverdue(t) ? '<span class="badge st-Overdue">Overdue</span>' : ''}</div></div>`;

  // latest submission / re-do note stays visible – the reviewer and assignee need it
  if ((t.status === 'Submitted' || t.status === 'Redo') && last && hist.length > 1)
    h += `<div class="card"><h3 style="margin:0 0 4px">${t.status === 'Submitted' ? '📥 Submission' : '↺ Re-do notes'}</h3>${histItem(last)}</div>`;

  if (t.to === me() && (t.status === 'Pending' || t.status === 'Redo'))
    h += `<div class="card"><h3 style="margin-top:0">${self ? '✅ Mark as Completed' : '✅ Submit as Completed'}</h3>
    <label>Completion details</label><textarea id="rem" maxlength="1800" placeholder="What was done, remarks…"></textarea>
    <label>Attach files (PDF, photo, Word, Excel)</label><input type="file" id="fl" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx">
    <p class="muted">Photos are compressed automatically. Other files up to 700 KB each.</p>
    <button class="b ok full" id="sb" onclick="App.submit('${t.id}')">${self ? 'Mark Completed' : 'Submit for Review'}</button></div>`;

  if (t.by === me() && !self && t.status === 'Submitted') {
    const m = S.reviewMode;
    h += `<div class="card"><h3 style="margin-top:0">🔍 Review</h3>
    <div class="rtiles"><div class="rt done ${m === 'done' ? 'on' : ''}" onclick="App.reviewMode('done')"><span>✔</span>Done</div>
    <div class="rt redo ${m === 'redo' ? 'on' : ''}" onclick="App.reviewMode('redo')"><span>↺</span>Re-Do</div></div>
    ${m === 'done' ? `<label>Remarks (optional)</label><textarea id="rv" maxlength="1800" placeholder="e.g. Good work"></textarea>
      <button class="b ok full" id="rvb" onclick="App.review('${t.id}',true)">Submit – Mark as Done</button>` : ''}
    ${m === 'redo' ? `<label>Re-do notes <span class="req">*</span></label><textarea id="rv" maxlength="1800" placeholder="What needs to be corrected"></textarea>
      <label>New target date (optional)</label><input type="date" id="rtg" min="${todayStr()}" value="${t.target && t.target >= todayStr() ? t.target : ''}">
      <button class="b no full" id="rvb" onclick="App.review('${t.id}',false)">Submit – Send for Re-Do</button>` : ''}</div>`;
  }

  if (canRemind(t))
    h += `<div class="card row"><div class="f"><b>🔔 Reminder</b><div class="muted">${t.remindedAt ? 'Last reminded ' + ago(t.remindedAt) : 'Send a push / email reminder to ' + esc(uname(t.to))}</div></div>
    <button class="b o sm" onclick="App.remind('${t.id}')">Send Reminder</button></div>`;

  h += `<details class="card more"><summary>More details</summary>
  <div class="kvs">
   <div><span>Assigned by</span><b>${esc(uname(t.by))}</b></div>
   <div><span>Assigned to</span><b>${self ? 'Self task' : esc(uname(t.to))}</b></div>
   <div><span>Group</span><b>${esc(t.groupName || '—')}</b></div>
   <div><span>Task ID</span><b>${t.id.slice(0, 8).toUpperCase()}</b></div>
   <div><span>Created</span><b>${fmt(t.createdAt)}</b></div>
   ${t.submittedAt ? `<div><span>Submitted</span><b>${fmt(t.submittedAt)}</b></div>` : ''}
   ${t.completedAt ? `<div><span>Completed</span><b>${fmt(t.completedAt)}</b></div>` : ''}
   ${t.remindedAt ? `<div><span>Last reminder</span><b>${fmt(t.remindedAt)}</b></div>` : ''}
  </div>
  <h3>Activity</h3>${hist.slice().reverse().map(histItem).join('')}
  ${t.by === me() && t.status !== 'Completed' ? `<button class="link" style="color:#c62828" onclick="App.delTask('${t.id}')">🗑 Delete this task</button>` : ''}
  </details>`;
  return h;
}

/* ============ assign ============ */
function assign(to, gid) {
  const g = gid && S.groups.find(x => x.id === gid), self = to === me();
  if (!S.users[to]) ensureUsers([to]);
  return back() + `<div class="card"><h2>${self ? '🙋 New Self Task' : '📝 Assign New Task'}</h2>
  <div class="row" style="margin-top:6px"><img class="av sm" src="${pic(S.users[to]?.photo)}"><div class="f"><b>${self ? 'Myself' : esc(uname(to))}</b><div class="muted">${esc(S.users[to]?.shortId || '')}${g ? ' · Group: ' + esc(g.name) : ''}</div></div></div>
  <label>Task title <span class="req">*</span></label><input id="tt" maxlength="120" placeholder="e.g. Submit hydrant line test report">
  <label>Task details</label><textarea id="td" maxlength="5000" placeholder="Scope, instructions, references…"></textarea>
  <label>Target date (optional)</label><input type="date" id="tg" min="${todayStr()}">
  <button class="b full" id="ab" onclick="App.assign('${to}','${gid || ''}')">${self ? 'Create Self Task' : 'Assign Task & Notify'}</button></div>`;
}

/* ============ groups ============ */
function newgroup() {
  return back() + `<div class="card"><h2>👥 Create Official Group</h2>
  <div style="text-align:center"><img id="gprev" class="av big" src="${GRPPIC}"></div>
  <label>Group picture</label><input type="file" id="gp" accept="image/*" onchange="App.previewPic(this,'gprev')">
  <label>Group name <span class="req">*</span></label><input id="gn" maxlength="60" placeholder="e.g. Anantapur Project Team">
  <button class="b full" id="gb" onclick="App.mkGroup()">Create Group</button></div>`;
}
const isAdmin = g => !!g && (g.admin === me() || (g.admins || []).includes(me()));
const isCoAdmin = (g, id) => !!g && (g.admins || []).includes(id);
function groupedit(id) {
  const g = S.groups.find(x => x.id === id);
  if (!isAdmin(g)) return back() + '<div class="empty">Only the group admin can edit.</div>';
  return back() + `<div class="card"><h2>✏️ Edit Group</h2>
  <div style="text-align:center"><img id="gprev" class="av big" src="${gpic(S.tmpGroupPhoto || g.photo)}"></div>
  <label>Group picture</label><input type="file" accept="image/*" onchange="App.previewPic(this,'gprev')">
  <label>Group name</label><input id="gn" maxlength="60" value="${esc(g.name)}">
  <button class="b full" id="gb" onclick="App.saveGroup('${g.id}')">Save</button></div>
  ${g.admin === me() ? `<button class="link" style="color:#c62828" onclick="App.delGroup('${g.id}')">🗑 Delete group</button>` : ''}`;
}
const joinLink = id => location.origin + location.pathname + '#/join/' + id;
function group(id) {
  const g = S.groups.find(x => x.id === id);
  if (!g) return back() + `<div class="empty">You are not a member of this group.<br><button class="b" onclick="App.go('join/${esc(id)}')">Join group ${esc(id)}</button></div>`;
  const adm = isAdmin(g);
  const gf = S.gf[id] || (S.gf[id] = { member: '', status: 'open' });
  let gt = S.tasks.filter(t => t.groupId === id);
  const c = st => gt.filter(t => st === 'open' ? (t.status === 'Pending' || t.status === 'Redo') : t.status === st).length;
  let shown = gt.filter(t => !gf.member || t.to === gf.member || t.by === gf.member);
  if (gf.status === 'open') shown = shown.filter(t => t.status === 'Pending' || t.status === 'Redo');
  else if (gf.status) shown = shown.filter(t => t.status === gf.status);
  shown = sortTasks(shown);
  const chip = (k, l) => `<span class="chip ${gf.status === k ? 'on' : ''}" onclick="App.gfilter('${id}','status','${k}')">${l}</span>`;
  return back() + `<div class="card row"><img class="av big" src="${gpic(g.photo)}" style="border-color:#e7eefb;cursor:pointer" onclick="App.photo('g','${g.id}')"><div class="f"><h2 style="margin:0">${esc(g.name)}</h2>
  <div class="muted" style="line-height:1.6">Group ID: <b>${g.id}</b> <button class="link" style="padding:0" onclick="App.copy('${g.id}')">Copy</button><br>Admin: ${esc(uname(g.admin))} · ${g.members.length} members</div>
  ${adm ? `<button class="b s sm" style="margin-top:6px" onclick="App.go('groupedit/${g.id}')">✏️ Edit group</button>` : ''}${g.admin !== me() ? ` <button class="link" style="color:#c62828;padding:4px 0" onclick="App.leaveGroup('${g.id}')">Leave group</button>` : ''}</div></div>
  <details class="card" style="padding:10px 14px"><summary style="cursor:pointer;font-weight:650;color:#0b3d91">🔗 Invite / Add Members</summary>
  <p class="muted">Share the Group ID or join link.</p><button class="b w sm" onclick="App.shareWA('${g.id}')">WhatsApp</button> <button class="b sm" onclick="App.share('${g.id}')">Copy / Share</button>
  ${adm ? `<label>Add by User ID, mobile or email</label><div class="row"><input id="addm" class="f" placeholder="User ID / mobile / email"><button class="b sm" onclick="App.addMember('${g.id}')">Add</button></div>` : ''}</details>
  <div class="tiles g3">
   <div class="tile mini t-pend" onclick="App.gfilter('${id}','status','open')"><b>${c('open')}</b><span>Open</span></div>
   <div class="tile mini t-rev" onclick="App.gfilter('${id}','status','Submitted')"><b>${c('Submitted')}</b><span>Under Review</span></div>
   <div class="tile mini t-done" onclick="App.gfilter('${id}','status','Completed')"><b>${c('Completed')}</b><span>Completed</span></div></div>
  <h3>Members (${g.members.length})</h3><p class="muted" style="margin:-4px 2px 4px">Tap a name for profile${adm ? ', admin rights or removal' : ''}.</p>
  ${g.members.map(m => `<div class="card row" style="padding:10px 12px"><img class="av sm" style="cursor:pointer" src="${pic(S.users[m]?.photo)}" onclick="App.go('member/${m}/${g.id}')"><div class="f" style="cursor:pointer" onclick="App.go('member/${m}/${g.id}')"><b>${m === me() ? 'You' : esc(uname(m))}</b> ${m === g.admin ? '<span class="badge st-Admin">Owner</span>' : isCoAdmin(g, m) ? '<span class="badge st-Admin">Admin</span>' : ''}<div class="muted">${esc(S.users[m]?.designation || S.users[m]?.shortId || '')}</div></div>
   <button class="b sm" onclick="App.go('assign/${m}/${g.id}')">${m === me() ? 'Self' : 'Assign'}</button></div>`).join('')}
  <div class="row"><h3 class="f">📢 Announcements</h3>${adm ? `<button class="b sm" onclick="App.go('announcement/${g.id}')">+ New</button>` : ''}</div>
  ${S.announcements.filter(a => a.groupId === g.id && annActive(a)).map(annCard).join('') || '<p class="muted">No active announcements</p>'}
  <div class="row"><h3 class="f">Group Tasks (${shown.length})</h3>${shown.length ? `<button class="b s sm" onclick="App.groupExport('${g.id}')">⬇ Export</button>` : ''}</div>
  ${adm ? `<select onchange="App.gfilter('${id}','member',this.value)"><option value="">👥 All members</option>${g.members.map(m => `<option value="${m}" ${gf.member === m ? 'selected' : ''}>${esc(m === me() ? 'You' : uname(m))}</option>`).join('')}</select>` : '<p class="muted">You see tasks you assigned or received. Admins see group tasks created while they were admin.</p>'}
  <div class="sel" style="margin:8px 0">${chip('open', 'Open')}${chip('Submitted', 'Under Review')}${chip('Completed', 'Completed')}${chip('', 'All')}</div>
  ${shown.map(taskCard).join('') || '<div class="empty">No tasks</div>'}`;
}
function join(code) {
  return `<div class="card"><h2>🔗 Join a Group</h2><label>Group ID</label>
  <input id="jg" value="${esc(code || '')}" placeholder="e.g. G7KM2QP" style="text-transform:uppercase">
  <button class="b full" onclick="App.join()">Join Group</button>
  <p class="muted">Ask the group admin for the Group ID or join link.</p></div>`;
}

/* ============ member profile & announcements ============ */
function member(id, gid) {
  const u = S.users[id];
  if (!u) { ensureUsers([id]); return back() + '<div class="empty">Loading profile…</div>'; }
  const g = gid ? S.groups.find(x => x.id === gid) : null, adm = isAdmin(g), owner = g && g.admin === id, co = isCoAdmin(g, id);
  const role = !g ? '' : owner ? '<span class="badge st-Admin">Group owner</span>' : co ? '<span class="badge st-Admin">Group admin</span>' : '<span class="badge st-Self">Member</span>';
  const canManage = g && adm && !owner && id !== me();
  return back() + `<div class="card" style="text-align:center"><img class="av big" style="width:120px;height:120px;cursor:pointer;border-color:#e2e7f0" src="${pic(u.photo)}" onclick="App.photo('u','${sid(id)}')">
  <h2 style="margin-top:10px">${esc(u.name)}</h2><p class="muted" style="line-height:1.7">${u.designation ? esc(u.designation) + '<br>' : ''}User ID: <b>${esc(u.shortId || '')}</b>${g ? '<br>' + esc(g.name) + ' · ' + role : ''}</p></div>
  <div class="mact">
   ${id !== me() ? `<button class="b full" onclick="App.go('assign/${sid(id)}${g ? '/' + sid(g.id) : ''}')">📝 Assign Task</button>` : ''}
   ${canManage ? `<button class="b o full" onclick="App.toggleAdmin('${sid(g.id)}','${sid(id)}')">${co ? '⬇ Remove as admin' : '⭐ Make group admin'}</button>
   <button class="b full danger-o" onclick="App.removeMember('${sid(g.id)}','${sid(id)}')">🚫 Remove from group</button>` : ''}
     ${g && g.admin === me() && id !== me() ? `<button class="b s full" onclick="App.transferOwner('${sid(g.id)}','${sid(id)}')">👑 Make group owner (hand over)</button>` : ''}
     ${g && owner && adm && id !== me() ? '<p class="muted" style="text-align:center">The group owner cannot be removed. Only the owner can hand over ownership.</p>' : ''}
  </div>`;
}
function annCard(a) {
  const g = S.groups.find(x => x.id === a.groupId), adm = isAdmin(g), act = annActive(a), exp = annExp(a);
  const state = a.cancelled ? '<span class="badge st-Redo">Cancelled</span>' : !act ? '<span class="badge st-Self">Expired</span>'
    : exp ? `<span class="badge st-Submitted">Till ${fmtD(exp)}</span>` : '';
  return `<div class="card ann ${act ? '' : 'off'}">
  <div class="row" style="align-items:flex-start"><b class="f" style="font-size:15.5px">${esc(a.title)}</b>${state}</div>
  <div class="desc" style="margin:6px 0">${esc(a.body)}</div>
  <div class="muted">${esc(a.groupName || '')} · ${esc(uname(a.by))} · ${fmt(a.at)}${a.editedAt ? ' · edited' : ''}</div>
  ${adm && !a.cancelled ? `<div class="cardact" style="justify-content:flex-end;gap:8px"><button class="b s sm" onclick="App.go('announcement/${a.groupId}/${a.id}')">✏️ Edit</button>${act ? `<button class="b s sm" style="color:#9b1c1c" onclick="App.cancelAnn('${a.id}')">✕ Cancel</button>` : ''}</div>` : ''}</div>`;
}
function announcement(gid, annId) {
  const a = annId ? S.announcements.find(x => x.id === annId) : null;
  const ags = adminGroups();
  if (!ags.length) return back() + '<div class="empty">Only group admins can post announcements.</div>';
  if (annId && (!a || !isAdmin(S.groups.find(x => x.id === a.groupId)))) return back() + '<div class="empty">Announcement not found or you are not an admin.</div>';
  const sel = a ? a.groupId : (gid && ags.some(g => g.id === gid) ? gid : ags[0].id);
  return back() + `<div class="card"><h2>📢 ${a ? 'Edit Announcement' : 'New Announcement'}</h2>
  <label>Group</label>${a ? `<input value="${esc(a.groupName)}" readonly style="background:#f3f5f9">`
    : `<select id="an-group">${ags.map(g => `<option value="${g.id}" ${g.id === sel ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>`}
  <label>Title <span class="req">*</span></label><input id="an-title" maxlength="120" value="${esc(a?.title || '')}" placeholder="e.g. Safety meeting tomorrow">
  <label>Description <span class="req">*</span></label><textarea id="an-body" maxlength="5000" placeholder="Details of the notice…">${esc(a?.body || '')}</textarea>
  <label>Visible till (optional)</label><input id="an-date" type="date" min="${todayStr()}" value="${esc(a ? annExp(a) : '')}">
  <p class="muted">After this date the notice hides automatically. Leave blank to keep it until you cancel it.</p>
  ${a ? '<label class="chk"><input type="checkbox" id="an-notify"> Notify members about this update</label>' : ''}
  <button class="b full" id="an-save" onclick="App.saveAnn('${sel}','${a ? a.id : ''}')">${a ? 'Save Changes' : 'Publish to Group'}</button></div>`;
}
function announcements() {
  const act = S.announcements.filter(annActive);
  const old = S.announcements.filter(a => !annActive(a) && isAdmin(S.groups.find(g => g.id === a.groupId)));
  return back() + `<div class="row"><h3 class="f">📢 Announcements (${act.length})</h3>${adminGroups().length ? `<button class="b sm" onclick="App.go('announcement')">＋ New</button>` : ''}</div>
  ${act.map(annCard).join('') || '<div class="empty">No active announcements</div>'}
  ${old.length ? `<details class="card more"><summary>Expired / cancelled (${old.length})</summary>${old.map(annCard).join('')}</details>` : ''}`;
}
/* ============ search / assign anyone ============ */
const contactsOK = () => 'contacts' in navigator && 'ContactsManager' in window;
function search() {
  return `<div class="card"><h2>📝 Assign a Task</h2>
  <input id="q" type="search" autocomplete="off" placeholder="Type name, mobile, email or User ID" oninput="App.suggest(this.value)" style="margin-top:8px">
  ${contactsOK() ? '<button class="b s sm" style="margin-top:8px" onclick="App.pickContact()">📱 Pick from phone contacts</button>' : ''}
  <div id="sugg"></div></div>
  <div class="card row" style="padding:10px 12px"><img class="av sm" src="${pic(S.me.photo)}"><div class="f"><b>Myself</b><div class="muted">Create a self task</div></div><button class="b o sm" onclick="App.go('assign/${me()}')">Self task</button></div>
  <h3>Assign within my groups (${S.groups.length})</h3>
  ${S.groups.map(g => `<details class="card gsel"><summary><img src="${gpic(g.photo)}" alt=""><div class="f"><b>${esc(g.name)}</b><div class="muted">${g.members.length} members</div></div></summary>
   ${g.members.map(m => `<div class="row mrow"><img class="av sm" src="${pic(S.users[m]?.photo)}"><div class="f"><b>${m === me() ? 'You' : esc(uname(m))}</b><div class="muted">${esc(S.users[m]?.designation || S.users[m]?.shortId || '')}</div></div>
   <button class="b sm" onclick="App.go('assign/${m}/${g.id}')">${m === me() ? 'Self' : 'Assign'}</button></div>`).join('')}</details>`).join('') || '<div class="empty">You have not joined any group yet.</div>'}`;
}
const hl = (txt, q) => { const t = esc(txt || ''); if (!q) return t; const i = (txt || '').toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? t : esc(txt.slice(0, i)) + '<mark>' + esc(txt.slice(i, i + q.length)) + '</mark>' + esc(txt.slice(i + q.length)); };
function renderSugg(list, q, loading, invitePhone) {
  const box = $('#sugg'); if (!box) return;
  const rows = list.slice(0, 12).map(u => `<div class="row sug" onclick="App.go('assign/${u.id}')"><img class="av sm" src="${pic(u.photo)}"><div class="f"><b>${hl(u.name, q)}</b>
    <div class="muted">${hl(u.phone || '', q.replace(/\D/g, '') || '§')} ${u.designation ? '· ' + esc(u.designation) : ''} · ${esc(u.shortId || '')}</div></div><span class="b sm">Assign</span></div>`).join('');
  const inv = invitePhone ? `<div class="banner info" style="margin-top:8px">📨 <div class="f" style="flex:1">${esc(invitePhone)} is not on TaskSetu yet.</div><button class="b w sm" onclick="App.invite('${sid(invitePhone)}')">Invite</button></div>` : '';
  box.innerHTML = rows + (loading ? '<div class="muted" style="padding:8px 4px">Searching…</div>' : (!list.length && !inv ? '<div class="muted" style="padding:8px 4px">No match. Name search matches the start of the name (e.g. "Ravi").</div>' : '')) + inv;
}
function localMatch(q) {
  const l = q.toLowerCase(), d = q.replace(/\D/g, '');
  return Object.values(S.users).filter(u => u && u.id !== me() && u.name && ((u.name || '').toLowerCase().includes(l) || (d.length >= 3 && (u.phone || '').includes(d)) || (u.emailLower || '').includes(l) || (u.shortId || '').toLowerCase() === l));
}
async function findUsers(q) {
  q = q.trim(); if (!q) return [];
  const c = collection(db, 'users'), d = q.replace(/\D/g, ''), qs = [];
  const range = (f, v) => query(c, where(f, '>=', v), where(f, '<=', v + '\uf8ff'), limit(10));
  if (/^U[A-Z0-9]{7}$/i.test(q)) qs.push(query(c, where('shortId', '==', q.toUpperCase()), limit(5)));
  if (/^\+?[\d\s-]+$/.test(q) && d.length >= 3) qs.push(range('phone', d.length > 10 ? d.slice(-10) : d));
  else if (q.includes('@')) qs.push(range('emailLower', q.toLowerCase()));
  else qs.push(range('nameLower', q.toLowerCase()));
  const snaps = await Promise.all(qs.map(x => getDocs(x).catch(() => null)));
  const out = new Map();
  snaps.forEach(s => s && s.docs.forEach(x => { const u = clean('users', x.id, x.data()); if (u) out.set(x.id, u); }));
  return [...out.values()];
}

/* ============ analysis ============ */
const DAY = 86400000;
const doneAt = t => t.submittedAt || t.completedAt || 0;   // on-time judged on the assignee's submission, not review delay
const onTime = t => t.status === 'Completed' && t.target && doneAt(t) && doneAt(t) <= new Date(t.target + 'T23:59:59').getTime();
const redoCount = t => (t.history || []).filter(h => (h.msg || '').startsWith('↺')).length;
const pct = (a, b) => b ? Math.round(a * 100 / b) : null;
function metrics(l) {
  const done = l.filter(t => t.status === 'Completed'), withT = done.filter(t => t.target);
  const days = done.filter(t => t.completedAt && t.createdAt).map(t => (t.completedAt - t.createdAt) / DAY);
  const reviewed = l.filter(t => t.status === 'Completed' || t.status === 'Redo' || redoCount(t));
  const k = {
    total: l.length, done: done.length, open: l.filter(t => t.status === 'Pending' || t.status === 'Redo').length,
    review: l.filter(t => t.status === 'Submitted').length, overdue: l.filter(isOverdue).length,
    completion: pct(done.length, l.length), ontime: pct(withT.filter(onTime).length, withT.length),
    avgDays: days.length ? (days.reduce((a, b) => a + b, 0) / days.length) : null,
    redoRate: pct(reviewed.filter(t => redoCount(t) > 0).length, reviewed.length)
  };
  const by = new Map();
  l.filter(t => !isSelf(t)).forEach(t => { if (!by.has(t.to)) by.set(t.to, []); by.get(t.to).push(t); });
  const members = [...by.entries()].map(([id, ts]) => {
    const d = ts.filter(t => t.status === 'Completed'), wt = d.filter(t => t.target), dd = d.filter(t => t.completedAt && t.createdAt).map(t => (t.completedAt - t.createdAt) / DAY);
    return { id, name: uname(id), assigned: ts.length, done: d.length, open: ts.filter(t => t.status !== 'Completed').length,
      ontime: pct(wt.filter(onTime).length, wt.length), overdue: ts.filter(isOverdue).length, redo: ts.reduce((a, t) => a + redoCount(t), 0),
      avgDays: dd.length ? dd.reduce((a, b) => a + b, 0) / dd.length : null };
  }).sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));
  const now = new Date(); now.setHours(0, 0, 0, 0); const dow = (now.getDay() + 6) % 7; const w0 = now.getTime() - dow * DAY;
  const weeks = Array.from({ length: 8 }, (_, i) => { const s = w0 - (7 - i) * 7 * DAY; return { s, e: s + 7 * DAY, created: 0, closed: 0 }; });
  l.forEach(t => weeks.forEach(w => { if (t.createdAt >= w.s && t.createdAt < w.e) w.created++; if (t.completedAt >= w.s && t.completedAt < w.e) w.closed++; }));
  return { k, members, weeks };
}
const fmtP = v => v === null ? '—' : v + '%';
const fmtDays = v => v === null ? '—' : (v < 1 ? '<1' : v.toFixed(1)) + ' d';
function analysisView(l) {
  if (!l.length) return '';
  const { k, members, weeks } = metrics(l);
  const seg = (n, cls) => n ? `<span class="${cls}" style="flex:${n}" title="${n}"></span>` : '';
  const mx = Math.max(1, ...weeks.map(w => Math.max(w.created, w.closed)));
  return `<div class="card"><h3 style="margin-top:0">📈 Analysis</h3>
  <div class="kpis">
   <div><b>${fmtP(k.completion)}</b><span>Completion</span></div>
   <div><b>${fmtP(k.ontime)}</b><span>On-time</span></div>
   <div><b>${fmtDays(k.avgDays)}</b><span>Avg. to close</span></div>
   <div><b class="${k.overdue ? 'bad' : ''}">${k.overdue}</b><span>Overdue</span></div>
   <div><b>${k.review}</b><span>Under review</span></div>
   <div><b>${fmtP(k.redoRate)}</b><span>Re-do rate</span></div></div>
  <div class="sbar">${seg(k.done, 'c')}${seg(k.review, 'r')}${seg(k.open - k.overdue > 0 ? k.open - k.overdue : 0, 'p')}${seg(k.overdue, 'o')}</div>
  <div class="legend"><i class="c"></i>Done ${k.done} <i class="r"></i>Review ${k.review} <i class="p"></i>Open ${Math.max(0, k.open - k.overdue)} <i class="o"></i>Overdue ${k.overdue}</div>
  <h4>Last 8 weeks</h4>
  <div class="weeks">${weeks.map(w => `<div class="wk"><div class="bars"><span class="cr" style="height:${w.created / mx * 100}%"></span><span class="cl" style="height:${w.closed / mx * 100}%"></span></div><small>${new Date(w.s).getDate()}/${new Date(w.s).getMonth() + 1}</small></div>`).join('')}</div>
  <div class="legend"><i class="cr"></i>Created <i class="cl"></i>Completed</div>
  ${members.length ? `<h4>Member-wise</h4><div class="tblwrap"><table class="mt"><tr><th>Member</th><th>Tasks</th><th>Done</th><th>On-time</th><th>Overdue</th><th>Re-do</th><th>Avg</th></tr>
   ${members.map(m => `<tr onclick="App.rfilter('member','${m.id}')"><td>${esc(m.id === me() ? 'You' : m.name)}</td><td>${m.assigned}</td><td>${m.done}</td><td>${fmtP(m.ontime)}</td><td class="${m.overdue ? 'bad' : ''}">${m.overdue}</td><td>${m.redo}</td><td>${fmtDays(m.avgDays)}</td></tr>`).join('')}</table></div>` : ''}
  <p class="muted" style="margin-bottom:0">On-time = submitted by the target date (tasks with a target only). Avg = days from assignment to completion. Figures come from task records only – consider task size and dependencies before drawing conclusions.</p></div>`;
}

/* ============ reports & export ============ */
function reportTasks() {
  const f = S.rf; let l = S.tasks.filter(t => t.by === me() || t.to === me() || (t.groupId && isAdmin(S.groups.find(g => g.id === t.groupId))));
  if (f.scope === 'personal') l = l.filter(t => !t.groupId);
  else if (f.scope !== 'all') l = l.filter(t => t.groupId === f.scope);
  if (f.member) l = l.filter(t => t.to === f.member || t.by === f.member);
  if (f.role === 'toMe') l = l.filter(t => t.to === me() && !isSelf(t));
  if (f.role === 'byMe') l = l.filter(t => t.by === me() && !isSelf(t));
  if (f.role === 'self') l = l.filter(t => isSelf(t));
  if (f.status === 'Overdue') l = l.filter(isOverdue);
  else if (f.status) l = l.filter(t => t.status === f.status);
  const fromMs = f.from ? new Date(f.from + 'T00:00:00').getTime() : 0, toMs = f.to ? new Date(f.to + 'T23:59:59').getTime() : Infinity;
  l = l.filter(t => (t.createdAt || 0) >= fromMs && (t.createdAt || 0) <= toMs);
  return sortTasks(l);
}
function reportsAnn() {
  const f = S.raf, opt = (v, l2, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l2)}</option>`;
  const fromMs = f.from ? new Date(f.from + 'T00:00:00').getTime() : 0, toMs = f.to ? new Date(f.to + 'T23:59:59').getTime() : Infinity;
  const st = a => a.cancelled ? 'cancelled' : annActive(a) ? 'active' : 'expired';
  const l = S.announcements.filter(a => (!a.cancelled || isAdmin(S.groups.find(g => g.id === a.groupId))) && (!f.scope || a.groupId === f.scope) && (!f.status || st(a) === f.status) && (a.at || 0) >= fromMs && (a.at || 0) <= toMs);
  return `<div class="card">
  <div class="filters">
   <div><label>Group</label><select onchange="App.rafilter('scope',this.value)">${opt('', 'All groups', f.scope)}${S.groups.map(x => opt(x.id, x.name, f.scope)).join('')}</select></div>
   <div><label>Status</label><select onchange="App.rafilter('status',this.value)">${opt('', 'All', f.status)}${opt('active', 'Active', f.status)}${opt('expired', 'Expired', f.status)}${opt('cancelled', 'Cancelled', f.status)}</select></div></div>
  <div class="daterow">
   <div><label>Published from</label><input type="date" value="${esc(f.from)}" onchange="App.rafilter('from',this.value)"></div>
   <div><label>Published to</label><input type="date" value="${esc(f.to)}" onchange="App.rafilter('to',this.value)"></div></div>
  <div class="sumrow"><span class="badge st-Self">Total ${l.length}</span><span class="badge st-Submitted">Active ${l.filter(a => st(a) === 'active').length}</span><span class="badge st-Self">Expired ${l.filter(a => st(a) === 'expired').length}</span><span class="badge st-Redo">Cancelled ${l.filter(a => st(a) === 'cancelled').length}</span></div>
  <button class="b ok full" style="margin-top:10px" onclick="App.exportAnn()" ${l.length ? '' : 'disabled'}>⬇ Excel</button></div>
  ${l.map(annCard).join('') || '<div class="empty">No announcements match the filters</div>'}`;
}
function reports(mode) {
  const seg = `<div class="seg"><button class="${mode === 'ann' ? '' : 'on'}" onclick="App.go('reports')">📋 Tasks</button><button class="${mode === 'ann' ? 'on' : ''}" onclick="App.go('reports/ann')">📢 Announcements</button></div>`;
  if (mode === 'ann') { preloadExport(); return `<h2 style="margin:4px 2px 0">📊 Reports</h2>${seg}${reportsAnn()}`; }
  return `<h2 style="margin:4px 2px 0">📊 Reports</h2>${seg}` + reportsTasks();
}
function reportsTasks() {
  preloadExport();
  const f = S.rf, l = reportTasks();
  const g = S.groups.find(x => x.id === f.scope);
  const memberIds = g ? (isAdmin(g) ? g.members : [...new Set(S.tasks.filter(t => t.groupId === g.id).flatMap(t => [t.by, t.to]))])
    : [...new Set(S.tasks.flatMap(t => [t.by, t.to]))];
  const opt = (v, l2, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l2)}</option>`;
  const c = st => l.filter(t => t.status === st).length;
  return `<div class="card">
  <div class="filters">
   <div><label>Group</label><select onchange="App.rfilter('scope',this.value)">${opt('all', 'All tasks', f.scope)}${opt('personal', 'Without group', f.scope)}${S.groups.map(x => opt(x.id, x.name + (isAdmin(x) ? ' (Admin)' : ''), f.scope)).join('')}</select></div>
   <div><label>Member</label><select onchange="App.rfilter('member',this.value)">${opt('', 'All members', f.member)}${memberIds.map(m => opt(m, m === me() ? 'You' : uname(m), f.member)).join('')}</select></div>
   <div><label>Status</label><select onchange="App.rfilter('status',this.value)">${opt('', 'All', f.status)}${opt('Pending', 'Pending', f.status)}${opt('Submitted', 'Under Review', f.status)}${opt('Redo', 'Re-do', f.status)}${opt('Completed', 'Completed', f.status)}${opt('Overdue', 'Overdue', f.status)}</select></div>
   <div><label>Type</label><select onchange="App.rfilter('role',this.value)">${opt('', 'All', f.role)}${opt('toMe', 'Assigned to me', f.role)}${opt('byMe', 'Assigned by me', f.role)}${opt('self', 'Self tasks', f.role)}</select></div>
  </div>
  <div class="daterow">
   <div><label>Created from</label><input type="date" value="${esc(f.from)}" onchange="App.rfilter('from',this.value)"></div>
   <div><label>Created to</label><input type="date" value="${esc(f.to)}" onchange="App.rfilter('to',this.value)"></div></div>
  ${g && !isAdmin(g) ? '<p class="muted">Only the group admin sees every member’s tasks.</p>' : ''}
  <div class="sumrow"><span class="badge st-Self">Total ${l.length}</span><span class="badge st-Pending">Pending ${c('Pending') + c('Redo')}</span><span class="badge st-Submitted">Review ${c('Submitted')}</span><span class="badge st-Completed">Done ${c('Completed')}</span><span class="badge st-Overdue">Overdue ${l.filter(isOverdue).length}</span></div>
  <div class="grid2" style="margin-top:6px"><button class="b ok" onclick="App.exportX('xlsx')" ${l.length ? '' : 'disabled'}>⬇ Excel</button><button class="b no" onclick="App.exportX('pdf')" ${l.length ? '' : 'disabled'}>⬇ PDF</button></div>
  <button class="link" onclick="App.rreset()">Clear filters</button></div>
  ${analysisView(l)}
  <h3>Tasks (${l.length})</h3>
  ${l.slice(0, 50).map(t => taskCard(t)).join('') || '<div class="empty">No tasks match the filters</div>'}${l.length > 50 ? `<p class="muted" style="text-align:center">Showing 50 of ${l.length}. Export to see all.</p>` : ''}`;
}
const CDN = {
  xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
};
// v3.4: if the 3 files are uploaded to the lib/ folder on GitHub, they load from there (no CDN needed)
const LOCAL = { xlsx: 'lib/xlsx.full.min.js', jspdf: 'lib/jspdf.umd.min.js', autotable: 'lib/jspdf.plugin.autotable.min.js' };
const loadOne = src => new Promise((res, rej) => {
  const ex = document.querySelector(`script[src="${src}"]`);
  if (ex) { ex.dataset.ok ? res() : (ex.addEventListener('load', res), ex.addEventListener('error', rej)); return; }
  const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.ok = 1; res(); }; s.onerror = () => { s.remove(); rej(new Error('load')); }; document.head.appendChild(s);
});
const loadScript = k => loadOne(LOCAL[k]).catch(() => loadOne(CDN[k])).catch(() => { throw new Error('Could not load export tool. Check internet.'); });
const loadExportLibs = () => Promise.all([loadScript('xlsx'), loadScript('jspdf').then(() => loadScript('autotable'))]);
function preloadExport() { loadExportLibs().catch(() => { }); }
function rowsFor(list) {
  return list.map((t, i) => {
    const last = (t.history || []).slice(-1)[0];
    return {
      'S.No': i + 1, 'Task ID': t.id.slice(0, 8).toUpperCase(), 'Title': t.title, 'Details': t.details || '', 'Group': t.groupName || (isSelf(t) ? 'Self' : '-'),
      'Assigned By': uname(t.by), 'Assigned To': uname(t.to), 'Status': STATUS[t.status], 'Target Date': t.target ? fmtD(t.target) : '-',
      'Overdue': isOverdue(t) ? 'Yes' : 'No', 'Created On': fmtDms(t.createdAt), 'Submitted On': fmtDms(t.submittedAt) || '-',
      'Completed On': fmtDms(t.completedAt) || '-', 'Last Remark': last ? last.msg : ''
    };
  });
}
async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function doExport(type, list, title) {
  if (!list.length) return toast('Nothing to export');
  toast('Preparing ' + (type === 'xlsx' ? 'Excel' : 'PDF') + '…');
  try {
    await loadExportLibs();
    const rows = rowsFor(list), stamp = todayStr(), fname = `TaskSetu_${title.replace(/[^\w]+/g, '_')}_${stamp}`;
    if (type === 'xlsx') {
      const X = window.XLSX, ws = X.utils.json_to_sheet(rows);
      ws['!cols'] = [6, 10, 34, 40, 18, 18, 18, 13, 13, 9, 13, 13, 13, 40].map(w => ({ wch: w }));
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Tasks');
      const sum = [['TaskSetu – Task Report'], ['Report', title], ['Generated by', S.me.name], ['Generated on', fmt(Date.now())], [],
      ['Total', list.length], ['Pending / Re-do', list.filter(t => t.status === 'Pending' || t.status === 'Redo').length],
      ['Under Review', list.filter(t => t.status === 'Submitted').length], ['Completed', list.filter(t => t.status === 'Completed').length], ['Overdue', list.filter(isOverdue).length]];
      const ws2 = X.utils.aoa_to_sheet(sum); ws2['!cols'] = [{ wch: 18 }, { wch: 40 }]; X.utils.book_append_sheet(wb, ws2, 'Summary');
      const M = metrics(list);
      const an = [['Metric', 'Value'], ['Total tasks', M.k.total], ['Completed', M.k.done], ['Completion %', fmtP(M.k.completion)], ['On-time %', fmtP(M.k.ontime)],
        ['Avg days to close', M.k.avgDays === null ? '-' : +M.k.avgDays.toFixed(1)], ['Overdue', M.k.overdue], ['Under review', M.k.review], ['Re-do rate', fmtP(M.k.redoRate)], [],
        ['Member', 'Tasks', 'Done', 'On-time %', 'Overdue', 'Re-do', 'Avg days'],
        ...M.members.map(m => [m.name, m.assigned, m.done, fmtP(m.ontime), m.overdue, m.redo, m.avgDays === null ? '-' : +m.avgDays.toFixed(1)])];
      const ws3 = X.utils.aoa_to_sheet(an); ws3['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 9 }, { wch: 8 }, { wch: 9 }]; X.utils.book_append_sheet(wb, ws3, 'Analysis');
      const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
      await saveBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname + '.xlsx');
    } else {
      const { jsPDF } = window.jspdf, d = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      d.setFontSize(15); d.setTextColor(11, 61, 145); d.text('TaskSetu - Task Report', 14, 14);
      d.setFontSize(9.5); d.setTextColor(80);
      d.text(latin(`${title}  |  Generated by ${S.me.name} on ${fmt(Date.now())}  |  Total ${list.length}, Completed ${list.filter(t => t.status === 'Completed').length}, Overdue ${list.filter(isOverdue).length}`), 14, 20);
      const cols = ['S.No', 'Task ID', 'Title', 'Group', 'Assigned By', 'Assigned To', 'Status', 'Target Date', 'Created On', 'Completed On', 'Last Remark'];
      d.autoTable({
        startY: 24, head: [cols], body: rows.map(r => cols.map(c => latin(String(r[c] ?? '')).slice(0, 160))),
        styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak' }, headStyles: { fillColor: [11, 61, 145] },
        alternateRowStyles: { fillColor: [244, 247, 252] }, columnStyles: { 2: { cellWidth: 45 }, 10: { cellWidth: 55 } },
        didDrawPage: () => { d.setFontSize(8); d.setTextColor(140); d.text('Page ' + d.internal.getNumberOfPages(), d.internal.pageSize.getWidth() - 25, d.internal.pageSize.getHeight() - 6); }
      });
      const M = metrics(list);
      if (M.members.length) {
        d.addPage(); d.setFontSize(13); d.setTextColor(11, 61, 145); d.text('Analysis', 14, 14);
        d.setFontSize(9.5); d.setTextColor(80);
        d.text(`Completion ${fmtP(M.k.completion)}  |  On-time ${fmtP(M.k.ontime)}  |  Avg to close ${fmtDays(M.k.avgDays)}  |  Overdue ${M.k.overdue}  |  Re-do rate ${fmtP(M.k.redoRate)}`, 14, 20);
        d.autoTable({ startY: 24, head: [['Member', 'Tasks', 'Done', 'On-time', 'Overdue', 'Re-do', 'Avg days']],
          body: M.members.map(m => [latin(m.name), m.assigned, m.done, fmtP(m.ontime), m.overdue, m.redo, fmtDays(m.avgDays)]),
          styles: { fontSize: 9 }, headStyles: { fillColor: [11, 61, 145] } });
      }
      await saveBlob(d.output('blob'), fname + '.pdf');
    }
  } catch (e) { err(e); }
}

/* ============ profile ============ */
function profileView(first) {
  const m = S.me || { name: '', phone: '', email: S.user.email || '', photo: '' };
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  return `<div class="card" style="text-align:center"><img id="pprev" class="av big" style="border-color:#e2e7f0" src="${pic(S.tmpPhoto || m.photo)}">
  <label style="text-align:left">Profile picture</label><input type="file" accept="image/*" onchange="App.previewPic(this,'pprev')">
  ${m.shortId ? `<p>Your Unique User ID: <b style="font-size:18px">${m.shortId}</b> <button class="b s sm" onclick="App.copy('${sid(m.shortId)}')">Copy</button></p>` : ''}</div>
  <div class="card"><label>Full name <span class="req">*</span></label><input id="pn" maxlength="60" value="${esc(m.name)}">
  <label>Mobile number <span class="req">*</span></label><input id="ph" type="tel" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" value="${esc(m.phone)}">
  <label>Designation (optional)</label><input id="pd" maxlength="60" value="${esc(m.designation || '')}">
  <label>Email</label><input id="pe" type="email" value="${esc(m.email)}" ${S.user.email ? 'readonly style="background:#f3f5f9"' : ''}>
  <button class="b full" id="psb" onclick="App.saveProfile(${first})">${first ? 'Save & Start' : 'Save Changes'}</button></div>
  ${first ? '' : `<details class="card more settings" ${S.setOpen ? 'open' : ''} ontoggle="App.setOpen(this.open)"><summary>⚙️ Settings</summary>
  <div class="setsec"><b>🔔 Phone notifications</b><div class="row" style="margin-top:6px"><div class="f muted">${perm === 'granted' ? (S.pushOn ? 'On (push) ✅' : 'On (in-app only) ⚠️') : perm === 'denied' ? 'Blocked – enable in phone settings' : 'Off'}</div>
  ${perm !== 'denied' && perm !== 'unsupported' ? `<button class="b sm" onclick="App.enablePush()">${perm === 'granted' ? 'Re-register' : 'Enable'}</button>` : ''}</div>
  ${S.pushErr ? `<div class="muted" style="color:#a11a1a">Reason: ${esc(S.pushErr)}</div>` : ''}</div>
  <div class="setrow"><div class="f"><b>📧 Email notifications</b><div class="muted">New tasks, reminders and announcements to ${esc(S.user.email)}</div></div>
   <label class="switch"><input type="checkbox" ${m.emailNotify !== false ? 'checked' : ''} onchange="App.setEmailPref(this.checked)"><span></span></label></div>
  <div class="setsec"><b>🔑 Change password</b>${pwField('op', 'Current password', 'current-password')}${pwField('np', 'New password (min 8)', 'new-password')}
  <button class="b s sm" style="margin-top:8px" onclick="App.changePw()">Update Password</button></div>
  <div class="setsec"><b>💾 Backup</b><div class="muted">Download a copy of everything you can see in TaskSetu: profile, groups, tasks, announcements and notifications. Keep the file safe – it contains official data.</div>
  <div class="grid2"><button class="b s" onclick="App.backup('json')">⬇ Full backup (JSON)</button><button class="b s" onclick="App.backup('xlsx')">⬇ Tasks (Excel)</button></div></div>
  ${installHint()}
  <div class="setsec"><button class="b no sm" onclick="App.logout()">Logout</button></div>
  <div class="setsec danger-zone"><b>🗑 Delete account</b>
  ${S.delOpen ? `<div class="muted" style="margin:6px 0">This permanently deletes: your profile and photo, your login, groups you <b>own</b> (with their member lists), tasks you created that are not completed, all your self tasks and their attachments, announcements you posted, and notifications sent to or by you. You will be removed from other groups.<br><br>Kept for others: completed tasks you assigned to someone, and tasks others assigned to you (your name shows as "Former member"). Download a backup first.</div>
   <label>Your password</label>${pwField('delpw', 'Password', 'current-password')}
   <label>Type DELETE to confirm</label><input id="delconf" autocomplete="off" placeholder="DELETE">
   <div class="grid2"><button class="b s" onclick="App.delToggle(false)">Cancel</button><button class="b no" id="delbtn" onclick="App.deleteAccount()">Delete forever</button></div>`
  : `<div class="row" style="margin-top:6px"><div class="f muted">Permanently remove your account and data.</div><button class="b s sm" style="color:#9b1c1c" onclick="App.delToggle(true)">Delete…</button></div>`}</div>
  <p class="muted">Login: ${esc(S.user.email)} · Version ${APP_VERSION}</p></details>`}`;
}

/* ============ notifications ============ */
function notes() {
  setTimeout(() => S.notes.filter(n => !n.read).forEach(n => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => { })), 1200);
  return `<div class="row"><h3 class="f">🔔 Notifications</h3>${S.notes.length ? `<button class="b s sm" onclick="App.clearNotes()">Clear all</button>` : ''}</div>
  ${S.notes.map(n => `<div class="card note ${n.read ? '' : 'unread'}" onclick="App.go('${n.taskId ? 'task/' + sid(n.taskId) : n.kind === 'announce' ? 'announcements' : n.groupId ? 'group/' + sid(n.groupId) : 'home'}')">
  ${esc(n.msg)}<div class="muted">${fmt(n.at)}</div></div>`).join('') || '<div class="empty">No notifications</div>'}`;
}
async function notify(to, msg, extra = {}) {
  if (!to || to === me()) return;
  const ref = await addDoc(collection(db, 'notifications'), { to, from: me(), msg: String(msg).slice(0, 400), read: false, at: Date.now(), ...extra });
  sendPush({ noteId: ref.id });
}

/* ============ files ============ */
function compressImage(file, max, q) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height)), w = Math.round(img.width * r), h = Math.round(img.height * r);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => rej(new Error('Cannot read image ' + file.name)); img.src = url;
  });
}
const readData = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
async function fileToData(f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const base = (f.name.replace(/\.[^.]*$/, '') || 'file').replace(/[^\w.\- ]+/g, '_').slice(0, 80);
  if (/^image\//.test(f.type) || /^(heic|heif)$/.test(ext)) {
    let d = await compressImage(f, 1600, 0.72);
    if (d.length > 900000) d = await compressImage(f, 1100, 0.6);
    return { name: base + '.jpg', type: 'image/jpeg', data: d };
  }
  const mime = FILE_TYPES[ext];
  if (!mime) throw new Error(`${f.name}: only PDF, photo, Word and Excel files are allowed`);
  if (f.size > 700 * 1024) throw new Error(`${f.name} is larger than 700 KB`);
  const raw = await readData(f), b64 = String(raw).split(',')[1] || '';
  if (!b64) throw new Error(`${f.name} is empty`);
  return { name: base + '.' + MIME_EXT[mime], type: mime, data: `data:${mime};base64,${b64}` };
}
async function uniqueId(col, prefix, len) {
  for (let i = 0; i < 5; i++) { const id = prefix + rnd(len); if (!(await getDoc(doc(db, col, id))).exists()) return id; }
  throw new Error('Could not generate ID, please retry');
}
async function uniqueShortId() {
  for (let i = 0; i < 5; i++) { const id = 'U' + rnd(7); if ((await getDocs(query(collection(db, 'users'), where('shortId', '==', id), limit(1)))).empty) return id; }
  throw new Error('Could not generate ID, please retry');
}
function busy(id, on) { const b = $('#' + id); if (!b) return; b.disabled = on; if (on) { b.dataset.t = b.textContent; b.textContent = 'Please wait…'; } else if (b.dataset.t) b.textContent = b.dataset.t; }
// v3.4: remove this phone's offline copy of Firestore data (shared-phone safety), then restart the app
async function wipeLocal() {
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (e) { console.warn('cache clear', e); }
  location.replace(location.pathname);
}
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/* ============ actions ============ */
window.App = {
  go,
  async checkVerified() {
    busy('vbtn', true);
    try {
      await S.user.reload(); await S.user.getIdToken(true);
      const u = auth.currentUser || S.user;
      if (u && u.emailVerified) { toast('Email verified ✅'); location.reload(); }
      else { busy('vbtn', false); toast('Not verified yet. Open the link in the email first.'); }
    } catch (e) { busy('vbtn', false); err(e); }
  },
  async resendVerify() {
    busy('vres', true);
    try { await sendEmailVerification(S.user); toast('Verification email sent again'); } catch (e) { err(e); }
    setTimeout(() => busy('vres', false), 30000);
  },
  async transferOwner(gid, id) {
    const g = S.groups.find(x => x.id === gid);
    if (!g || g.admin !== me()) return toast('Only the group owner can do this');
    if (!g.members.includes(id)) return toast('Not a member');
    if (!confirm(`Hand over ownership of "${g.name}" to ${uname(id)}?\nYou will stay in the group as an admin.`)) return;
    try {
      const admins = [...new Set([...(g.admins || []).filter(x => x !== id), me()])];
      await updateDoc(doc(db, 'groups', gid), { admin: id, admins });
      await notify(id, `${S.me.name} made you the owner of "${g.name}"`, { groupId: gid });
      toast('Ownership handed over'); done();
    } catch (e) { err(e); }
  },
  authView(v) { S.authView = v; render(); },
  togglePw(id, b) { const i = $('#' + id); if (!i) return; i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Show' : 'Hide'; },
  setOpen(v) { S.setOpen = v; },
  delToggle(v) { S.delOpen = v; S.setOpen = true; done(); },
  gsort(v) { localStorage.setItem('ts_gsort', v); done(); },
  gfavOnly(v) { S.gfav = v; done(); },
  gmenu(gid) {
    const g = S.groups.find(x => x.id === gid); if (!g) return;
    const isPin = pinned().includes(gid), isFav = favs().includes(gid);
    sheet(g.name, [
      { label: isPin ? '📌 Unpin from top' : '📌 Pin to top', run: () => App.prefToggle('pinnedGroups', gid, !isPin) },
      { label: isFav ? '☆ Remove from favourites' : '★ Add to favourites', run: () => App.prefToggle('favGroups', gid, !isFav) },
      { label: '👥 Open group', run: () => go('group/' + gid) }]);
  },
  async prefToggle(key, gid, on) {
    try { await updateDoc(doc(db, 'users', me()), { [key]: on ? arrayUnion(gid) : arrayRemove(gid) }); toast(key === 'pinnedGroups' ? (on ? 'Pinned' : 'Unpinned') : (on ? 'Added to favourites' : 'Removed from favourites')); }
    catch (e) { err(e); }
  },
  rafilter(k, v) { S.raf[k] = v; done(); },
  async exportAnn() {
    const f = S.raf, fromMs = f.from ? new Date(f.from + 'T00:00:00').getTime() : 0, toMs = f.to ? new Date(f.to + 'T23:59:59').getTime() : Infinity;
    const st = a => a.cancelled ? 'Cancelled' : annActive(a) ? 'Active' : 'Expired';
    const l = S.announcements.filter(a => (!a.cancelled || isAdmin(S.groups.find(g => g.id === a.groupId))) && (!f.scope || a.groupId === f.scope) && (!f.status || st(a).toLowerCase() === f.status) && (a.at || 0) >= fromMs && (a.at || 0) <= toMs);
    if (!l.length) return toast('Nothing to export');
    try {
      toast('Preparing Excel…'); await loadExportLibs();
      const X = window.XLSX, ws = X.utils.json_to_sheet(l.map((a, i) => ({ 'S.No': i + 1, 'Title': a.title, 'Description': a.body, 'Group': a.groupName, 'Posted by': uname(a.by),
        'Published': fmt(a.at), 'Visible till': annExp(a) ? fmtD(annExp(a)) : 'Until cancelled', 'Status': st(a), 'Last edited': a.editedAt ? fmt(a.editedAt) : '-' })));
      ws['!cols'] = [6, 34, 50, 22, 20, 20, 16, 11, 20].map(w => ({ wch: w }));
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Announcements');
      await saveBlob(new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `TaskSetu_Announcements_${todayStr()}.xlsx`);
    } catch (e) { err(e); }
  },
  async backup(type) {
    if (type === 'xlsx') return doExport('xlsx', sortTasks(S.tasks), 'Full backup');
    const strip = t => ({ ...t, history: (t.history || []).map(h => ({ ...h, files: (h.files || []).map(f => ({ name: f.name })) })) });
    const data = {
      app: 'TaskSetu', version: APP_VERSION, exportedAt: new Date().toISOString(), exportedBy: { name: S.me.name, email: S.user.email },
      profile: (({ photo, ...rest }) => rest)(S.me),
      groups: S.groups.map(g => ({ id: g.id, name: g.name, role: g.admin === me() ? 'owner' : isCoAdmin(g, me()) ? 'admin' : 'member', members: g.members.map(m => ({ id: m, name: uname(m) })), createdAt: g.createdAt })),
      tasks: S.tasks.map(t => ({ ...strip(t), assignedByName: uname(t.by), assignedToName: uname(t.to) })),
      announcements: S.announcements, notifications: S.notes,
      note: 'Attachment contents are not included; only file names. Open TaskSetu to download attachments.'
    };
    await saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `TaskSetu_Backup_${todayStr()}.json`);
    toast('Backup downloaded');
  },
  async deleteAccount() {
    const pw = $('#delpw').value, conf = $('#delconf').value.trim();
    if (conf !== 'DELETE') return toast('Type DELETE in capital letters to confirm');
    if (!pw) return toast('Enter your password');
    busy('delbtn', true);
    const uid = me(), step = m => { const b = $('#delbtn'); if (b) b.textContent = m; };
    try {
      step('Checking password…');
      await reauthenticateWithCredential(S.user, EmailAuthProvider.credential(S.user.email, pw));
      const failed = [];
      const safe = async (f, what = 'item') => { try { await f(); } catch (e) { failed.push(what); console.warn('skip', what, e.code || e.message); } };
      // 1. tasks I created that may be deleted (not completed, or self tasks) + their attachments
      step('Removing tasks…');
      const mine = S.tasks.filter(t => t.by === uid && (t.status !== 'Completed' || t.to === uid));
      const ownFiles = await getDocs(query(collection(db, 'files'), where('owner', '==', uid))).catch(() => null);
      const delTaskIds = new Set(mine.map(t => t.id));
      if (ownFiles) for (const f of ownFiles.docs) if (delTaskIds.has(f.data().taskId)) await safe(() => deleteDoc(f.ref), 'attachment');
      for (const t of mine) await safe(() => deleteDoc(doc(db, 'tasks', t.id)), 'task');
      // 2. announcements I posted
      step('Removing announcements…');
      for (const a of S.announcements.filter(a => a.by === uid)) await safe(() => deleteDoc(doc(db, 'announcements', a.id)), 'announcement');
      // 3. groups: delete owned, leave others
      step('Updating groups…');
      for (const g of S.groups) {
        if (g.admin === uid) await safe(() => deleteDoc(doc(db, 'groups', g.id)), 'group');
        else await safe(() => updateDoc(doc(db, 'groups', g.id), { members: arrayRemove(uid), ...(isCoAdmin(g, uid) ? { admins: arrayRemove(uid) } : {}) }), 'group membership');
      }
      // 4. notifications to me and from me
      step('Removing notifications…');
      for (const n of S.notes) await safe(() => deleteDoc(doc(db, 'notifications', n.id)), 'notification');
      const sent = await getDocs(query(collection(db, 'notifications'), where('from', '==', uid))).catch(() => null);
      if (sent) for (const n of sent.docs) await safe(() => deleteDoc(n.ref), 'notification');
      // 5. push tokens, profile
      step('Removing profile…');
      const toks = await getDocs(collection(db, 'users', uid, 'tokens')).catch(() => null);
      if (toks) for (const t of toks.docs) await safe(() => deleteDoc(t.ref), 'device token');
      if (failed.length) {
        busy('delbtn', false); const b = $('#delbtn'); if (b) b.textContent = 'Delete forever';
        return alert(`Account NOT deleted – ${failed.length} item(s) could not be removed (${[...new Set(failed)].join(', ')}).\nCheck your internet and try again. If it repeats, contact the app admin.`);
      }
      S.unsub.forEach(f => f()); S.unsub = [];
      await deleteDoc(doc(db, 'users', uid));
      // 6. login
      step('Removing login…');
      await deleteUser(S.user);
        localStorage.clear(); navigator.clearAppBadge?.().catch(() => { });
        alert('Your TaskSetu account has been deleted.');
        await wipeLocal();
    } catch (e) { busy('delbtn', false); const b = $('#delbtn'); if (b) b.textContent = 'Delete forever'; err(e); }
  },
  photo(type, id) {
    const src = type === 'g' ? gpic(S.groups.find(x => x.id === id)?.photo) : pic(S.users[id]?.photo);
    openPhoto(src);
  },
  async toggleAdmin(gid, id) {
    const g = S.groups.find(x => x.id === gid);
    if (!isAdmin(g)) return toast('Admin only');
    if (id === g.admin) return toast('Group owner cannot be changed');
    const has = isCoAdmin(g, id);
    if (!confirm(has ? `Remove admin rights from ${uname(id)}?` : `Make ${uname(id)} a group admin?`)) return;
    try {
      await updateDoc(doc(db, 'groups', gid), { admins: has ? arrayRemove(id) : arrayUnion(id) });
      if (!has) await notify(id, `${S.me.name} made you an admin of "${g.name}"`, { groupId: gid });
      toast('Admin role updated'); done();
    } catch (e) { err(e); }
  },
  async saveAnn(gid, annId) {
    const sel = $('#an-group'); if (sel) gid = sel.value;
    const g = S.groups.find(x => x.id === gid), title = $('#an-title').value.trim(), body = $('#an-body').value.trim(), expiresOn = $('#an-date').value || '';
    if (!title || !body) return toast('Enter title and description');
    if (!isAdmin(g)) return toast('Only group admins can do this');
    if (expiresOn && expiresOn < todayStr()) return toast('Visible-till date cannot be in the past');
    busy('an-save', true);
    try {
      if (annId) {
        await updateDoc(doc(db, 'announcements', annId), { title, body, expiresOn, editedAt: Date.now(), editedBy: me() });
        if ($('#an-notify')?.checked) await Promise.all(g.members.filter(id => id !== me()).map(id => notify(id, `📢 Updated – ${g.name}: ${title}`, { groupId: gid, annId, kind: 'announce' })));
        toast('Announcement updated');
      } else {
        const ref = await addDoc(collection(db, 'announcements'), { groupId: gid, groupName: g.name, title, body, expiresOn, cancelled: false, by: me(), viewers: g.members, at: Date.now() });
        await Promise.all(g.members.filter(id => id !== me()).map(id => notify(id, `📢 ${g.name}: ${title}`, { groupId: gid, annId: ref.id, kind: 'announce' })));
        toast('Announcement published');
      }
      if (history.length > 1) history.back(); else go('group/' + gid);
    } catch (e) { busy('an-save', false); err(e); }
  },
  async cancelAnn(id) {
    const a = S.announcements.find(x => x.id === id);
    if (!a || !confirm(`Cancel "${a.title}"?\nMembers will no longer see it.`)) return;
    try { await updateDoc(doc(db, 'announcements', id), { cancelled: true, editedAt: Date.now(), editedBy: me() }); toast('Announcement cancelled'); }
    catch (e) { err(e); }
  },
  async remind(id) {
    const t = S.tasks.find(x => x.id === id);
    if (!t || !canRemind(t)) return;
    if (t.remindedAt && Date.now() - t.remindedAt < REMIND_GAP)
      return toast(`Already reminded ${ago(t.remindedAt)}. Next reminder possible after ${new Date(t.remindedAt + REMIND_GAP).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
    try {
      await updateDoc(doc(db, 'tasks', id), { remindedAt: serverTimestamp() });
      await notify(t.to, `⏰ Reminder from ${S.me.name}: "${t.title}"${t.target ? ' – target ' + fmtD(t.target) : ''}${isOverdue(t) ? ' (overdue)' : ''}`, { taskId: id, kind: 'remind' });
      toast('🔔 Reminder sent to ' + uname(t.to));
    } catch (e) { err(e); }
  },
  async setEmailPref(on) {
    try { await updateDoc(doc(db, 'users', me()), { emailNotify: on }); toast(on ? '📧 Email notifications on' : 'Email notifications off'); }
    catch (e) { err(e); }
  },
  suggest(q) {
    clearTimeout(S.sugT); const v = q.trim();
    if (!v) { renderSugg([], '', false); $('#sugg').innerHTML = ''; return; }
    const seq = (S.sugSeq = (S.sugSeq || 0) + 1);
    renderSugg(localMatch(v), v, true);
    S.sugT = setTimeout(async () => {
      try {
        const remote = await findUsers(v);
        if (seq !== S.sugSeq) return;
        remote.forEach(u => S.users[u.id] = u);
        const m = new Map(); [...localMatch(v), ...remote].forEach(u => { if (u.id !== me()) m.set(u.id, u); });
        const d = v.replace(/\D/g, '');
        renderSugg([...m.values()], v, false, !m.size && d.length >= 10 ? d.slice(-10) : '');
      } catch (e) { if (seq === S.sugSeq) renderSugg(localMatch(v), v, false); }
    }, 250);
  },
  async pickContact() {
    try {
      const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (!c) return;
      const tels = [...new Set((c.tel || []).map(x => x.replace(/\D/g, '').slice(-10)).filter(x => x.length === 10))];
      const name = (c.name || [])[0] || '';
      $('#q').value = name || tels[0] || '';
      if (!tels.length) return App.suggest(name);
      renderSugg([], name, true);
      const found = new Map();
      for (const t of tels) (await getDocs(query(collection(db, 'users'), where('phone', '==', t), limit(5)))).docs.forEach(x => { const u = clean('users', x.id, x.data()); if (u) found.set(x.id, u); });
      found.forEach(u => S.users[u.id] = u);
      renderSugg([...found.values()].filter(u => u.id !== me()), '', false, found.size ? '' : tels[0]);
    } catch (e) { if (e.name !== 'AbortError') toast('Could not open contacts'); }
  },
  invite(phone) {
    const link = location.origin + location.pathname;
    window.open(`https://wa.me/91${phone}?text=` + encodeURIComponent(`Please install TaskSetu to receive official tasks:\n${link}\n\nOpen in Safari (iPhone) or Chrome (Android) → Add to Home Screen → Sign up.`), '_blank');
  },
  async login() {
    const e = $('#em').value.trim(), p = $('#pw').value;
    if (!validEmail(e)) return toast('Enter a valid email'); if (!p) return toast('Enter password');
    busy('lbtn', true);
    try { await signInWithEmailAndPassword(auth, e, p); } catch (x) { busy('lbtn', false); err(x); }
  },
  async signup() {
    const e = $('#em').value.trim().toLowerCase(), p = $('#pw').value, p2 = $('#pw2').value;
    if (!validEmail(e)) return toast('Enter a valid email');
    const dom = (appSettings.allowedEmailDomains && appSettings.allowedEmailDomains.length) ? appSettings.allowedEmailDomains : ALLOWED_DOMAINS;
    if (dom.length && !dom.some(d => e.endsWith('@' + d.toLowerCase()))) return toast('Only official emails allowed: ' + dom.join(', '));
    if (p.length < 8) return toast('Password must be at least 8 characters');
    if (p !== p2) return toast('Passwords do not match');
    busy('sbtn', true);
    try { await createUserWithEmailAndPassword(auth, e, p); toast('Account created – check your email to verify'); } catch (x) { busy('sbtn', false); err(x); }
  },
  async reset() {
    const e = $('#em').value.trim(); if (!validEmail(e)) return toast('Enter your registered email');
    try { await sendPasswordResetEmail(auth, e); toast('Reset link sent. Check Inbox / Junk.'); S.authView = 'login'; render(); } catch (x) { err(x); }
  },
  async changePw() {
    const o = $('#op').value, n = $('#np').value; if (n.length < 8) return toast('New password: minimum 8 characters');
    try { await reauthenticateWithCredential(S.user, EmailAuthProvider.credential(S.user.email, o)); await updatePassword(S.user, n); toast('Password updated'); done(); } catch (x) { err(x); }
  },
  async install() { if (!S.deferredPrompt) return; S.deferredPrompt.prompt(); await S.deferredPrompt.userChoice; S.deferredPrompt = null; render(); },
  enablePush() { setupPush(true); },
  async logout(skipAsk) {
    if (!skipAsk && !confirm('Logout from TaskSetu?')) return;
    const t = localStorage.getItem('ts_token');
    if (t) { try { await deleteDoc(doc(db, 'users', me(), 'tokens', t)); } catch (e) { } localStorage.removeItem('ts_token'); }
    S.pushOn = false; S.unsub.forEach(f => f()); S.unsub = [];
      await signOut(auth); navigator.clearAppBadge?.().catch(() => { });
      await wipeLocal();
  },
  copy(t) { navigator.clipboard?.writeText(t).then(() => toast('Copied: ' + t)).catch(() => prompt('Copy this:', t)); },
  async previewPic(inp, imgId) {
    const f = inp.files[0]; if (!f) return;
    try { const d = await compressImage(f, 320, 0.8); $('#' + imgId).src = d; if (imgId === 'pprev') S.tmpPhoto = d; else S.tmpGroupPhoto = d; } catch (e) { err(e); }
  },
  async saveProfile(first) {
    const name = $('#pn').value.trim(), phone = $('#ph').value.replace(/\D/g, ''), email = ($('#pe').value.trim() || S.user.email || '').toLowerCase();
    if (!name) return toast('Enter your name');
    if (!/^[6-9]\d{9}$/.test(phone)) return toast('Enter valid 10-digit mobile number');
    busy('psb', true);
    try {
      const data = { name, nameLower: name.toLowerCase(), phone, email, emailLower: email, designation: $('#pd').value.trim(), photo: S.tmpPhoto || S.me?.photo || '', updatedAt: Date.now() };
      if (first) await setDoc(doc(db, 'users', me()), { ...data, shortId: await uniqueShortId(), createdAt: Date.now() });
      else await updateDoc(doc(db, 'users', me()), data);
      S.tmpPhoto = null; toast(first ? 'Welcome to TaskSetu!' : 'Profile saved'); go('home'); done();
    } catch (e) { busy('psb', false); err(e); }
  },

  /* groups */
  async mkGroup() {
    const name = $('#gn').value.trim(); if (!name) return toast('Enter group name');
    busy('gb', true);
    try {
      const id = await uniqueId('groups', 'G', 6);
      await setDoc(doc(db, 'groups', id), { name, photo: S.tmpGroupPhoto || '', admin: me(), admins: [], members: [me()], createdAt: Date.now() });
      S.tmpGroupPhoto = null; toast('Group created: ' + id); go('group/' + id);
    } catch (e) { busy('gb', false); err(e); }
  },
  async saveGroup(id) {
    const name = $('#gn').value.trim(); if (!name) return toast('Enter group name');
    busy('gb', true);
    try {
      const g = S.groups.find(x => x.id === id);
      await updateDoc(doc(db, 'groups', id), { name, photo: S.tmpGroupPhoto || g.photo || '' });
      S.tmpGroupPhoto = null; toast('Group updated'); go('group/' + id);
    } catch (e) { busy('gb', false); err(e); }
  },
  async delGroup(id) {
    if (!confirm('Delete this group? Existing tasks remain with their members.')) return;
    try { await deleteDoc(doc(db, 'groups', id)); toast('Group deleted'); go('home'); } catch (e) { err(e); }
  },
  async leaveGroup(id) {
    if (!confirm('Leave this group?')) return;
    try { const g = S.groups.find(x => x.id === id); await updateDoc(doc(db, 'groups', id), { members: arrayRemove(me()), ...(isCoAdmin(g, me()) ? { admins: arrayRemove(me()) } : {}) }); toast('You left the group'); go('home'); } catch (e) { err(e); }
  },
  share(id) {
    const g = S.groups.find(x => x.id === id), link = joinLink(id), text = `Join my group "${g.name}" on TaskSetu. Group ID: ${id}`;
    if (navigator.share) navigator.share({ title: 'TaskSetu group', text, url: link }).catch(() => { }); else App.copy(link);
  },
  shareWA(id) {
    const g = S.groups.find(x => x.id === id);
    window.open('https://wa.me/?text=' + encodeURIComponent(`Join my group "${g.name}" on TaskSetu.\nGroup ID: ${id}\nLink: ${joinLink(id)}`), '_blank');
  },
  async addMember(gid) {
    const v = $('#addm').value.trim(); if (!v) return;
    try {
      const r = await findUsers(v); if (!r.length) return toast('User not found. Ask them to install & sign up first.');
      const u = r[0], g = S.groups.find(x => x.id === gid);
      if (g.members.includes(u.id)) return toast('Already a member');
      await updateDoc(doc(db, 'groups', gid), { members: arrayUnion(u.id) });
      S.users[u.id] = u; await notify(u.id, `${S.me.name} added you to group "${g.name}"`, { groupId: gid });
      toast(u.name + ' added'); done();
    } catch (e) { err(e); }
  },
  async removeMember(gid, m) {
    if (!confirm('Remove ' + uname(m) + ' from group?')) return;
    try { const g = S.groups.find(x => x.id === gid); await updateDoc(doc(db, 'groups', gid), { members: arrayRemove(m), ...(isCoAdmin(g, m) ? { admins: arrayRemove(m) } : {}) }); toast(uname(m) + ' removed'); if (route()[0] === 'member') { if (history.length > 1) history.back(); else go('group/' + gid); } } catch (e) { err(e); }
  },
  async join() {
    const id = $('#jg').value.trim().toUpperCase(); if (!/^G[A-Z2-9]{6}$/.test(id)) return toast('Enter a valid Group ID (e.g. G7KM2QP)');
    try {
      const d = await getDoc(doc(db, 'groups', id)); if (!d.exists()) return toast('Invalid Group ID');
      const g = d.data();
      if (!g.members.includes(me())) {
        await updateDoc(doc(db, 'groups', id), { members: arrayUnion(me()) });
        await notify(g.admin, `${S.me.name} joined your group "${g.name}"`, { groupId: id });
        toast('Joined ' + g.name);
      }
      go('group/' + id);
    } catch (e) { err(e); }
  },
  gfilter(id, k, v) { S.gf[id] = { ...(S.gf[id] || {}), [k]: v }; done(); },

  /* tasks */
  async assign(to, gid) {
    const title = $('#tt').value.trim(), details = $('#td').value.trim(), target = $('#tg').value || '';
    if (!title) return toast('Enter task title');
    const g = gid && S.groups.find(x => x.id === gid), self = to === me();
    busy('ab', true);
    try {
      const now = Date.now();
      const ref = await addDoc(collection(db, 'tasks'), {
        title, details, target, by: me(), to, groupId: g ? g.id : '', groupName: g ? g.name : '', status: 'Pending',
        viewers: [...new Set([me(), to, ...(g ? [g.admin, ...(g.admins || [])] : [])])],
        history: [{ by: me(), at: now, msg: (self ? 'Self task created' : 'Task assigned') + (target ? '. Target date: ' + fmtD(target) : ''), files: [] }],
        createdAt: now, updatedAt: now
      });
      if (!self) await notify(to, `New task from ${S.me.name}: "${title}"${target ? ' (Target ' + fmtD(target) + ')' : ''}`, { taskId: ref.id, kind: 'task' });
      toast(self ? 'Self task created' : 'Task assigned & notification sent'); go('task/' + ref.id);
    } catch (e) { busy('ab', false); err(e); }
  },
  async submit(id) {
    const t = S.tasks.find(x => x.id === id), rem = $('#rem').value.trim(), fl = [...$('#fl').files], self = isSelf(t);
    if (!self && !rem && !fl.length) return toast('Add completion details or a file');
    busy('sb', true);
    try {
      if (fl.length > 5) { busy('sb', false); return toast('Maximum 5 files per submission'); }
      const files = [];
      for (const f of fl) {
        const d = await fileToData(f);
        const r = await addDoc(collection(db, 'files'), { ...d, owner: me(), taskId: id, viewers: t.viewers, at: Date.now() });
        files.push({ id: r.id, name: d.name });
      }
      const now = Date.now();
      const upd = self ? { status: 'Completed', completedAt: now } : { status: 'Submitted', submittedAt: now };
      await updateDoc(doc(db, 'tasks', id), { ...upd, updatedAt: now, history: arrayUnion({ by: me(), at: now, msg: ((self ? 'Marked completed. ' : 'Submitted as completed. ') + rem).slice(0, 2000), files }) });
      if (!self) await notify(t.by, `${S.me.name} submitted "${t.title}" for your review`, { taskId: id });
      toast(self ? 'Task completed' : 'Submitted for review'); done();
    } catch (e) { busy('sb', false); err(e); }
  },
  reviewMode(m) { S.reviewMode = m; render(); setTimeout(() => $('#rv')?.focus(), 50); },
  async review(id, ok) {
    const t = S.tasks.find(x => x.id === id), rv = $('#rv').value.trim(), nt = ok ? null : ($('#rtg').value || '');
    if (!ok && !rv) return toast('Please write re-do notes');
    busy('rvb', true);
    try {
      const now = Date.now(), upd = { status: ok ? 'Completed' : 'Redo', updatedAt: now };
      if (ok) upd.completedAt = now;
      if (!ok && nt && nt !== t.target) upd.target = nt;
      const msg = ok ? '✔ Done – accepted. ' + rv : '↺ Sent back for re-do. ' + rv + (upd.target ? `\nNew target date: ${fmtD(upd.target)}` : '');
      await updateDoc(doc(db, 'tasks', id), { ...upd, history: arrayUnion({ by: me(), at: now, msg: msg.slice(0, 2000), files: [] }) });
      await notify(t.to, ok ? `✅ "${t.title}" accepted by ${S.me.name}` : `↺ "${t.title}" sent back for re-do by ${S.me.name}${upd.target ? ' (new target ' + fmtD(upd.target) + ')' : ''}`, { taskId: id });
      S.reviewMode = null; toast(ok ? 'Marked as Done' : 'Sent back for re-do'); done();
    } catch (e) { busy('rvb', false); err(e); }
  },
  async delTask(id) {
    if (!confirm('Delete this task permanently?')) return;
    try { await deleteDoc(doc(db, 'tasks', id)); toast('Task deleted'); go('home'); } catch (e) { err(e); }
  },
  async dl(fid) {
    try {
      toast('Opening file…');
      const d = await getDoc(doc(db, 'files', sid(fid))); if (!d.exists()) return toast('File not found');
      const f = d.data();
      const m = typeof f.data === 'string' && f.data.match(/^data:([A-Za-z0-9.+\/_-]+);base64,/);
      if (!m) return toast('Invalid or unsafe file');
      const mime = MIME_EXT[m[1]] ? m[1] : 'application/octet-stream';
      const ext = MIME_EXT[mime] || 'bin';
      const base = String(f.name || 'attachment').replace(/\.[^.]*$/, '').replace(/[^\w.\- ]+/g, '_').slice(0, 80) || 'attachment';
      const blob = await (await fetch(f.data)).blob();
      await saveBlob(new Blob([blob], { type: mime }), base + '.' + ext);
    } catch (e) { err(e); }
  },
  async clearNotes() {
    if (!confirm('Clear all notifications?')) return;
    await Promise.all(S.notes.map(n => deleteDoc(doc(db, 'notifications', n.id)).catch(() => { })));
  },

  /* reports */
  rfilter(k, v) { S.rf[k] = v; if (k === 'scope') S.rf.member = ''; done(); },
  rreset() { S.rf = { scope: 'all', member: '', status: '', role: '', from: '', to: '' }; done(); },
  exportX(type) {
    const f = S.rf, g = S.groups.find(x => x.id === f.scope);
    const title = [g ? g.name : f.scope === 'personal' ? 'Without group' : 'All tasks', f.member ? uname(f.member) : '', f.status ? (STATUS[f.status] || f.status) : ''].filter(Boolean).join(' - ');
    doExport(type, reportTasks(), title);
  },
  quickExport(k, t) { doExport(t, sortTasks(S.tasks.filter(F[k][0])), F[k][1]); },
  groupExport(id) {
    const gf = S.gf[id] || {};
    S.rf = { scope: id, member: gf.member || '', status: gf.status === 'open' ? '' : (gf.status || ''), role: '', from: '', to: '' };
    go('reports');
  }
};
