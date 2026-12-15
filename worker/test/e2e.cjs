// In a browser, against `npm run dev` with an EMPTY database and the .dev.vars that test/ci.sh writes.
// Google and Microsoft are played by a stand-in on this pc (port 8799): signing in, tokens, Gmail and
// Outlook mails. Nothing leaves this pc.
// Run: node test/e2e.cjs   (env: BASE, OWNER_KEY, SHOTS=dir for screenshots)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const KEY = process.env.OWNER_KEY || 'local-owner-key-1234567890';
const SHOTS = process.env.SHOTS || '';
const PORT = 8799;
let fails = 0;
const errors = [];
const ok = (c, m) => { if (c) console.log('  ok  ' + m); else { fails++; console.log('  FAIL ' + m); } };

// Dates around today, in Belgium.
const day = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date(Date.now() + n * 86400000));
const dm = (k) => { const [, m, d] = k.split('-').map(Number); return d + '/' + m; };
const NOW = new Date().toISOString();

// ---- the stand-in for Google and Microsoft ----
const fake = { googleExpired: false, tokenCalls: [], apiAuth: [] };
const GMAIL = [
  { id: 'g1', threadId: 't1', subject: 'Factuur december', from: '"Proximus" <factuur@proximus.be>', snippet: 'Vervaldatum ' + dm(day(1)) + '. Bedrag &euro; 45', labelIds: ['INBOX', 'UNREAD'] },
  { id: 'g2', threadId: 't2', subject: 'RE: Formulier opvang invullen', from: 'Kinderopvang <info@opvang.be>', snippet: 'Graag ingevuld terug uiterlijk ' + dm(day(5)), labelIds: ['INBOX'] },
  { id: 'g3', threadId: 't3', subject: 'Onze nieuwsbrief van december', from: 'Winkel <news@winkel.be>', snippet: 'Korting op alles', labelIds: ['INBOX'] },
];
const OUTLOOK = [
  { id: 'o1', subject: 'Herinnering: schoolrekening', from: { emailAddress: { name: 'School', address: 's@school.be' } }, receivedDateTime: NOW, bodyPreview: 'Gelieve te betalen', isRead: false, webLink: 'https://outlook.live.com/owa/?ItemID=o1' },
  { id: 'o2', subject: 'Je pakket is onderweg', from: { emailAddress: { name: 'bpost', address: 'b@bpost.be' } }, receivedDateTime: NOW, bodyPreview: 'Track & trace', isRead: true, webLink: 'https://outlook.live.com/owa/?ItemID=o2' },
];
// A phone for the morning notification: a key pair made here; its pushes arrive at the stand-in.
const b64u = (b) => Buffer.from(b).toString('base64url');
const pushes = [];
const gsm = (() => { const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); const auth = crypto.randomBytes(16);
  return { ecdh, auth, endpoint: 'http://127.0.0.1:' + PORT + '/push/gsm', keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } }; })();
