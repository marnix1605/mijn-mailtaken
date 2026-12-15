// Gmail and Outlook/Hotmail: signing in (OAuth 2.0, read-only) and reading the newest mails of the inbox.
// The addresses can be changed through env (test/e2e.cjs points them at a stand-in on this pc).

export const PROVIDERS = {
  gmail: {
    name: "Gmail",
    auth: (env) => env.GOOGLE_AUTH_URL || "https://accounts.google.com/o/oauth2/v2/auth",
    token: (env) => env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token",
    api: (env) => env.GOOGLE_API_URL || "https://gmail.googleapis.com",
    id: (env) => env.GOOGLE_CLIENT_ID,
    secret: (env) => env.GOOGLE_CLIENT_SECRET,
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    extra: { access_type: "offline", prompt: "consent" },
  },
  hotmail: {
    name: "Outlook/Hotmail",
    auth: (env) => env.MS_AUTH_URL || "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize",
    token: (env) => env.MS_TOKEN_URL || "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
    api: (env) => env.MS_API_URL || "https://graph.microsoft.com",
    id: (env) => env.MS_CLIENT_ID,
    secret: (env) => env.MS_CLIENT_SECRET,
    scope: "offline_access Mail.Read",
    extra: { prompt: "select_account" },
  },
};

export class AuthError extends Error {}

export function authUrl(p, env, redirect, state) {
  const P = PROVIDERS[p];
  const q = new URLSearchParams({ client_id: P.id(env), redirect_uri: redirect, response_type: "code", scope: P.scope, state, ...P.extra });
  return P.auth(env) + "?" + q;
}

// code → tokens, or refresh_token → new access token. Throws AuthError when the sign-in is no longer valid.
export async function token(p, env, body) {
  const P = PROVIDERS[p];
  const r = await fetch(P.token(env), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: P.id(env), client_secret: P.secret(env), ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (r.status === 400 || r.status === 401) throw new AuthError(j.error || "invalid_grant");
    throw new Error(`token ${r.status}`);
  }
  return j;
}

async function get(url, accessToken) {
  const r = await fetch(url, { headers: { authorization: "Bearer " + accessToken } });
  if (r.status === 401) throw new AuthError("unauthorized");
  if (!r.ok) throw new Error(`api ${r.status}`);
  return r.json();
}

const GMAIL_QUERY = "in:inbox newer_than:21d -category:promotions -category:social";
const header = (msg, name) => (msg.payload?.headers || []).find((h) => h.name.toLowerCase() === name)?.value || "";
const fromName = (v) => (v.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] || v.replace(/<.*>/, "")).trim();
const unescape = (s) => String(s || "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// The 25 newest mails as { id, subject, from, date, snippet, unread, url }.
export async function readMails(p, env, accessToken) {
  if (p === "gmail") {
    const base = PROVIDERS.gmail.api(env) + "/gmail/v1/users/me/messages";
    const list = await get(base + "?" + new URLSearchParams({ q: GMAIL_QUERY, maxResults: "25" }), accessToken);
    const ids = (list.messages || []).slice(0, 25);
    const fields = "&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date";
    const msgs = await Promise.all(ids.map((m) => get(`${base}/${encodeURIComponent(m.id)}?format=metadata${fields}`, accessToken)));
    return msgs.map((m) => ({
      id: m.id,
      subject: header(m, "subject") || "(geen onderwerp)",
      from: fromName(header(m, "from")),
      date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : header(m, "date"),
      snippet: unescape(m.snippet).slice(0, 260),
      unread: (m.labelIds || []).includes("UNREAD"),
      url: "https://mail.google.com/mail/u/0/#inbox/" + encodeURIComponent(m.threadId || m.id),
    }));
  }
  const q = new URLSearchParams({ $top: "25", $orderby: "receivedDateTime desc", $select: "id,subject,from,receivedDateTime,bodyPreview,isRead,webLink" });
  const j = await get(PROVIDERS.hotmail.api(env) + "/v1.0/me/mailFolders/inbox/messages?" + q, accessToken);
  return (j.value || []).map((m) => ({
    id: m.id,
    subject: m.subject || "(geen onderwerp)",
    from: m.from?.emailAddress?.name || m.from?.emailAddress?.address || "",
    date: m.receivedDateTime || "",
    snippet: String(m.bodyPreview || "").replace(/\s+/g, " ").slice(0, 260),
    unread: m.isRead === false,
    url: /^https:\/\//.test(m.webLink || "") ? m.webLink : "",
  }));
}
