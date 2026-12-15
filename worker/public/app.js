// Mijn mailtaken (los op Cloudflare). Dezelfde lijst als de Claude-versie, met de gegevens van /api.
'use strict';
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ACC = { gmail: { n: 'Gmail', c: 'gm' }, hotmail: { n: 'Hotmail', c: 'hm' }, werk: { n: 'Werk', c: 'wk' } };
const NAME = { gmail: 'Gmail', hotmail: 'Outlook/Hotmail' };
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
let TODAY = ymd(new Date());

let st = null;          // /api/state
let mails = [];         // sorted mails from /api/mails
let mailStatus = {};    // per mailbox: {n, at} | {error} | {off}
let loading = true;
let filter = 'alles';
try { filter = localStorage.getItem('mt-filter') || 'alles'; } catch (e) {}

async function api(path, body) {
  const r = await fetch(path, body === undefined ? { credentials: 'same-origin' } : {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-mt': '1' }, body: JSON.stringify(body),
  });
  if (r.status === 401) { showLogin(); throw new Error('login'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'fout'), { status: r.status });
  return j;
}
function status(t, spin) { $('status').innerHTML = t ? (spin ? '<span class="spin"></span>' : '') + esc(t) : ''; }

/* ---------- aanmelden ---------- */
function showLogin(msg) {
  $('appView').hidden = true; $('loginView').hidden = false;
  $('loginErr').textContent = msg || '';
}
async function login(key) {
  const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
  if (r.ok) return true;
  showLogin(r.status === 429 ? 'Te veel pogingen. Probeer het over tien minuten opnieuw.' : 'Deze sleutel klopt niet.');
  return false;
}
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const k = $('loginKey').value.trim();
  if (k && await login(k)) { $('loginKey').value = ''; start(); }
});

