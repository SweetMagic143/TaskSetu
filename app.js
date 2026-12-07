// TaskSetu v3.1 – Official Task Manager (Firebase PWA)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signOut, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, updatePassword, EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc,
  collection, query, where, onSnapshot, getDocs, arrayUnion, arrayRemove, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getMessaging, getToken, isSupported } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";
import { firebaseConfig, appSettings } from "./firebase-config.js";

/* ============ helpers ============ */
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
const pic = p => p || DEFPIC, gpic = p => p || GRPPIC;
const STATUS = { Pending: 'Pending', Submitted: 'Under Review', Completed: 'Completed', Redo: 'Re-do' };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200); };
const AUTH_MSG = {
  'auth/invalid-credential': 'Wrong email or password', 'auth/wrong-password': 'Wrong email or password', 'auth/user-not-found': 'No account with this email. Please sign up.',
  'auth/email-already-in-use': 'This email is already registered. Please login.', 'auth/weak-password': 'Password must be at least 6 characters',
  'auth/invalid-email': 'Invalid email address', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes.',
  'auth/network-request-failed': 'No internet connection', 'permission-denied': 'Not allowed for your role', 'auth/requires-recent-login': 'Please logout and login again, then retry'
};
const err = e => { console.error(e); toast(AUTH_MSG[e?.code] || ('Error: ' + (e?.message || e))); };
const go = p => { location.hash = '#/' + p; };
const route = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const latin = s => (s ?? '').toString().replace(/[–—]/g, '-').replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();

/* ============ state ============ */
const S = {
  user: null, me: null, authReady: false, profileLoaded: false, tasks: [], groups: [], announcements: [], notes: [], users: {}, pending: new Set(),
  unsub: [], firstNotes: true, authView: 'login', deferredPrompt: null, tmpPhoto: null, tmpGroupPhoto: null, results: null,
  pushOn: false, pushSupported: false, reviewMode: null,
  rf: { scope: 'all', member: '', status: '', role: '', from: '', to: '' }, gf: {}
};
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.deferredPrompt = e; refresh(); });

