// ── NEON BACKEND ──
// Auth:  Neon Auth (managed Better Auth), 6-digit email codes. Codes work inside an
//        installed home-screen app; magic links open Safari instead, which is why the
//        v6 "sign in on live first, then open /preview/" dance existed.
// Data:  Neon Data API (PostgREST-compatible) over HTTPS with the user's JWT. Row-level
//        security in Postgres decides who may read/write (see db/neon-setup.sql).
// A tiny fetch-based client for Neon's managed Better Auth endpoints. The official SDK
// pulls in ~600 KB (zod, a Supabase adapter…) — more than the whole app — so the five
// calls this app needs are made directly.
function createAuth(authUrl) {
  const base = authUrl.replace(/\/$/, '');
  const TOKEN_KEY = 'qat_session_token';
  let jwt = null, jwtExp = 0, inflight = null;
  const decodeExp = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch { return 0; } };
  const keepJwt = res => { const j = res.headers.get('set-auth-jwt'); if (j) { jwt = j; jwtExp = decodeExp(j); } };
  async function call(path, { method = 'GET', body, bearer } = {}) {
    const headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    const st = bearer && localStorage.getItem(TOKEN_KEY);
    if (st) headers.Authorization = 'Bearer ' + st;
    const res = await fetch(base + path, { method, headers, credentials: 'include', body: body ? JSON.stringify(body) : undefined });
    keepJwt(res);
    const text = await res.text(); let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) throw Object.assign(new Error(json?.message || json?.error?.message || res.status + ' ' + res.statusText), { status: res.status });
    return json;
  }
  async function session() {
    // Cookie first; if the browser blocked the cross-site cookie (Safari), retry with the
    // session token we kept from sign-in.
    // Network failures throw (so the app can open offline from its saved copy); only a
    // definite "no session" answer returns null.
    const get = bearer => call('/get-session', { bearer }).catch(e => { if (!e.status) throw e; return null; });
    let s = await get(false);
    if (!s?.session && localStorage.getItem(TOKEN_KEY)) s = await get(true);
    return s?.session ? s : null;
  }
  return {
    async getUser() { const s = await session(); return s?.user ? { id: s.user.id, email: s.user.email, name: s.user.name } : null; },
    async sendCode(email) { await call('/email-otp/send-verification-otp', { method: 'POST', body: { email, type: 'sign-in' } }); },
    async verifyCode(email, otp) {
      const r = await call('/sign-in/email-otp', { method: 'POST', body: { email, otp } });
      if (r?.token) localStorage.setItem(TOKEN_KEY, r.token);
      return r?.user ? { id: r.user.id, email: r.user.email } : null;
    },
    async signOut() { await call('/sign-out', { method: 'POST', body: {} }).catch(() => {}); localStorage.removeItem(TOKEN_KEY); jwt = null; jwtExp = 0; },
    // Short-lived (15 min) JWT for the Data API, refreshed a minute before it expires.
    async token(force) {
      if (!force && jwt && jwtExp - Date.now() > 60000) return jwt;
      if (inflight) return inflight;
      inflight = (async () => {
        try { const r = await call('/token').catch(() => call('/token', { bearer: true })); if (r?.token) { jwt = r.token; jwtExp = decodeExp(r.token); } }
        catch { await session(); }
        return jwt;
      })().finally(() => { inflight = null; });
      return inflight;
    }
  };
}

export function createNeonBackend({ authUrl, dataUrl }) {
  const auth = createAuth(authUrl);
  const base = dataUrl.replace(/\/$/, '');

  async function api(path, { method = 'GET', body, headers = {}, retry = true } = {}) {
    const token = await auth.token(!retry);
    if (!token) throw Object.assign(new Error('Not signed in'), { code: 'auth' });
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (res.status === 401 && retry) return api(path, { method, body, headers, retry: false });
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try { const j = await res.json(); msg = j.message || j.error || msg; } catch {}
      throw Object.assign(new Error(msg), { status: res.status });
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  return {
    kind: 'neon',
    scope: base,

    // ── auth ──
    getUser: () => auth.getUser(),
    sendCode: email => auth.sendCode(email),
    verifyCode: (email, otp) => auth.verifyCode(email, otp),
    signOut: () => auth.signOut(),

    // Who am I to the database? Also proves the Data API + RLS path works end to end.
    async whoami() { return api('/rpc/whoami', { method: 'POST', body: {} }); },

    // ── records ──
    async pull(since) {
      const out = [];
      const page = 1000;
      for (let offset = 0; ; offset += page) {
        const q = `/records?select=kind,id,data,deleted,updated_at,updated_by&order=updated_at.asc,kind.asc,id.asc&limit=${page}&offset=${offset}` +
          (since ? `&updated_at=gte.${encodeURIComponent(since)}` : '');
        const rows = await api(q);
        out.push(...rows);
        if (rows.length < page) break;
      }
      return out;
    },
    async push(recs) {
      await api('/records', { method: 'POST', body: recs.map(r => ({ kind: r.kind, id: r.id, data: r.data, deleted: !!r.deleted })), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      return recs.length;
    },

    // ── photos ── (own table, fetched only when a ticket is opened)
    async putAttachment({ id, deliveryId, type, mime, data }) {
      await api('/attachments', { method: 'POST', body: [{ id, delivery_id: deliveryId, type, mime, data }], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    },
    async getAttachment(id) {
      const rows = await api(`/attachments?id=eq.${encodeURIComponent(id)}&select=data,mime,type`);
      return rows?.[0] || null;
    },

    async editors() { return api('/app_editors?select=email,display_name&order=email'); },

    // ── activity log ── (written by a database trigger on every change)
    async history(limit = 100) {
      return api(`/record_history?select=kind,id,op,changed_at,changed_by,data&order=changed_at.desc&limit=${limit}`);
    }
  };
}