/* ---------- lijst ---------- */
const done = () => { const o = {}; for (const d of st?.done || []) o[d.key] = d; return o; };
function items() {
  const out = mails.map((m) => ({ key: m.key, acc: m.acc, bucket: m.bucket, title: m.task, why: m.why, due: m.due, from: m.from, url: m.url }));
  for (const t of st?.tasks || []) out.push({ key: 'own_' + t.id, own: t.id, acc: t.acc, bucket: t.bucket, title: t.title, why: '', due: '', from: '', url: '' });
  return out;
}
const todoLink = (i) => st.todo + '/#nieuw=' + encodeURIComponent(i.title) + (/^\d{4}-\d\d-\d\d$/.test(i.due || '') ? '&tegen=' + i.due : '');
function card(i, D) {
  const isDone = !!D[i.key];
  const url = /^https:\/\//.test(i.url) ? i.url : '';
  const d = i.due ? `<span class="due">tegen ${esc(new Date(i.due + 'T12:00').toLocaleDateString('nl-BE', { weekday: 'short', day: 'numeric', month: 'short' }))}</span>` : '';
  return `<li class="t${i.bucket === 'vandaag' && !isDone ? ' today' : ''}${isDone ? ' done' : ''}" data-k="${esc(i.key)}">
   <button class="chk" data-act="chk" aria-label="${isDone ? 'Niet meer afgevinkt' : 'Afvinken'}: ${esc(i.title)}">${isDone ? '✓' : ''}</button>
   <div class="tt">${esc(i.title)}</div>
   ${i.why ? `<div class="why">${esc(i.why)}</div>` : ''}
   <div class="meta"><span class="tag ${ACC[i.acc].c}">${ACC[i.acc].n}</span>${d}${i.from ? `<span>${esc(i.from)}</span>` : ''}${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">Open mail</a>` : ''}${st.todo && !isDone ? `<a href="${esc(todoLink(i))}" target="_blank" rel="noopener">Naar to-do-app</a>` : ''}${i.own ? '<button class="linkbtn" data-act="del">Verwijderen</button>' : ''}</div>
  </li>`;
}
function accLine(p) {
  const a = st.accounts[p], s = mailStatus[p] || {};
  if (!a.ready) return { text: NAME[p] + ': nog niet ingesteld', cls: 'off' };
  if (!a.on) return { text: NAME[p] + ' koppelen', href: '/auth/' + p + '/start' };
  if (a.broken || s.error === 'opnieuw') return { text: NAME[p] + ': opnieuw aanmelden', href: '/auth/' + p + '/start', err: true };
  if (s.error) return { text: NAME[p] + ': kon niet laden', err: true };
  if (s.n != null) return { text: NAME[p] + ': ' + s.n + ' mails · ' + new Date(s.at).toLocaleTimeString('nl-BE', { hour: '2-digit', minute: '2-digit' }) };
  return { text: NAME[p] + ': laden…' };
}
function render() {
  if (!st) return;
  const D = done(), all = items();
  const vis = all.filter((i) => filter === 'alles' || i.acc === filter);
  const open = vis.filter((i) => !D[i.key]);
  const by = (b) => open.filter((i) => i.bucket === b).sort((x, y) => ((x.due || '9') < (y.due || '9') ? -1 : 1));
  const T = by('vandaag'), W = by('week'), L = by('info');
  const DD = vis.filter((i) => D[i.key]).sort((x, y) => D[y.key].at - D[x.key].at);
  const anyOn = Object.values(st.accounts).some((a) => a.on);
  const empty = (t) => `<li class="empty">${esc(t)}</li>`;
  $('lToday').innerHTML = T.length ? T.map((i) => card(i, D)).join('') : empty(loading && anyOn ? 'Even geduld, je mails worden gelezen…' : anyOn ? 'Niets dat vandaag zeker moet. Mooi zo.' : 'Koppel bovenaan Gmail of Outlook/Hotmail om je mails te zien.');
  $('lWeek').innerHTML = W.length ? W.map((i) => card(i, D)).join('') : empty(loading && anyOn ? '…' : 'Niets meer voor deze week.');
  $('lLater').innerHTML = L.map((i) => card(i, D)).join('');
  $('lDone').innerHTML = DD.slice(0, 40).map((i) => card(i, D)).join('');
  $('cToday').textContent = T.length + ' open'; $('cWeek').textContent = W.length + ' open';
  $('cLater').textContent = L.length; $('cDone').textContent = DD.length;
  const aT = all.filter((i) => !D[i.key]);
  $('nToday').textContent = aT.filter((i) => i.bucket === 'vandaag').length;
  $('nWeek').textContent = aT.filter((i) => i.bucket === 'week').length;
  $('nDone').textContent = (st.done || []).filter((d) => d.day === TODAY).length;
  $('accs').innerHTML = ['hotmail', 'gmail'].map((p) => {
    const l = accLine(p);
    return l.href ? `<a class="acc" href="${l.href}">${esc(l.text)}</a>` : `<span class="acc${l.err ? ' err' : ''}${l.cls ? ' ' + l.cls : ''}">${esc(l.text)}</span>`;
  }).join('') + `<span class="acc">Werk: eigen taken</span>`;
  $('filters').innerHTML = ['alles', 'hotmail', 'gmail', 'werk'].map((f) => {
    const n = all.filter((i) => !D[i.key] && (i.bucket === 'vandaag' || i.bucket === 'week') && (f === 'alles' || i.acc === f)).length;
    return `<button data-f="${f}" aria-pressed="${filter === f}">${f === 'alles' ? 'Alles' : ACC[f].n} · ${n}</button>`;
  }).join('');
  $('accList').innerHTML = ['hotmail', 'gmail'].map((p) => {
    const a = st.accounts[p];
    if (!a.ready) return `<div class="accrow"><b>${NAME[p]}</b><span class="note">Nog niet ingesteld op de server (zie README).</span></div>`;
    if (!a.on) return `<div class="accrow"><b>${NAME[p]}</b><a class="btnlink pri" href="/auth/${p}/start">Koppelen</a></div>`;
    return `<div class="accrow"><b>${NAME[p]}</b><span class="note">${a.broken ? 'Aanmelding verlopen.' : 'Gekoppeld sinds ' + new Date(a.since).toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' }) + '.'}</span><a class="btnlink${a.broken ? ' pri' : ''}" href="/auth/${p}/start">Opnieuw aanmelden</a><button data-off="${p}">Ontkoppelen</button></div>`;
  }).join('');
}