const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PASTE');
let auth, db, msgReady = Promise.resolve(null);
if (!configured) {
  app.innerHTML = `<div class="center"><img src="icons/icon-192.png" width="96"><h2>Setup pending</h2><p>Paste your Firebase config in <b>firebase-config.js</b>.</p></div>`;
} else {
  const fb = initializeApp(firebaseConfig);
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
    Object.assign(S, { user: u, me: null, authReady: true, profileLoaded: false, tasks: [], groups: [], announcements: [], notes: [], firstNotes: true });
    if (!u) return render();
    S.unsub.push(onSnapshot(doc(db, 'users', u.uid), d => {
      const wasNew = !S.me;
      S.me = d.exists() ? { id: d.id, ...d.data() } : null;
      if (S.me) S.users[u.uid] = S.me;
      S.profileLoaded = true;
      if (S.me && wasNew) setupPush(false);
      refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'groups'), where('members', 'array-contains', u.uid)), s => {
      S.groups = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'announcements'), where('viewers', 'array-contains', u.uid)), snap => {
      S.announcements = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'tasks'), where('viewers', 'array-contains', u.uid)), s => {
      S.tasks = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)); refresh();
    }, err));
    S.unsub.push(onSnapshot(query(collection(db, 'notifications'), where('to', '==', u.uid)), s => {
      if (!S.firstNotes) s.docChanges().forEach(c => { if (c.type === 'added' && !c.doc.data().read) inAppAlert(c.doc.data().msg); });
      S.firstNotes = false;
      S.notes = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at).slice(0, 100);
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
    const r = await fetch(appSettings.pushEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(body) });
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
const uname = id => S.users[id]?.name || (S.pending.has(id) ? '…' : 'User');
async function ensureUsers(ids) {
  const miss = [...new Set(ids)].filter(id => id && !S.users[id] && !S.pending.has(id));
  if (!miss.length) return;
  miss.forEach(id => S.pending.add(id));
  await Promise.all(miss.map(async id => { try { const d = await getDoc(doc(db, 'users', id)); if (d.exists()) S.users[id] = { id, ...d.data() }; } catch (e) { } }));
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
  <div class="n"><b>${esc(S.me.name)}</b><small>ID: ${esc(S.me.shortId)}</small></div>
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
    <label>Create password <span class="req">*</span></label>${pwField('pw', 'Minimum 6 characters', 'new-password')}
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
  const od = count('overdue');
  return `${notifBanner}${installHint()}
  <div class="tiles">
    <div class="tile t-pend" onclick="App.go('list/pending')"><div class="ic">⏳</div><div><b>${count('pending')}</b><span>My Pending</span></div></div>
    <div class="tile t-rev" onclick="App.go('list/review')"><div class="ic">🔍</div><div><b>${count('review')}</b><span>To Review</span></div></div>
    <div class="tile t-asg" onclick="App.go('list/assigned')"><div class="ic">📤</div><div><b>${count('assigned')}</b><span>Assigned by Me</span></div></div>
    <div class="tile t-done" onclick="App.go('list/completed')"><div class="ic">✅</div><div><b>${count('completed')}</b><span>Completed</span></div></div></div>
  ${od ? `<div class="banner" style="cursor:pointer;background:#fdf0ef;border-color:#efb1ac;color:#8c1d1d" onclick="App.go('list/overdue')">⚠️ <b>${od}</b> task(s) overdue – tap to view</div>` : ''}
  <div class="quick"><button class="b" onclick="App.go('search')">📝 Assign Task</button><button class="b o" onclick="App.go('assign/${me()}')">🙋 Self Task</button><button class="b o" onclick="App.go('newgroup')">👥 New Group</button></div>
  <div class="tile t-rev" style="margin-top:10px" onclick="App.go('announcements')"><div class="ic">📢</div><div><b>${S.announcements.length}</b><span>Announcements</span></div></div>
  <h3>My Groups (${S.groups.length})</h3>
  <div class="tiles g3">${S.groups.map(g => {
    const open = S.tasks.filter(t => t.groupId === g.id && t.status !== 'Completed').length;
    return `<div class="gt" onclick="App.go('group/${g.id}')"><img src="${gpic(g.photo)}" alt=""><b>${esc(g.name)}</b><small>${g.members.length} members${open ? ' · ' + open + ' open' : ''}</small></div>`;
  }).join('')}<div class="gt add" onclick="App.go('newgroup')">＋<small>New Group</small></div></div>`;
}
function taskCard(t) {
  const self = isSelf(t);
  return `<div class="card tc ${t.status}" onclick="App.go('task/${t.id}')">
  <div class="row"><div class="tt f">${esc(t.title)}</div><span class="badge st-${t.status}">${STATUS[t.status]}</span></div>
  <div class="meta">${self ? '<span class="badge st-Self">Self task</span>' : `👤 ${esc(uname(t.by))} → <b>${esc(uname(t.to))}</b>`}<br>
  🎯 ${t.target ? 'Target: ' + fmtD(t.target) : 'No target date'} ${isOverdue(t) ? '<span class="badge st-Overdue">Overdue</span>' : ''}${t.groupName ? ' · 👥 ' + esc(t.groupName) : ''}</div></div>`;
}
function list(k) {
  const f = F[k] || F.pending, l = sortTasks(S.tasks.filter(f[0]));
  return back() + `<div class="row"><h3 class="f">${f[1]} (${l.length})</h3>${l.length ? `<button class="b s sm" onclick="App.quickExport('${k}','xlsx')">⬇ Excel</button> <button class="b s sm" onclick="App.quickExport('${k}','pdf')">⬇ PDF</button>` : ''}</div>
  ${l.map(taskCard).join('') || '<div class="empty">No tasks here 👍</div>'}`;
}

/* ============ task detail ============ */
function task(id) {
  const t = S.tasks.find(x => x.id === id);
  if (!t) return back() + '<div class="empty">Task not found or you do not have access.</div>';
  const self = isSelf(t);
  let h = back() + `<div class="card"><div class="row"><h2 class="f" style="margin:0">${esc(t.title)}</h2><span class="badge st-${t.status}">${STATUS[t.status]}</span></div>
  <p style="white-space:pre-wrap;margin:10px 0">${esc(t.details) || '<span class="muted">No details</span>'}</p>
  <div class="muted" style="line-height:1.7">Task ID: <b>${t.id.slice(0, 8).toUpperCase()}</b><br>
  ${self ? 'Self task' : `Assigned by: <b>${esc(uname(t.by))}</b><br>Assigned to: <b>${esc(uname(t.to))}</b>`}<br>
  Target date: <b>${t.target ? fmtD(t.target) : 'Not set'}</b> ${isOverdue(t) ? '<span class="badge st-Overdue">Overdue</span>' : ''}
  ${t.groupName ? `<br>Group: ${esc(t.groupName)}` : ''}<br>Created: ${fmt(t.createdAt)}${t.completedAt ? `<br>Completed: ${fmt(t.completedAt)}` : ''}</div></div>`;

  if (t.to === me() && (t.status === 'Pending' || t.status === 'Redo'))
    h += `<div class="card"><h3 style="margin-top:0">${self ? '✅ Mark as Completed' : '✅ Submit as Completed'}</h3>
    ${t.status === 'Redo' ? '<div class="banner" style="background:#fdf0ef;border-color:#efb1ac;color:#8c1d1d">↺ Sent back for re-do. See notes in Activity below.</div>' : ''}
    <label>Completion details</label><textarea id="rem" placeholder="What was done, remarks…"></textarea>
    <label>Attach files (PDF, photo, Word, Excel)</label><input type="file" id="fl" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx">
    <p class="muted">Photos are compressed automatically. Other files up to 700 KB each.</p>
    <button class="b ok full" id="sb" onclick="App.submit('${t.id}')">${self ? 'Mark Completed' : 'Submit for Review'}</button></div>`;

  if (t.by === me() && !self && t.status === 'Submitted') {
    const m = S.reviewMode;
    h += `<div class="card"><h3 style="margin-top:0">🔍 Review Submission</h3><p class="muted">Check the submission in Activity below, then choose:</p>
    <div class="rtiles"><div class="rt done ${m === 'done' ? 'on' : ''}" onclick="App.reviewMode('done')"><span>✔</span>Done</div>
    <div class="rt redo ${m === 'redo' ? 'on' : ''}" onclick="App.reviewMode('redo')"><span>↺</span>Re-Do</div></div>
    ${m === 'done' ? `<label>Remarks (optional)</label><textarea id="rv" placeholder="e.g. Good work"></textarea>
      <button class="b ok full" id="rvb" onclick="App.review('${t.id}',true)">Submit – Mark as Done</button>` : ''}
    ${m === 'redo' ? `<label>Re-do notes <span class="req">*</span></label><textarea id="rv" placeholder="What needs to be corrected"></textarea>
      <label>New target date (optional)</label><input type="date" id="rtg" min="${todayStr()}" value="${t.target && t.target >= todayStr() ? t.target : ''}">
      <button class="b no full" id="rvb" onclick="App.review('${t.id}',false)">Submit – Send for Re-Do</button>` : ''}</div>`;
  }

  h += `<h3>Activity</h3>${(t.history || []).slice().reverse().map(x => `<div class="hist"><b>${esc(uname(x.by))}</b> <span class="muted">· ${fmt(x.at)}</span>
    <div style="white-space:pre-wrap;margin-top:3px">${esc(x.msg)}</div>
    ${(x.files || []).map(f => `<span class="file" onclick="App.dl('${f.id}')">📎 ${esc(f.name)}</span>`).join('')}</div>`).join('')}`;
  if (t.by === me() && t.status !== 'Completed') h += `<button class="link" style="color:#c62828" onclick="App.delTask('${t.id}')">🗑 Delete this task</button>`;
  return h;
}

/* ============ assign ============ */
function assign(to, gid) {
  const g = gid && S.groups.find(x => x.id === gid), self = to === me();
  if (!S.users[to]) ensureUsers([to]);
  return back() + `<div class="card"><h2>${self ? '🙋 New Self Task' : '📝 Assign New Task'}</h2>
  <div class="row" style="margin-top:6px"><img class="av sm" src="${pic(S.users[to]?.photo)}"><div class="f"><b>${self ? 'Myself' : esc(uname(to))}</b><div class="muted">${esc(S.users[to]?.shortId || '')}${g ? ' · Group: ' + esc(g.name) : ''}</div></div></div>
  <label>Task title <span class="req">*</span></label><input id="tt" maxlength="120" placeholder="e.g. Submit hydrant line test report">
  <label>Task details</label><textarea id="td" placeholder="Scope, instructions, references…"></textarea>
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
  <h3>Members – tap Assign to give a task</h3>
  ${g.members.map(m => `<div class="card row" style="padding:10px 12px"><img class="av sm" style="cursor:pointer" src="${pic(S.users[m]?.photo)}" onclick="App.go('member/${m}')"><div class="f" style="cursor:pointer" onclick="App.go('member/${m}')"><b>${m === me() ? 'You' : esc(uname(m))}</b> ${m === g.admin ? '<span class="badge st-Admin">Owner</span>' : isCoAdmin(g, m) ? '<span class="badge st-Admin">Admin</span>' : ''}<div class="muted">${esc(S.users[m]?.shortId || '')}</div></div>
   <button class="b sm" onclick="App.go('assign/${m}/${g.id}')">${m === me() ? 'Self' : 'Assign'}</button>${adm && m !== g.admin ? ` <button class="b s sm" onclick="App.toggleAdmin('${g.id}','${m}')">${isCoAdmin(g, m) ? '−Admin' : '+Admin'}</button>` : ''}${adm && m !== me() && m !== g.admin ? ` <button class="b s sm" title="Remove" onclick="App.removeMember('${g.id}','${m}')">✕</button>` : ''}</div>`).join('')}
  <div class="row"><h3 class="f">📢 Announcements</h3>${adm ? `<button class="b sm" onclick="App.go('announcement/${g.id}')">+ New</button>` : ''}</div>
  ${S.announcements.filter(a => a.groupId === g.id).map(annCard).join('') || '<p class="muted">No announcements</p>'}
  <div class="row"><h3 class="f">Group Tasks (${shown.length})</h3>${shown.length ? `<button class="b s sm" onclick="App.groupExport('${g.id}')">⬇ Export</button>` : ''}</div>
  ${adm ? `<select onchange="App.gfilter('${id}','member',this.value)"><option value="">👥 All members</option>${g.members.map(m => `<option value="${m}" ${gf.member === m ? 'selected' : ''}>${esc(m === me() ? 'You' : uname(m))}</option>`).join('')}</select>` : '<p class="muted">You see tasks you assigned or received. Admin sees all group tasks.</p>'}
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
function member(id) {
  const u = S.users[id];
  if (!u) { ensureUsers([id]); return back() + '<div class="empty">Loading profile…</div>'; }
  return back() + `<div class="card" style="text-align:center"><img class="av big" style="width:120px;height:120px;cursor:pointer;border-color:#e2e7f0" src="${pic(u.photo)}" onclick="App.photo('u','${id}')">
  <h2 style="margin-top:10px">${esc(u.name)}</h2><p class="muted" style="line-height:1.7">${u.designation ? esc(u.designation) + '<br>' : ''}User ID: <b>${esc(u.shortId || '')}</b></p>
  ${id !== me() ? `<button class="b" onclick="App.go('assign/${id}')">📝 Assign Task</button>` : ''}</div>`;
}
const annCard = a => `<div class="card" style="border-left:4px solid #1857c4"><b>${esc(a.title)}</b><div style="white-space:pre-wrap;font-size:14px;margin-top:6px">${esc(a.body)}</div>
  <div class="muted" style="margin-top:6px">${esc(a.groupName || '')} · By ${esc(uname(a.by))}${a.target ? ' · Target: ' + fmtD(a.target) : ''} · ${fmt(a.at)}</div></div>`;
function announcement(id) {
  const g = S.groups.find(x => x.id === id);
  if (!isAdmin(g)) return back() + '<div class="empty">Only group admins can post announcements.</div>';
  return back() + `<div class="card"><h2>📢 New Announcement</h2><div class="muted">Group: ${esc(g.name)}</div>
  <label>Title <span class="req">*</span></label><input id="an-title" maxlength="120">
  <label>Notice <span class="req">*</span></label><textarea id="an-body"></textarea>
  <label>Target date (optional)</label><input id="an-date" type="date" min="${todayStr()}">
  <button class="b full" id="an-save" onclick="App.postAnnouncement('${id}')">Publish to Group</button></div>`;
}
function announcements() {
  return back() + `<h3>📢 Announcements (${S.announcements.length})</h3>${S.announcements.map(annCard).join('') || '<div class="empty">No announcements</div>'}`;
}
/* ============ search / assign anyone ============ */
function search() {
  const r = S.results;
  return `<div class="card"><h2>📝 Assign a Task</h2>
  <div class="row" style="margin-top:6px"><input id="q" class="f" placeholder="Name, mobile, email or User ID" onkeydown="if(event.key==='Enter')App.doSearch()"><button class="b sm" onclick="App.doSearch()">Search</button></div>
  <p class="muted">No group needed – assign directly to any registered user.</p></div>
  <div class="card row" style="padding:10px 12px"><img class="av sm" src="${pic(S.me.photo)}"><div class="f"><b>Myself</b><div class="muted">Create a self task</div></div><button class="b o sm" onclick="App.go('assign/${me()}')">Self task</button></div>
  ${r === null ? '' : r.length ? r.map(u => `<div class="card row" style="padding:10px 12px"><img class="av sm" src="${pic(u.photo)}"><div class="f"><b>${esc(u.name)}</b><div class="muted">${esc(u.shortId)} · ${esc(u.phone || u.email)}</div></div>
  <button class="b sm" onclick="App.go('assign/${u.id}')">Assign</button></div>`).join('') : '<div class="empty">No user found. Ask them to install TaskSetu and sign up.</div>'}`;
}
async function findUsers(q) {
  q = q.trim(); if (!q) return [];
  const c = collection(db, 'users'); let qs;
  if (/^U[A-Z0-9]{7}$/i.test(q)) qs = query(c, where('shortId', '==', q.toUpperCase()));
  else if (/^\+?[\d\s-]{6,}$/.test(q)) qs = query(c, where('phone', '==', q.replace(/\D/g, '').slice(-10)));
  else if (q.includes('@')) qs = query(c, where('emailLower', '==', q.toLowerCase()));
  else { const l = q.toLowerCase(); qs = query(c, where('nameLower', '>=', l), where('nameLower', '<=', l + '\uf8ff'), limit(20)); }
  const s = await getDocs(qs);
  return s.docs.map(d => ({ id: d.id, ...d.data() }));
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
function reports() {
  preloadExport();
  const f = S.rf, l = reportTasks();
  const g = S.groups.find(x => x.id === f.scope);
  const memberIds = g ? (isAdmin(g) ? g.members : [...new Set(S.tasks.filter(t => t.groupId === g.id).flatMap(t => [t.by, t.to]))])
    : [...new Set(S.tasks.flatMap(t => [t.by, t.to]))];
  const opt = (v, l2, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l2)}</option>`;
  const c = st => l.filter(t => t.status === st).length;
  return `<div class="card"><h2>📊 Reports & Export</h2>
  <div class="filters">
   <div><label>Group</label><select onchange="App.rfilter('scope',this.value)">${opt('all', 'All tasks', f.scope)}${opt('personal', 'Without group', f.scope)}${S.groups.map(x => opt(x.id, x.name + (isAdmin(x) ? ' (Admin)' : ''), f.scope)).join('')}</select></div>
   <div><label>Member</label><select onchange="App.rfilter('member',this.value)">${opt('', 'All members', f.member)}${memberIds.map(m => opt(m, m === me() ? 'You' : uname(m), f.member)).join('')}</select></div>
   <div><label>Status</label><select onchange="App.rfilter('status',this.value)">${opt('', 'All', f.status)}${opt('Pending', 'Pending', f.status)}${opt('Submitted', 'Under Review', f.status)}${opt('Redo', 'Re-do', f.status)}${opt('Completed', 'Completed', f.status)}${opt('Overdue', 'Overdue', f.status)}</select></div>
   <div><label>Type</label><select onchange="App.rfilter('role',this.value)">${opt('', 'All', f.role)}${opt('toMe', 'Assigned to me', f.role)}${opt('byMe', 'Assigned by me', f.role)}${opt('self', 'Self tasks', f.role)}</select></div>
   <div><label>Created from</label><input type="date" value="${f.from}" onchange="App.rfilter('from',this.value)"></div>
   <div><label>Created to</label><input type="date" value="${f.to}" onchange="App.rfilter('to',this.value)"></div></div>
  ${g && !isAdmin(g) ? '<p class="muted">Only the group admin sees every member’s tasks.</p>' : ''}
  <div class="sumrow"><span class="badge st-Self">Total ${l.length}</span><span class="badge st-Pending">Pending ${c('Pending') + c('Redo')}</span><span class="badge st-Submitted">Review ${c('Submitted')}</span><span class="badge st-Completed">Done ${c('Completed')}</span><span class="badge st-Overdue">Overdue ${l.filter(isOverdue).length}</span></div>
  <div class="grid2" style="margin-top:6px"><button class="b ok" onclick="App.exportX('xlsx')" ${l.length ? '' : 'disabled'}>⬇ Excel</button><button class="b no" onclick="App.exportX('pdf')" ${l.length ? '' : 'disabled'}>⬇ PDF</button></div>
  <button class="link" onclick="App.rreset()">Clear filters</button></div>
  ${l.slice(0, 50).map(taskCard).join('') || '<div class="empty">No tasks match the filters</div>'}${l.length > 50 ? `<p class="muted" style="text-align:center">Showing 50 of ${l.length}. Export to see all.</p>` : ''}`;
}
const CDN = {
  xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
};
const loadScript = src => new Promise((res, rej) => {
  const ex = document.querySelector(`script[src="${src}"]`);
  if (ex) { ex.dataset.ok ? res() : ex.addEventListener('load', res); return; }
  const s = document.createElement('script'); s.src = src; s.onload = () => { s.dataset.ok = 1; res(); }; s.onerror = () => rej(new Error('Could not load export tool. Check internet.')); document.head.appendChild(s);
});
const loadExportLibs = () => Promise.all([loadScript(CDN.xlsx), loadScript(CDN.jspdf).then(() => loadScript(CDN.autotable))]);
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
  ${m.shortId ? `<p>Your Unique User ID: <b style="font-size:18px">${m.shortId}</b> <button class="b s sm" onclick="App.copy('${m.shortId}')">Copy</button></p>` : ''}</div>
  <div class="card"><label>Full name <span class="req">*</span></label><input id="pn" maxlength="60" value="${esc(m.name)}">
  <label>Mobile number <span class="req">*</span></label><input id="ph" type="tel" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" value="${esc(m.phone)}">
  <label>Designation (optional)</label><input id="pd" maxlength="60" value="${esc(m.designation || '')}">
  <label>Email</label><input id="pe" type="email" value="${esc(m.email)}" ${S.user.email ? 'readonly style="background:#f3f5f9"' : ''}>
  <button class="b full" id="psb" onclick="App.saveProfile(${first})">${first ? 'Save & Start' : 'Save Changes'}</button></div>
  ${first ? '' : `<div class="card"><b>Settings</b>
  <div style="margin-top:8px">🔔 Notifications: <b>${perm === 'granted' ? (S.pushOn ? 'On (push) ✅' : 'On (in-app only) ⚠️') : perm === 'denied' ? 'Blocked – enable in phone settings' : 'Off'}</b>
  ${perm !== 'denied' && perm !== 'unsupported' ? ` <button class="b sm" onclick="App.enablePush()">${perm === 'granted' ? 'Re-register' : 'Enable'}</button>` : ''}</div>
  ${S.pushErr ? `<div class="muted" style="color:#a11a1a">Reason: ${esc(S.pushErr)}</div>` : ''}
  ${S.pushOn ? `<button class="b o sm" style="margin-top:8px" onclick="App.testPush()">🧪 Send test notification (arrives in 10 sec)</button>` : ''}
  <label>Change password</label>${pwField('op', 'Current password', 'current-password')}${pwField('np', 'New password (min 6)', 'new-password')}
  <button class="b s sm" style="margin-top:8px" onclick="App.changePw()">Update Password</button>
  ${installHint()}<div style="margin-top:12px"><button class="b no sm" onclick="App.logout()">Logout</button></div>
  <p class="muted">Login: ${esc(S.user.email)} · Version ${appSettings.appVersion}</p></div>`}`;
}

/* ============ notifications ============ */
function notes() {
  setTimeout(() => S.notes.filter(n => !n.read).forEach(n => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => { })), 1200);
  return `<div class="row"><h3 class="f">🔔 Notifications</h3>${S.notes.length ? `<button class="b s sm" onclick="App.clearNotes()">Clear all</button>` : ''}</div>
  ${S.notes.map(n => `<div class="card note ${n.read ? '' : 'unread'}" onclick="App.go('${n.taskId ? 'task/' + n.taskId : n.groupId ? 'group/' + n.groupId : 'home'}')">
  ${esc(n.msg)}<div class="muted">${fmt(n.at)}</div></div>`).join('') || '<div class="empty">No notifications</div>'}`;
}
async function notify(to, msg, extra = {}) {
  if (!to || to === me()) return;
  const ref = await addDoc(collection(db, 'notifications'), { to, from: me(), msg, read: false, at: Date.now(), ...extra });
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
  if (/^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name)) {
    let d = await compressImage(f, 1600, 0.72);
    if (d.length > 900000) d = await compressImage(f, 1100, 0.6);
    return { name: f.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', data: d };
  }
  if (f.size > 700 * 1024) throw new Error(`${f.name} is larger than 700 KB`);
  return { name: f.name, type: f.type || 'application/octet-stream', data: await readData(f) };
}
async function uniqueId(col, prefix, len) {
  for (let i = 0; i < 5; i++) { const id = prefix + rnd(len); if (!(await getDoc(doc(db, col, id))).exists()) return id; }
  throw new Error('Could not generate ID, please retry');
}
async function uniqueShortId() {
  for (let i = 0; i < 5; i++) { const id = 'U' + rnd(7); if ((await getDocs(query(collection(db, 'users'), where('shortId', '==', id)))).empty) return id; }
  throw new Error('Could not generate ID, please retry');
}
function busy(id, on) { const b = $('#' + id); if (!b) return; b.disabled = on; if (on) { b.dataset.t = b.textContent; b.textContent = 'Please wait…'; } else if (b.dataset.t) b.textContent = b.dataset.t; }
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/* ============ actions ============ */
window.App = {
  go,
  photo(type, id) {
    const src = type === 'g' ? gpic(S.groups.find(x => x.id === id)?.photo) : pic(S.users[id]?.photo);
    openPhoto(src);
  },
  async testPush() {
    if (!pushEndpointOk()) return toast('Admin: pushEndpoint not set in firebase-config.js');
    toast('Sending… lock your phone now');
    const r = await sendPush({ test: true });
    if (!r || r.error) return toast('Test failed: ' + ((r && r.error) || 'no response'));
    toast(r.devices ? `Test will arrive in ~10 sec on ${r.devices} device(s)` : 'No device registered – tap Re-register');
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
  async postAnnouncement(gid) {
    const g = S.groups.find(x => x.id === gid), title = $('#an-title').value.trim(), body = $('#an-body').value.trim(), target = $('#an-date').value || '';
    if (!title || !body) return toast('Enter title and notice');
    if (!isAdmin(g)) return toast('Admin only');
    busy('an-save', true);
    try {
      await addDoc(collection(db, 'announcements'), { groupId: gid, groupName: g.name, title, body, target, by: me(), viewers: g.members, at: Date.now() });
      await Promise.all(g.members.filter(id => id !== me()).map(id => notify(id, `📢 ${g.name}: ${title}`, { groupId: gid })));
      toast('Announcement published'); go('group/' + gid);
    } catch (e) { busy('an-save', false); err(e); }
  },
  authView(v) { S.authView = v; render(); },
  togglePw(id, b) { const i = $('#' + id); i.type = i.type === 'password' ? 'text' : 'password'; b.textContent = i.type === 'password' ? 'Show' : 'Hide'; },
  async login() {
    const e = $('#em').value.trim(), p = $('#pw').value;
    if (!validEmail(e)) return toast('Enter a valid email'); if (!p) return toast('Enter password');
    busy('lbtn', true);
    try { await signInWithEmailAndPassword(auth, e, p); } catch (x) { busy('lbtn', false); err(x); }
  },
  async signup() {
    const e = $('#em').value.trim().toLowerCase(), p = $('#pw').value, p2 = $('#pw2').value;
    if (!validEmail(e)) return toast('Enter a valid email');
    const dom = appSettings.allowedEmailDomains || [];
    if (dom.length && !dom.some(d => e.endsWith('@' + d.toLowerCase()))) return toast('Only official emails allowed: ' + dom.join(', '));
    if (p.length < 6) return toast('Password must be at least 6 characters');
    if (p !== p2) return toast('Passwords do not match');
    busy('sbtn', true);
    try { await createUserWithEmailAndPassword(auth, e, p); toast('Account created'); } catch (x) { busy('sbtn', false); err(x); }
  },
  async reset() {
    const e = $('#em').value.trim(); if (!validEmail(e)) return toast('Enter your registered email');
    try { await sendPasswordResetEmail(auth, e); toast('Reset link sent. Check Inbox / Junk.'); S.authView = 'login'; render(); } catch (x) { err(x); }
  },
  async changePw() {
    const o = $('#op').value, n = $('#np').value; if (n.length < 6) return toast('New password: minimum 6 characters');
    try { await reauthenticateWithCredential(S.user, EmailAuthProvider.credential(S.user.email, o)); await updatePassword(S.user, n); toast('Password updated'); done(); } catch (x) { err(x); }
  },
  async install() { if (!S.deferredPrompt) return; S.deferredPrompt.prompt(); await S.deferredPrompt.userChoice; S.deferredPrompt = null; render(); },
  enablePush() { setupPush(true); },
  async logout() {
    if (!confirm('Logout from TaskSetu?')) return;
    const t = localStorage.getItem('ts_token');
    if (t) { try { await deleteDoc(doc(db, 'users', me(), 'tokens', t)); } catch (e) { } localStorage.removeItem('ts_token'); }
    S.pushOn = false; await signOut(auth); location.hash = '';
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
    try { const g = S.groups.find(x => x.id === gid); await updateDoc(doc(db, 'groups', gid), { members: arrayRemove(m), ...(isCoAdmin(g, m) ? { admins: arrayRemove(m) } : {}) }); toast('Removed'); } catch (e) { err(e); }
  },
  async join() {
    const id = $('#jg').value.trim().toUpperCase(); if (!id) return toast('Enter Group ID');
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
  async doSearch() {
    const q = $('#q').value;
    try { S.results = (await findUsers(q)).filter(u => u.id !== me()); S.results.forEach(u => S.users[u.id] = u); done(); $('#q').value = q; }
    catch (e) { err(e); }
  },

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
      if (!self) await notify(to, `New task from ${S.me.name}: "${title}"${target ? ' (Target ' + fmtD(target) + ')' : ''}`, { taskId: ref.id });
      toast(self ? 'Self task created' : 'Task assigned & notification sent'); go('task/' + ref.id);
    } catch (e) { busy('ab', false); err(e); }
  },
  async submit(id) {
    const t = S.tasks.find(x => x.id === id), rem = $('#rem').value.trim(), fl = [...$('#fl').files], self = isSelf(t);
    if (!self && !rem && !fl.length) return toast('Add completion details or a file');
    busy('sb', true);
    try {
      const files = [];
      for (const f of fl) {
        const d = await fileToData(f);
        const r = await addDoc(collection(db, 'files'), { ...d, owner: me(), taskId: id, viewers: t.viewers, at: Date.now() });
        files.push({ id: r.id, name: d.name });
      }
      const now = Date.now();
      const upd = self ? { status: 'Completed', completedAt: now } : { status: 'Submitted', submittedAt: now };
      await updateDoc(doc(db, 'tasks', id), { ...upd, updatedAt: now, history: [...(t.history || []), { by: me(), at: now, msg: (self ? 'Marked completed. ' : 'Submitted as completed. ') + rem, files }] });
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
      await updateDoc(doc(db, 'tasks', id), { ...upd, history: [...(t.history || []), { by: me(), at: now, msg, files: [] }] });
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
      const d = await getDoc(doc(db, 'files', fid)); if (!d.exists()) return toast('File not found');
      const f = d.data(), blob = await (await fetch(f.data)).blob();
      await saveBlob(new Blob([blob], { type: f.type }), f.name);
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