// RFC 8291 / RFC 8188 decryption, the way a phone does it.
function decrypt(dev, body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const shared = dev.ecdh.computeSecret(asPub);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, dev.auth, Buffer.concat([Buffer.from('WebPush: info\0'), dev.ecdh.getPublicKey(), asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = pt.length - 1; while (end >= 0 && pt[end] === 0) end--;
  return JSON.parse(pt.subarray(0, end).toString('utf8'));
}
const send = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = '';
  const raw = [];
  req.on('data', (c) => { body += c; raw.push(c); });
  req.on('end', () => {
    const p = u.pathname;
    if (p.startsWith('/push/')) { pushes.push({ path: p, headers: req.headers, body: Buffer.concat(raw) }); res.writeHead(201); return res.end(); }
    if (p === '/google/auth' || p === '/ms/auth') {
      const to = new URL(u.searchParams.get('redirect_uri'));
      to.searchParams.set('code', p.startsWith('/google') ? 'gcode' : 'mcode');
      to.searchParams.set('state', u.searchParams.get('state'));
      fake.lastAuth = Object.fromEntries(u.searchParams);
      res.writeHead(302, { location: to.toString() }); return res.end();
    }
    if (p === '/google/token' || p === '/ms/token') {
      const f = Object.fromEntries(new URLSearchParams(body)), g = p.startsWith('/google');
      fake.tokenCalls.push({ g, ...f });
      if (f.client_secret !== (g ? 'g-secret' : 'm-secret')) return send(res, 401, { error: 'invalid_client' });
      if (f.grant_type === 'authorization_code') {
        if (f.code !== (g ? 'gcode' : 'mcode')) return send(res, 400, { error: 'invalid_grant' });
        if (g) fake.googleExpired = false;
        return send(res, 200, { access_token: g ? 'ga1' : 'ma1', refresh_token: g ? 'gr1' : 'mr1', expires_in: 3600 });
      }
      if (g && fake.googleExpired) return send(res, 400, { error: 'invalid_grant' });
      return send(res, 200, { access_token: g ? 'ga2' : 'ma2', expires_in: 3600 });
    }
    const auth = req.headers.authorization || '';
    if (p.startsWith('/gmail/')) {
      fake.apiAuth.push(auth);
      if (!/^Bearer ga\d$/.test(auth) || fake.googleExpired) return send(res, 401, { error: 'unauthorized' });
      if (p === '/gmail/gmail/v1/users/me/messages') { fake.gmailQuery = u.searchParams.get('q'); return send(res, 200, { messages: GMAIL.map((m) => ({ id: m.id, threadId: m.threadId })) }); }
      const m = GMAIL.find((x) => p.endsWith('/' + x.id));
      if (!m) return send(res, 404, {});
      return send(res, 200, { id: m.id, threadId: m.threadId, labelIds: m.labelIds, snippet: m.snippet, internalDate: String(Date.now() - 3600000),
        payload: { headers: [{ name: 'Subject', value: m.subject }, { name: 'From', value: m.from }, { name: 'Date', value: new Date().toUTCString() }] } });
    }
    if (p === '/graph/v1.0/me/mailFolders/inbox/messages') {
      if (!/^Bearer ma\d$/.test(auth)) return send(res, 401, {});
      return send(res, 200, { value: OUTLOOK });
    }
    send(res, 404, {});
  });
});