/* ---------- gegevens ---------- */
async function loadState() { st = await api('/api/state'); render(); }
async function loadMails(fresh) {
  if (!Object.values(st.accounts).some((a) => a.on)) { loading = false; render(); return; }
  status(fresh ? 'Mails ophalen…' : '', fresh);
  try {
    const r = await api('/api/mails' + (fresh ? '?vers' : ''));
    mails = r.items; mailStatus = r.status; TODAY = r.today || TODAY;
    st = await api('/api/state');
    const bad = Object.keys(r.status).filter((p) => r.status[p].error);
    status(bad.length ? bad.map((p) => NAME[p] + (r.status[p].error === 'opnieuw' ? ': tik op “opnieuw aanmelden”.' : ': lezen lukte niet, probeer later Vernieuwen.')).join(' ') : '');
  } catch (e) { if (e.message !== 'login') status('Mails ophalen lukte niet. Probeer later Vernieuwen.'); }
  loading = false; render();
}
async function save(path, body, after) {
  try { const r = await api(path, body); if (after) after(r); await loadState(); }
  catch (e) { if (e.message !== 'login') status('Opslaan lukte niet.'); }
}

/* ---------- events ---------- */
document.body.addEventListener('click', (e) => {
  const f = e.target.closest('[data-f]');
  if (f) { filter = f.dataset.f; try { localStorage.setItem('mt-filter', filter); } catch (x) {} render(); return; }
  const off = e.target.closest('[data-off]');
  if (off) { const p = off.dataset.off; if (confirmOff(p)) save('/api/disconnect', { p }, () => { mails = mails.filter((m) => m.acc !== p); delete mailStatus[p]; }); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const k = b.closest('li[data-k]').dataset.k;
  const it = items().find((i) => i.key === k); if (!it) return;
  if (b.dataset.act === 'chk') {
    const on = !done()[k];
    if (on) st.done.push({ key: k, title: it.title, at: Date.now(), day: TODAY }); else st.done = st.done.filter((d) => d.key !== k);
    render();
    save('/api/done', { key: k, title: it.title, on });
  }
  if (b.dataset.act === 'del') save('/api/tasks/delete', { id: it.own });
});
// Ontkoppelen wist de aanmelding op de server; de mails zelf blijven ongemoeid.
function confirmOff(p) { return window.confirm(NAME[p] + ' ontkoppelen? Je kan later opnieuw koppelen.'); }
$('addForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('addText').value.trim(); if (!v) return;
  save('/api/tasks', { title: v, acc: $('addAcc').value, bucket: $('addWhen').value });
  $('addText').value = ''; $('addText').focus();
});
$('todoForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const raw = $('todoUrl').value.trim();
  if (raw && !/^https:\/\//i.test(raw)) { $('todoSt').textContent = 'Dit adres klopt niet. Het begint met https://'; return; }
  save('/api/prefs', { todo: raw }, (r) => { $('todoSt').textContent = r.todo ? 'De knop “Naar to-do-app” staat bij elke open taak.' : 'Koppeling verwijderd.'; });
});
$('refresh').addEventListener('click', () => loadMails(true));
$('install').addEventListener('click', () => window.Installeer && window.Installeer.open());
$('logout').addEventListener('click', async () => { try { await api('/api/logout', {}); } catch (e) {} showLogin('Afgemeld op dit toestel.'); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st && Date.now() - lastLoad > 15 * 60_000) { lastLoad = Date.now(); loadMails(false); }
});
let lastLoad = 0;

