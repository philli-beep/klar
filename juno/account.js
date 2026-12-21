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
  window.JUNO_CLOUD = { db, user: { id: async () => (await me)?.id } };
  addEventListener('DOMContentLoaded', async () => {
    const $ = id => document.getElementById(id); let up = false;
    const say = (t, bad) => { $('aMsg').textContent = t; $('aMsg').classList.toggle('bad', !!bad); };
    const mode = v => { up = v; $('aName').hidden = !v; $('segIn').setAttribute('aria-selected', !v); $('segUp').setAttribute('aria-selected', v); $('aGo').textContent = v ? 'Konto anlegen' : 'Anmelden'; $('aPass').autocomplete = v ? 'new-password' : 'current-password';
      say(v ? 'Mindestens 8 Zeichen. Merk dir das Passwort gut, es lässt sich nicht per Mail zurücksetzen.' : ''); };
    $('segIn').onclick = () => mode(false); $('segUp').onclick = () => mode(true);
    const user = await me;
    $('accIn').hidden = !user; $('authForm').hidden = !!user;
    if (user) { const n = user.user_metadata?.name || user.email; $('accAva').textContent = n[0]; $('accName').textContent = n; $('accMail').textContent = user.email; }
    if (!sb) say('Zum Anmelden brauchst du Internet.', true);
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
        location.reload(); // starts again with the account; what was made without one is added to it
      } catch (err) { say(typeof err === 'string' ? err : 'Das hat nicht geklappt. Bist du online?', true); $('aGo').disabled = false; }
    };
    $('logout').onclick = async () => {
      items.filter(i => !i.s).forEach(i => sync(i.id)); await chain;
      if (items.some(i => !i.s)) return toast('Noch nicht alles ist online gespeichert. Geh ins Internet und versuch es nochmal.');
      await sb.auth.signOut({ scope: 'local' }); try { localStorage.removeItem('juno.items'); localStorage.removeItem('juno.auth'); } catch {} location.reload();
    };
  });
})();
