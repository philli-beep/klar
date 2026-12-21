// The account: the same one as in Klar. With it, chats, files and customers are also kept online and appear on every device.
(() => {
  const API = 'https://zgddmflbepmcxsqqgubi.supabase.co', PUB = 'sb_publishable_6ljx0ZiwL5-_6ACWf-DPQQ_1V6260x2'; // the publishable key is meant to ship in the app
  const sb = window.supabase?.createClient(API, PUB, { auth: { storageKey: 'juno.auth' } }), T = () => sb.from('juno_items');
  const me = (async () => (await sb?.auth.getSession())?.data.session?.user || null)().catch(() => null);
  const ok = r => { if (r.error) throw r.error; return r.data; };
  let writes = 0;
  const write = async q => { writes++; try { ok(await q); } finally { writes++; } };
  // what the app calls its online store, answered by one table
  const db = { collection: () => ({
    doc: id => ({ set: doc => write(T().upsert({ id, doc, updated_at: new Date().toISOString() })), delete: () => write(T().delete().eq('id', id)) }),
    onSnapshot(cb) {
      const load = async () => {
        if (document.hidden) return;
        for (let n = 0; n < 4; n++) { // a copy read while something was being saved may be old, so it is read again
          const before = writes, rows = [];
          for (let at = 0; ; at += 500) { const part = ok(await T().select('id,doc').order('id').range(at, at + 499)); rows.push(...part); if (part.length < 500) break; }
          if (before === writes && writes % 2 === 0) return cb({ metadata: { fromCache: false }, docs: rows.map(r => ({ id: r.id, data: () => r.doc })) });
          await new Promise(f => setTimeout(f, 400));
        }
      };
      const go = () => load().catch(() => {}); // offline: the copy on this device stays in use
      go(); document.addEventListener('visibilitychange', go); addEventListener('online', go);
    },
  }) };
  // the online brain; the key stays on the server, only signed-in people get an answer
  const ai = async (body, signal) => { const t = (await sb.auth.getSession()).data.session?.access_token; if (!t) throw Error('signed out'); const r = await fetch(API + '/functions/v1/juno-ai', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', apikey: PUB, Authorization: 'Bearer ' + t }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error('http ' + r.status), { status: r.status, wait: Number(j.wait) || 0 }); return j; };
  window.JUNO_AI = ai; window.JUNO_CLOUD = { db, user: { id: async () => (await me)?.id } };
  const root = document.documentElement, ls = { get: k => { try { return localStorage.getItem('juno.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('juno.' + k) : localStorage.setItem('juno.' + k, v); } catch {} } };
  const inside = () => !!ls.get('auth'); // also true offline, when the session cannot be renewed right now
  if (!inside()) root.classList.add('locked');
  const passkeys = window.PublicKeyCredential ? fetch(API + '/auth/v1/settings', { headers: { apikey: PUB } }).then(r => r.json()).then(s => s.passkeys_enabled === true).catch(() => false) : Promise.resolve(false);
  // the library keeps the passkey's own id to itself, the lock on this device needs it
  async function caught(name, run) {
    const C = navigator.credentials, real = C[name]; let id = '';
    Object.defineProperty(C, name, { configurable: true, value: async o => { const c = await real.call(C, o); id = btoa(String.fromCharCode(...new Uint8Array(c.rawId))); return c; } });
    try { const r = await run(); if (r.error) throw r.error; return id; } finally { delete C[name]; }
  }
  async function enter() { const id = await caught('get', () => sb.auth.signInWithPasskey()); ls.set('lock', id); ls.set('pk', '1'); ls.set('seen', String(Date.now())); }
  async function register() {
    let id;
    try { id = await caught('create', () => sb.auth.registerPasskey()); } catch (e) { if (!/InvalidState|already|exists|registered/i.test(`${e?.name} ${e?.code} ${e?.message}`)) throw e; return enter(); } // this phone already has one for the account
    const old = ls.get('lock'); ls.set('lock', id); ls.set('pk', '1');
    if (old && old !== id) PublicKeyCredential.signalUnknownCredential?.({ rpId: location.hostname, credentialId: old.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }).catch(() => {}); // or the phone would offer both
  }
  async function logout() {
    items.filter(i => !i.s).forEach(i => sync(i.id)); await chain;
    if (items.some(i => !i.s)) return toast('Noch nicht alles ist online gespeichert. Geh ins Internet und versuch es nochmal.');
    await sb?.auth.signOut({ scope: 'local' }).catch(() => {}); for (const k of ['items', 'auth', 'lock', 'lockAsk', 'pkAsk']) ls.set(k, null); location.reload();
  }
  window.JUNO_ACC = { inside, passkeys, register, logout };

  addEventListener('DOMContentLoaded', async () => {
    const $ = id => document.getElementById(id); let up = false;
    const say = (t, bad) => { $('aMsg').textContent = t; $('aMsg').classList.toggle('bad', !!bad); };
    const mode = v => { up = v; $('aName').hidden = !v; $('segIn').setAttribute('aria-selected', !v); $('segUp').setAttribute('aria-selected', v); $('aGo').textContent = v ? 'Konto anlegen' : 'Anmelden'; $('aPass').autocomplete = v ? 'new-password' : 'current-password';
      say(v ? 'Mindestens 8 Zeichen. Merk dir das Passwort gut, es lässt sich nicht per Mail zurücksetzen.' : ''); };
    $('logout').onclick = logout; $('sideAcc').onclick = () => go('more');
    if (inside()) {
      const user = await me || JSON.parse(ls.get('auth') || '{}').user, n = user?.user_metadata?.name || user?.email || 'Konto';
      for (const id of ['accAva', 'sideAva']) $(id).textContent = n[0].toUpperCase(); for (const id of ['accName', 'sideName']) $(id).textContent = n; $('accMail').textContent = user?.email || ''; return;
    }
    const g = $('gate'); g.oncancel = e => e.preventDefault(); g.onclose = () => g.showModal(); g.showModal(); $('segIn').onclick = () => mode(false); $('segUp').onclick = () => mode(true);
    if (!sb) say('Zum Anmelden brauchst du Internet.', true);
    const face = async auto => {
      $('pkGo').disabled = true; say('');
      try { await enter(); location.reload(); } catch (e) { if (auto !== true) say(/NotAllowed|cancel|abort/i.test(`${e?.name} ${e?.message}`) ? 'Abgebrochen. Hast du hier noch keinen Passkey, melde dich einmal mit E-Mail an.' : 'Das hat nicht geklappt. Melde dich mit E-Mail und Passwort an.', true); $('pkGo').disabled = false; }
    };
    $('pkGo').onclick = face;
    if (sb && await passkeys) { $('pkGo').hidden = $('pkOr').hidden = false; if (ls.get('pk') === '1') setTimeout(() => face(true), 1900); } // starts by itself where a passkey was used before
    $('authForm').onsubmit = async e => {
      e.preventDefault(); if (!sb) return;
      const name = $('aName').value.trim(), email = $('aMail').value.trim().toLowerCase(), password = $('aPass').value;
      if (up && !name) return say('Schreib deinen Namen dazu.', true);
      if (password.length < 8) return say('Das Passwort braucht mindestens 8 Zeichen.', true);
      $('aGo').disabled = true; say('Einen Moment …');
      try {
        if (up) { // accounts are made by the server's sign-up function, which checks the input again
          const r = await fetch(API + '/functions/v1/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PUB }, body: JSON.stringify({ name, email, password }) });
          if (!r.ok) throw ({ exists: 'Mit dieser E-Mail gibt es schon ein Konto. Tipp oben auf „Anmelden“.', invalid: 'Prüf die E-Mail-Adresse.', weak_password: 'Das Passwort braucht 8 bis 72 Zeichen.', busy: 'Gerade melden sich zu viele an. Versuch es in einer Stunde nochmal.' })[(await r.json().catch(() => ({}))).error] || 'Das hat nicht geklappt. Versuch es nochmal.';
        }
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw /invalid login/i.test(error.message) ? 'Falsches Passwort oder falsche E-Mail.' : 'Anmelden hat nicht geklappt. Bist du online?';
        ls.set('seen', String(Date.now())); location.reload(); // starts again with the account; what was made without one is added to it
      } catch (err) { say(typeof err === 'string' ? err : 'Das hat nicht geklappt. Bist du online?', true); $('aGo').disabled = false; }
    };
  });
})();