/* ---------- ochtendmelding ---------- */
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64 = (s) => { const p = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p + '='.repeat((4 - (p.length % 4)) % 4)), (c) => c.charCodeAt(0)); };
function showPush(msg) {
  const p = st.push || {};
  $('mOn').checked = !!p.on; $('mTime').value = p.time || '07:30'; $('mTest').hidden = !p.devices;
  $('mSt').textContent = msg || (p.on ? (p.devices ? 'Aan, op ' + p.devices + (p.devices === 1 ? ' toestel.' : ' toestellen.') : 'Aan, maar nog op geen enkel toestel: zet het aan op je gsm.') : '');
}
// Dit toestel inschrijven bij de pushdienst van de browser en de inschrijving aan de server geven.
async function subscribeHere() {
  if (!canPush()) throw new Error('Deze browser kan geen meldingen krijgen. Zet de app eerst op je gsm (knop bovenaan) en open ze van daar.');
  const reg = await navigator.serviceWorker.register('/sw.js');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Meldingen staan uit voor deze app. Zet ze aan in de instellingen van je gsm.');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(st.push.key) });
  const j = sub.toJSON();
  const r = await api('/api/push/subscribe', { endpoint: j.endpoint, keys: j.keys });
  if (!r.ok) throw new Error('Dit toestel inschrijven lukte niet.');
}
async function setMorning(body, msg) {
  try { const r = await api('/api/morning', body); st.push = r.push; showPush(msg); }
  catch (e) { if (e.message !== 'login') showPush('Opslaan lukte niet.'); }
}
$('mOn').addEventListener('change', async () => {
  if (!$('mOn').checked) return setMorning({ on: false }, 'Uit.');
  try { await subscribeHere(); } catch (e) { $('mOn').checked = false; if (e.message !== 'login') showPush(e.message); return; }
  setMorning({ on: true, time: $('mTime').value || '07:30' });
});
$('mTime').addEventListener('change', () => setMorning({ time: $('mTime').value || '07:30' }));
$('mTest').addEventListener('click', async () => {
  try { const r = await api('/api/push/test', {}); showPush(r.sent ? 'Testmelding verstuurd naar ' + r.sent + (r.sent === 1 ? ' toestel.' : ' toestellen.') : 'De testmelding raakte niet tot bij je toestel. Zet de melding uit en weer aan.'); }
  catch (e) { if (e.message !== 'login') showPush('Versturen lukte niet.'); }
});

/* ---------- start ---------- */
const NOTE = { gekoppeld: (p) => NAME[p] + ' is gekoppeld.', fout: (p) => p.endsWith('-instellen') ? NAME[p.replace('-instellen', '')] + ' is nog niet ingesteld op de server.' : 'Koppelen met ' + (NAME[p] || 'je mail') + ' lukte niet. Probeer opnieuw.' };
async function start() {
  const q = new URLSearchParams(location.search);
  let note = '';
  for (const k of Object.keys(NOTE)) if (q.get(k)) note = NOTE[k](q.get(k));
  const key = new URLSearchParams(location.hash.slice(1)).get('sleutel');
  if (q.toString() || key) history.replaceState(null, '', '/');
  if (key && !(await login(key))) return;
  try { await loadState(); } catch (e) { if (e.message !== 'login') showLogin('De app kon niet laden. Probeer het straks opnieuw.'); return; }
  $('loginView').hidden = true; $('appView').hidden = false;
  $('today').textContent = new Date().toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' });
  $('todoUrl').value = st.todo;
  if (st.todo) $('todoSt').textContent = 'De knop “Naar to-do-app” staat bij elke open taak.';
  if (!Object.values(st.accounts).some((a) => a.on)) $('accBox').open = true;
  showPush();
  window.Installeer && window.Installeer.eersteKeer && window.Installeer.eersteKeer();
  lastLoad = Date.now();
  await loadMails(false);
  if (note) status(note);
}
window.addEventListener('hashchange', () => { if (/sleutel=/.test(location.hash)) start(); });
start();
}