(async () => {
  await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, locale: 'nl-BE', timezoneId: 'Europe/Brussels' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  // 401 before signing in and 403 for the wrong key are expected answers, not errors.
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 40[13]/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); } };
  const text = (sel) => page.textContent(sel);
  const titles = (sel) => page.$$eval(sel + ' li.t .tt', (l) => l.map((x) => x.textContent));

  console.log('1. Signing in');
  const r0 = await fetch(BASE + '/api/state');
  ok(r0.status === 401, 'the API answers nothing without signing in');
  ok((r0.headers.get('content-security-policy') || '').includes("script-src 'self'"), 'strict content policy on the answers');
  const r1 = await fetch(BASE + '/auth/gmail/start', { redirect: 'manual' });
  ok(r1.status === 302 && r1.headers.get('location') === '/', 'signing in at Google is not possible without the key');
  await page.goto(BASE + '/');
  await page.waitForSelector('#loginView:not([hidden])');
  await page.fill('#loginKey', 'fout-fout-fout-fout');
  await page.click('#loginForm button');
  await page.waitForFunction(() => /klopt niet/.test(document.querySelector('#loginErr').textContent));
  ok(true, 'a wrong key is refused');
  await page.goto(BASE + '/#sleutel=' + KEY);
  await page.waitForSelector('#appView:not([hidden])');
  ok(await page.evaluate(() => location.hash === ''), 'the key link signs in and the key is gone from the address');
  const chips = await text('#accs');
  ok(/Outlook\/Hotmail koppelen/.test(chips) && /Gmail koppelen/.test(chips), 'nothing linked yet: ' + chips);
  ok(/Koppel bovenaan/.test(await text('#lToday')), 'the list says what to do first');
  await shot('01-leeg');

  console.log('2. Linking Gmail (read only)');
  await page.click('#accs a:has-text("Gmail koppelen")');
  await page.waitForFunction(() => /Gmail is gekoppeld/.test(document.querySelector('#status').textContent));
  ok(fake.lastAuth.scope === 'https://www.googleapis.com/auth/gmail.readonly' && fake.lastAuth.access_type === 'offline' && fake.lastAuth.client_id === 'g-id', 'Google is asked for read-only access, with a refresh token');
  ok(fake.lastAuth.redirect_uri === BASE + '/auth/gmail/callback', 'the way back is /auth/gmail/callback');
  const tc = fake.tokenCalls.find((t) => t.g && t.grant_type === 'authorization_code');
  ok(tc && tc.redirect_uri === BASE + '/auth/gmail/callback' && tc.client_id === 'g-id', 'the code is exchanged with the same way back');
  ok(fake.gmailQuery === 'in:inbox newer_than:21d -category:promotions -category:social', 'only the inbox of the last 3 weeks, without ads');
  ok(JSON.stringify(await titles('#lToday')) === JSON.stringify(['Factuur december']), 'Vandaag: the invoice due tomorrow');
  ok(JSON.stringify(await titles('#lWeek')) === JSON.stringify(['Formulier opvang invullen']), 'Deze week: the form, without "RE:"');
  ok(JSON.stringify(await titles('#lLater')) === JSON.stringify(['Onze nieuwsbrief van december']), 'Ter info: the newsletter');
  ok(/tegen /.test(await text('#lToday li.t .meta')) && /Proximus/.test(await text('#lToday li.t .meta')), 'deadline and sender on the card');
  ok((await page.getAttribute('#lToday a:has-text("Open mail")', 'href')) === 'https://mail.google.com/mail/u/0/#inbox/t1', '"Open mail" opens it in Gmail');
  ok(/Gmail: 3 mails/.test(await text('#accs')), 'the chip counts the mails');

  console.log('3. Linking Outlook/Hotmail');
  await page.click('#accs a:has-text("Outlook/Hotmail koppelen")');
  await page.waitForFunction(() => /Outlook\/Hotmail is gekoppeld/.test(document.querySelector('#status').textContent));
  ok(fake.lastAuth.scope === 'offline_access Mail.Read' && fake.lastAuth.client_id === 'm-id', 'Microsoft is asked for Mail.Read only');
  ok(JSON.stringify((await titles('#lToday')).sort()) === JSON.stringify(['Factuur december', 'Herinnering: schoolrekening']), 'Vandaag now has the school reminder from Hotmail too');
  ok(/Hotmail/.test(await text('#lLater')) || (await titles('#lLater')).includes('Je pakket is onderweg'), 'the parcel is info');
  await shot('02-gekoppeld');

  console.log('4. Ticking off, own tasks, the to-do app');
  await page.click('#lToday li:has-text("Factuur december") .chk');
  await page.waitForFunction(() => document.querySelector('#nDone').textContent === '1');
  await page.reload(); await page.waitForSelector('#appView:not([hidden])');
  await page.waitForFunction(() => !/laden/.test(document.querySelector('#accs').textContent));
  ok(!(await titles('#lToday')).includes('Factuur december') && (await titles('#lDone')).includes('Factuur december'), 'ticked off, also after opening the app again');
  await page.fill('#addText', 'Medbook validaties nakijken');
  await page.click('#addForm button');
  await page.waitForFunction(() => document.querySelector('#lToday').textContent.includes('Medbook'));
  ok(true, 'own task added to Vandaag');
  await page.click('#lToday li:has-text("Medbook") [data-act=del]');
  await page.waitForFunction(() => !document.querySelector('#lToday').textContent.includes('Medbook'));
  ok(true, 'own task removed');
  await page.click('#todoBox summary');
  await page.fill('#todoUrl', 'http://niet-veilig.example');
  await page.click('#todoForm button');
  ok(/klopt niet/.test(await text('#todoSt')), 'only an https address for the to-do app');
  await page.fill('#todoUrl', 'https://vandaag.example/');
  await page.click('#todoForm button');
  await page.waitForSelector('#lWeek a:has-text("Naar to-do-app")');
  const link = await page.getAttribute('#lWeek a:has-text("Naar to-do-app")', 'href');
  ok(link === 'https://vandaag.example/#nieuw=' + encodeURIComponent('Formulier opvang invullen') + '&tegen=' + day(5), '"Naar to-do-app" with the task and its deadline: ' + link);

  console.log('5. Gmail after a week: signing in again');
  fake.googleExpired = true;
  await page.click('#refresh');
  await page.waitForFunction(() => /opnieuw aanmelden/.test(document.querySelector('#accs').textContent));
  ok(/Gmail: tik op “opnieuw aanmelden”/.test(await text('#status')), 'the app says to sign in again at Google: ' + (await text('#status')));
  ok((await titles('#lWeek')).includes('Formulier opvang invullen'), 'meanwhile the last Gmail tasks stay in the list');
  await shot('03-gmail-opnieuw');
  await page.click('#accs a:has-text("Gmail: opnieuw aanmelden")');
  await page.waitForFunction(() => /Gmail is gekoppeld/.test(document.querySelector('#status').textContent));
  await page.waitForFunction(() => /Gmail: 3 mails/.test(document.querySelector('#accs').textContent));
  ok(true, 'one tap and Gmail works again');

  console.log('6. Protection');
  const cookies = await ctx.cookies();
  const mt = cookies.find((c) => c.name === 'mt');
  ok(mt && mt.httpOnly && mt.sameSite === 'Lax', 'the sign-in cookie is HttpOnly and SameSite=Lax');
  const hdr = { cookie: 'mt=' + mt.value, 'content-type': 'application/json' };
  ok((await fetch(BASE + '/api/tasks', { method: 'POST', headers: hdr, body: '{"title":"x"}' })).status === 404, 'a POST without the app header (from another site) is refused');
  const bad = await fetch(BASE + '/auth/gmail/callback?code=gcode&state=verzonnen', { headers: hdr, redirect: 'manual' });
  ok(bad.status === 302 && bad.headers.get('location') === '/?fout=gmail', 'a sign-in with a made-up state is refused');
  const st = await (await fetch(BASE + '/api/state', { headers: hdr })).json();
  ok(!JSON.stringify(st).includes('gr1') && !JSON.stringify(st).includes('ga'), 'the tokens never go to the browser');

  console.log('7. The morning notification');
  const post = async (pth, b) => (await fetch(BASE + pth, { method: 'POST', headers: { ...hdr, 'x-mt': '1' }, body: JSON.stringify(b) })).json();
  ok(!(await post('/api/push/subscribe', { endpoint: 'https://x.example/p', keys: { p256dh: 'kort', auth: 'x' } })).ok, 'a device with bad keys is refused');
  ok((await post('/api/push/subscribe', { endpoint: gsm.endpoint, keys: gsm.keys })).ok, 'the phone subscribes');
  const tst = await post('/api/push/test', {});
  ok(tst.sent === 1 && pushes.length === 1 && decrypt(gsm, pushes[0].body).title === 'Testmelding', 'the test message arrives and the phone can read it');
  pushes.length = 0;
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(Date.now() + 61000);
  const mo = await post('/api/morning', { on: true, time: hm });
  ok(mo.ok && mo.push.on && mo.push.time === hm && mo.push.devices === 1, 'morning notification on, at ' + hm);
  await page.reload(); await page.waitForSelector('#appView:not([hidden])');
  await page.click('#pushBox summary');
  ok((await page.isChecked('#mOn')) && (await page.inputValue('#mTime')) === hm && /op 1 toestel/.test(await text('#mSt')), 'Instellingen shows it: ' + (await text('#mSt')));
  const t0 = Date.now();
  while (!pushes.length && Date.now() - t0 < 130000) await new Promise((r) => setTimeout(r, 500));
  const mm = pushes.length ? decrypt(gsm, pushes[0].body) : {};
  ok(mm.title === 'Mijn mailtaken' && mm.body === '1 taak vandaag: Herinnering: schoolrekening.', 'at that time the phone gets what is open today (the invoice was ticked off): ' + JSON.stringify(mm));
  await new Promise((r) => setTimeout(r, 1500));
  ok(pushes.length === 1, 'once a day');
  await shot('05-ochtendmelding');

  console.log('8. Unlinking and signing out');
  await page.click('#accBox summary');
  await page.click('[data-off=hotmail]');
  await page.waitForFunction(() => /Outlook\/Hotmail koppelen/.test(document.querySelector('#accs').textContent));
  ok(!(await titles('#lToday')).includes('Herinnering: schoolrekening'), 'Hotmail unlinked: its tasks are gone');
  await page.click('#logout');
  await page.waitForSelector('#loginView:not([hidden])');
  await page.reload();
  await page.waitForSelector('#loginView:not([hidden])');
  ok(true, 'signed out on this device');

  console.log('9. On an Android phone: the steps to put the app on the home screen');
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', locale: 'nl-BE' });
  const pp = await phone.newPage();
  pp.on('pageerror', (e) => errors.push(e.message));
  await pp.goto(BASE + '/#sleutel=' + KEY);
  await pp.waitForSelector('#appView:not([hidden])');
  await pp.waitForSelector('dialog.ig[open]', { timeout: 5000 }).catch(() => {});
  ok(await pp.locator('dialog.ig[open]').count() === 1, 'the steps open by themselves the first time');
  if (SHOTS) await pp.screenshot({ path: path.join(SHOTS, '04-gsm.png') });
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= 390), 'no sideways scrolling on a phone');

  ok(!errors.length, 'no errors in the console' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  srv.close();
  console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
