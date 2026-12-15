// Mijn mailtaken, los op Cloudflare: leest Gmail en Outlook/Hotmail (enkel lezen) en zet de mails om in taken.
// One owner. Everything is kept in one Durable Object (SQLite): the sign-ins to the mailboxes, what is
// ticked off, own tasks and the address of the to-do app. Mails themselves are not stored, only kept
// in memory for a few minutes.
import { DurableObject } from "cloudflare:workers";
import { AuthError, PROVIDERS, authUrl, readMails, token } from "./mail.js";
import { dayOf, sortMail } from "./sort.js";
import { morningMessage, nextMorningAt } from "./morning.js";
import { makeVapid, sendPush } from "./push.js";

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; " +
  "manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function secure(res) {
  const r = new Response(res.body, res);
  r.headers.set("Content-Security-Policy", CSP);
  r.headers.set("Referrer-Policy", "no-referrer");
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return r;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
      return secure(await env.STORE.get(env.STORE.idFromName("main")).fetch(request));
    }
    return secure(await env.ASSETS.fetch(request));
  },
};

const json = (o, status = 200, headers = {}) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const redirect = (to, headers = {}) => new Response(null, { status: 302, headers: { location: to, "cache-control": "no-store", ...headers } });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = (n = 24) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s) => b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const cookie = (req) => (req.headers.get("cookie") || "").match(/(?:^|;\s*)mt=([A-Za-z0-9_-]{20,})/)?.[1] || "";
const str = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const ACCS = ["gmail", "hotmail", "werk"], BUCKETS = ["vandaag", "week"];
const CACHE_MS = 5 * 60_000, DAY = 86_400_000;

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, created INT, seen INT);
      CREATE TABLE IF NOT EXISTS states(state TEXT PRIMARY KEY, p TEXT, created INT);
      CREATE TABLE IF NOT EXISTS accounts(p TEXT PRIMARY KEY, refresh TEXT, access TEXT, expires INT, broken TEXT, connected INT);
      CREATE TABLE IF NOT EXISTS done(key TEXT PRIMARY KEY, title TEXT, at INT, day TEXT);
      CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, title TEXT, acc TEXT, bucket TEXT, created INT);
      CREATE TABLE IF NOT EXISTS prefs(k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS subs(endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, created INT);`);
    this.mails = {}; // p -> { at, items }
    this.fails = [];
  }

  pref(k) { return this.one("SELECT v FROM prefs WHERE k=?", k)?.v ?? null; }
  setPref(k, v) { if (v == null) this.sql.exec("DELETE FROM prefs WHERE k=?", k); else this.sql.exec("INSERT OR REPLACE INTO prefs VALUES(?,?)", k, String(v)); }
  morning() { return { on: this.pref("morning_on") === "1", time: this.pref("morning_time") || "07:30", last: this.pref("morning_last") || "" }; }
  // The app's own VAPID keys for push notifications, made once and kept here (no secrets to set).
  async vapid() {
    let v = this.pref("vapid");
    if (!v) { v = JSON.stringify(await makeVapid()); this.setPref("vapid", v); }
    return JSON.parse(v);
  }
  async plan() {
    const at = nextMorningAt(this.morning(), Date.now());
    if (at == null || !this.one("SELECT 1 AS x FROM subs")) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0]; }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }

  async fetch(req) {
    const url = new URL(req.url), path = url.pathname;
    try {
      if (path === "/api/login" && req.method === "POST") return await this.login(req);
      const signedIn = await this.session(req);
      if (path.startsWith("/auth/")) {
        if (!signedIn) return redirect("/");
        const [, , p, step] = path.split("/");
        if (!PROVIDERS[p]) return redirect("/");
        return step === "callback" ? await this.callback(p, url) : await this.start(p, url);
      }
      if (!signedIn) return json({ error: "login" }, 401);
      if (req.method === "GET" && path === "/api/state") return json({ ...this.state(), push: await this.pushState() });
      if (req.method === "GET" && path === "/api/mails") return json(await this.read(url.searchParams.has("vers")));
      if (req.method !== "POST" || req.headers.get("x-mt") !== "1") return json({ error: "not_found" }, 404);
      const b = await req.json().catch(() => ({}));
      switch (path) {
        case "/api/done": return json(this.setDone(b));
        case "/api/tasks": return json(this.addTask(b));
        case "/api/tasks/delete": this.sql.exec("DELETE FROM tasks WHERE id=?", str(b.id, 40)); this.sql.exec("DELETE FROM done WHERE key=?", "own_" + str(b.id, 40)); return json({ ok: true });
        case "/api/prefs": return json(this.setPrefs(b));
        case "/api/disconnect": if (PROVIDERS[b.p]) { this.sql.exec("DELETE FROM accounts WHERE p=?", b.p); delete this.mails[b.p]; } return json({ ok: true });
        case "/api/push/subscribe": return json(await this.subscribe(b));
        case "/api/push/unsubscribe": this.sql.exec("DELETE FROM subs WHERE endpoint=?", str(b.endpoint, 2000)); await this.plan(); return json({ ok: true });
        case "/api/push/test": return json(await this.pushOut({ title: "Testmelding", body: "Zo ziet de ochtendmelding van Mijn mailtaken eruit.", url: "/", tag: "test" }));
        case "/api/morning": return json(await this.setMorning(b));
        case "/api/logout": this.sql.exec("DELETE FROM sessions WHERE hash=?", await sha(cookie(req))); return json({ ok: true }, 200, { "set-cookie": this.cookieHeader("", 0) });
      }
      return json({ error: "not_found" }, 404);
    } catch (e) {
      console.log("fout", path, e?.message);
      return json({ error: "server" }, 500);
    }
  }

  cookieHeader(value, maxAge) {
    return `mt=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}` + (this.env.ALLOW_HTTP ? "" : "; Secure");
  }

  // The owner signs in once per device with the key (OWNER_KEY), usually through a link …/#sleutel=<key>.
  async login(req) {
    const now = Date.now();
    this.fails = this.fails.filter((t) => t > now - 10 * 60_000);
    if (this.fails.length >= 10) return json({ error: "te_veel" }, 429);
    const { key } = await req.json().catch(() => ({}));
    const want = this.env.OWNER_KEY || "";
    const ok = want.length >= 16 && (await sha(String(key || ""))) === (await sha(want));
    if (!ok) { this.fails.push(now); return json({ error: "sleutel" }, 403); }
    const t = random(32);
    this.sql.exec("INSERT INTO sessions VALUES(?,?,?)", await sha(t), now, now);
    return json({ ok: true }, 200, { "set-cookie": this.cookieHeader(t, 400 * 86400) });
  }
  async session(req) {
    const c = cookie(req);
    if (!c) return false;
    const h = await sha(c), row = this.one("SELECT seen FROM sessions WHERE hash=?", h);
    if (!row) return false;
    if (Date.now() - row.seen > DAY) this.sql.exec("UPDATE sessions SET seen=? WHERE hash=?", Date.now(), h);
    return true;
  }

  // Signing in at Google or Microsoft; they send the owner back to /auth/<p>/callback.
  async start(p, url) {
    const P = PROVIDERS[p];
    if (!P.id(this.env) || !P.secret(this.env)) return redirect("/?fout=" + p + "-instellen");
    const state = random(18);
    this.sql.exec("DELETE FROM states WHERE created<?", Date.now() - 15 * 60_000);
    this.sql.exec("INSERT INTO states VALUES(?,?,?)", state, p, Date.now());
    return redirect(authUrl(p, this.env, url.origin + `/auth/${p}/callback`, state));
  }
  async callback(p, url) {
    const state = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
    const row = this.one("SELECT created FROM states WHERE state=? AND p=?", state, p);
    this.sql.exec("DELETE FROM states WHERE state=?", state);
    if (!row || Date.now() - row.created > 15 * 60_000 || !code) return redirect("/?fout=" + p);
    try {
      const t = await token(p, this.env, { grant_type: "authorization_code", code, redirect_uri: url.origin + `/auth/${p}/callback` });
      if (!t.refresh_token) return redirect("/?fout=" + p);
      this.sql.exec("INSERT OR REPLACE INTO accounts VALUES(?,?,?,?,NULL,?)", p, t.refresh_token, t.access_token, Date.now() + (Number(t.expires_in) || 3000) * 1000 - 60_000, Date.now());
      delete this.mails[p];
      return redirect("/?gekoppeld=" + p);
    } catch (e) {
      console.log("koppelen", p, e?.message);
      return redirect("/?fout=" + p);
    }
  }
  async access(p) {
    const a = this.one("SELECT * FROM accounts WHERE p=?", p);
    if (!a) return null;
    if (a.access && a.expires > Date.now()) return a.access;
    try {
      const t = await token(p, this.env, { grant_type: "refresh_token", refresh_token: a.refresh });
      this.sql.exec("UPDATE accounts SET access=?, expires=?, refresh=?, broken=NULL WHERE p=?", t.access_token,
        Date.now() + (Number(t.expires_in) || 3000) * 1000 - 60_000, t.refresh_token || a.refresh, p);
      return t.access_token;
    } catch (e) {
      if (e instanceof AuthError) this.sql.exec("UPDATE accounts SET broken='opnieuw', access=NULL WHERE p=?", p);
      throw e;
    }
  }

  state() {
    // Ticked-off mails and own tasks older than 60 days are of no use any more.
    this.sql.exec("DELETE FROM done WHERE at<?", Date.now() - 60 * DAY);
    const accounts = {};
    for (const p of Object.keys(PROVIDERS)) {
      const a = this.one("SELECT broken, connected FROM accounts WHERE p=?", p);
      accounts[p] = { ready: !!(PROVIDERS[p].id(this.env) && PROVIDERS[p].secret(this.env)), on: !!a, broken: a?.broken || "", since: a?.connected || 0 };
    }
    return {
      accounts,
      done: this.all("SELECT key, title, at, day FROM done"),
      tasks: this.all("SELECT id, title, acc, bucket, created FROM tasks ORDER BY created"),
      todo: this.one("SELECT v FROM prefs WHERE k='todo'")?.v || "",
    };
  }

  // The newest mails of each linked mailbox, sorted into tasks. Per mailbox at most once per 5 minutes,
  // unless "Vernieuwen" asks for fresh ones (vers).
  async read(fresh) {
    const today = dayOf(Date.now()), items = [], status = {};
    await Promise.all(Object.keys(PROVIDERS).map(async (p) => {
      const c = this.mails[p];
      if (!fresh && c && Date.now() - c.at < CACHE_MS) { items.push(...c.items); status[p] = { n: c.items.length, at: c.at }; return; }
      try {
        const at = await this.access(p);
        if (!at) { status[p] = { off: true }; return; }
        let list;
        try { list = await readMails(p, this.env, at); }
        catch (e) {
          if (!(e instanceof AuthError)) throw e;
          this.sql.exec("UPDATE accounts SET access=NULL, expires=0 WHERE p=?", p);
          list = await readMails(p, this.env, await this.access(p));
        }
        const sorted = list.map((m) => ({ key: p + "_" + fnv(m.id), acc: p, from: m.from, url: m.url, date: m.date, subject: m.subject, unread: m.unread, ...sortMail(m, today) }));
        this.mails[p] = { at: Date.now(), items: sorted };
        items.push(...sorted);
        status[p] = { n: sorted.length, at: Date.now() };
      } catch (e) {
        console.log("lezen", p, e?.message);
        status[p] = { error: e instanceof AuthError ? "opnieuw" : "mislukt" };
        if (c) items.push(...c.items);
      }
    }));
    return { items, status, today };
  }

  async pushState() {
    const m = this.morning();
    return { key: (await this.vapid()).pub, on: m.on, time: m.time, devices: this.one("SELECT COUNT(*) AS n FROM subs").n };
  }
  async subscribe(b) {
    const ep = String(b.endpoint || ""), k = b.keys || {};
    let okUrl = false;
    try { const u = new URL(ep); okUrl = ep.length <= 2000 && (u.protocol === "https:" || (u.protocol === "http:" && this.env.ALLOW_HTTP === "1")); } catch {}
    if (!okUrl || !/^[A-Za-z0-9_-]{80,100}$/.test(k.p256dh || "") || !/^[A-Za-z0-9_-]{16,32}$/.test(k.auth || "")) return { ok: false, error: "toestel" };
    this.sql.exec("INSERT OR REPLACE INTO subs VALUES(?,?,?,?)", ep, k.p256dh, k.auth, Date.now());
    await this.plan();
    return { ok: true };
  }
  async setMorning(b) {
    if (typeof b.on === "boolean") this.setPref("morning_on", b.on ? "1" : "0");
    if (typeof b.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time)) this.setPref("morning_time", b.time);
    await this.plan();
    return { ok: true, push: await this.pushState() };
  }
  // Sends one message to every device; devices the push service no longer knows are removed.
  async pushOut(msg) {
    const vapid = await this.vapid(), subs = this.all("SELECT * FROM subs");
    const res = await Promise.all(subs.map((s) => sendPush(s, msg, vapid, "https://mailtaken.todo-4821.workers.dev")));
    let sent = 0;
    res.forEach((r, i) => { if (r.status >= 200 && r.status < 300) sent++; if (r.gone) this.sql.exec("DELETE FROM subs WHERE endpoint=?", subs[i].endpoint); });
    console.log("push", msg.tag, "naar", subs.length, "toestellen,", sent, "aangenomen");
    return { ok: true, sent, devices: subs.length };
  }
  // The morning notification: what is open for today, read fresh from the mailboxes.
  async alarm() {
    const m = this.morning(), now = Date.now();
    try {
      if (m.on && nextMorningAt(m, now) <= now) {
        this.setPref("morning_last", dayOf(now));
        const { items, status } = await this.read(true);
        const st = this.state(), done = new Set(st.done.map((d) => d.key));
        const open = [...items.filter((i) => i.bucket === "vandaag" && !done.has(i.key)).map((i) => ({ title: i.task })),
          ...st.tasks.filter((t) => t.bucket === "vandaag" && !done.has("own_" + t.id))];
        const reauth = Object.keys(PROVIDERS).filter((p) => status[p]?.error === "opnieuw" || st.accounts[p].broken).map((p) => PROVIDERS[p].name);
        const msg = morningMessage(open, reauth);
        if (msg) await this.pushOut(msg);
      }
    } finally {
      await this.plan();
    }
  }

  setDone(b) {
    const key = str(b.key, 80);
    if (!key) return { ok: false };
    if (b.on) this.sql.exec("INSERT OR REPLACE INTO done VALUES(?,?,?,?)", key, str(b.title, 200), Date.now(), dayOf(Date.now()));
    else this.sql.exec("DELETE FROM done WHERE key=?", key);
    return { ok: true };
  }
  addTask(b) {
    const title = str(b.title, 200);
    if (!title) return { ok: false };
    const id = "t" + Date.now().toString(36) + random(3);
    this.sql.exec("INSERT INTO tasks VALUES(?,?,?,?,?)", id, title, ACCS.includes(b.acc) ? b.acc : "werk", BUCKETS.includes(b.bucket) ? b.bucket : "vandaag", Date.now());
    return { ok: true, id };
  }
  setPrefs(b) {
    let u = "";
    try { const x = new URL(String(b.todo || "").trim()); if (x.protocol === "https:") u = x.origin + x.pathname.replace(/\/+$/, ""); } catch {}
    if (b.todo && !u) return { ok: false, error: "adres" };
    if (u) this.sql.exec("INSERT OR REPLACE INTO prefs VALUES('todo',?)", u); else this.sql.exec("DELETE FROM prefs WHERE k='todo'");
    return { ok: true, todo: u };
  }
}
