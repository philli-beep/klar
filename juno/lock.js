// Face ID in front of the app: a passkey that never leaves the device, asked for after five minutes away. It starts by itself; if the phone refuses that, a tap anywhere does it.
// shortcut: this keeps other people out of the app, it does not encrypt what is stored; encrypt with the passkey's PRF output if that is ever needed
(() => {
  const KEY = 'juno.lock', root = document.documentElement, ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const on = () => !!ls.get(KEY), able = window.PublicKeyCredential ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false) : Promise.resolve(false);
  async function create() {
    if (await window.JUNO_ACC?.passkeys) { await JUNO_ACC.register(); return seen(); } // one passkey for signing in and for the lock
    const c = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'Juno', id: location.hostname }, user: { id: rnd(16), name: 'Juno', displayName: 'Juno' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 6e4 } });
    ls.set(KEY, b64(c.rawId)); seen(); if (!on()) throw Error('not stored');
  }
  async function check() { // true only when the device really looked at the face, finger or code
    const challenge = rnd(32), id = ls.get(KEY);
    const c = await navigator.credentials.get({ publicKey: { challenge, rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: raw(id), transports: ['internal'] }], userVerification: 'required', timeout: 6e4 } });
    const said = JSON.parse(new TextDecoder().decode(c.response.clientDataJSON)).challenge.replace(/-/g, '+').replace(/_/g, '/');
    return b64(c.rawId) === id && said === b64(challenge).replace(/=+$/, '') && (new Uint8Array(c.response.authenticatorData)[32] & 4) > 0;
  }
  const d = document.createElement('dialog'); d.className = 'full'; d.id = 'lock'; d.setAttribute('aria-labelledby', 'lockT');
  d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V6.500A2.500 2.500 0 0 1 6.500 4H8M16 4h1.500A2.500 2.500 0 0 1 20 6.500V8M20 16v1.500a2.500 2.500 0 0 1-2.500 2.500H16M8 20H6.500A2.500 2.500 0 0 1 4 17.500V16M9 9.500v1M15 9.500v1M12 9.500v3.500h-1M9.500 15.500c1.500 1.200 3.500 1.200 5 0"/></svg><h2 id="lockT"></h2><p id="lockP" role="status"></p><button type="button" class="pill primary" id="lockGo"></button><button type="button" class="lnk" id="lockNo"></button>';
  document.body.append(d);
  const $ = id => document.getElementById(id); let open = true, busy = false, sure = false; const AWAY = 3e5, seen = () => ls.set('juno.seen', String(Date.now()));
  const close = () => { open = true; seen(); root.classList.remove('locked'); d.close(); };
  d.oncancel = e => e.preventDefault(); d.onclose = () => { if (!open) d.showModal(); }; // a second Escape closes any dialog, so it comes straight back
  const wait = ms => new Promise(f => setTimeout(f, ms));
  async function ask(auto) {
    if (busy) return; busy = true; $('lockP').textContent = '';
    try {
      if (auto === true) { // the phone turns the request down while the app is still opening
        if (document.readyState !== 'complete') await new Promise(f => addEventListener('load', f, { once: true }));
        for (let n = 0; n < 20 && (document.hidden || !document.hasFocus()); n++) await wait(100);
        await wait(150);
      }
      for (let n = 0; ; n++) {
        const t = Date.now();
        try { if (await check()) return close(); throw 0; } catch (e) { if (auto !== true || n || Date.now() - t > 900) throw e; await wait(700); } // refused at once: nobody has looked yet, so try again
      }
    } catch { if (!sure) $('lockP').textContent = 'Tipp irgendwo hin, um es nochmal zu versuchen.'; } finally { busy = false; }
  }
  function lock() {
    if (d.open && !open) return; open = false; sure = false; root.classList.add('locked');
    $('lockT').textContent = 'Juno ist gesperrt'; $('lockP').textContent = ''; $('lockGo').textContent = 'Mit Face ID öffnen'; $('lockNo').textContent = 'Mit Passwort anmelden'; $('lockGo').onclick = null; d.onclick = e => { if (e.target.id !== 'lockNo' && !sure) ask(); };
    $('lockNo').onclick = () => { sure = true; $('lockP').textContent = 'Einen Moment …'; JUNO_ACC.logout().finally(() => { sure = false; $('lockP').textContent = ''; }); }; // everything is kept online, so signing in again brings it back
    if (!d.open) d.showModal(); ask(true);
  }
  function offer(login) { // asked once
    ls.set(login ? 'juno.pkAsk' : 'juno.lockAsk', '1'); d.onclick = null; $('lockT').textContent = login ? 'Mit Face ID einloggen?' : 'Juno mit Face ID schützen?'; $('lockP').textContent = login ? 'Dann brauchst du kein Passwort mehr, und nur du kommst rein.' : 'Dann kommst nur du rein.'; $('lockGo').textContent = 'Face ID einschalten'; $('lockNo').textContent = 'Jetzt nicht';
    $('lockGo').onclick = async () => { try { await create(); mark(); d.close(); } catch { $('lockP').textContent = 'Das hat nicht geklappt. Versuch es nochmal.'; } }; $('lockNo').onclick = () => d.close(); d.showModal();
  }
  const late = () => Date.now() - (Number(ls.get('juno.seen')) || 0) > AWAY, mark = () => $('lockSw')?.setAttribute('aria-checked', on());
  if (on() && late() && window.JUNO_ACC.inside()) lock();
  document.addEventListener('visibilitychange', () => { if (!on() || !open || !JUNO_ACC.inside()) return; if (document.hidden) seen(); else if (late()) lock(); }); addEventListener('pagehide', () => { if (on() && open) seen(); });
  addEventListener('DOMContentLoaded', async () => {
    if (!JUNO_ACC.inside() || (!await able && !on())) return; $('lockBox').hidden = false; mark();
    $('lockSw').onclick = async () => { try { if (!on()) await create(); else if (await check()) localStorage.removeItem(KEY); } catch { toast('Face ID hat nicht geklappt.'); } mark(); };
    const login = await JUNO_ACC.passkeys && ls.get('juno.pk') !== '1';
    if (login ? !ls.get('juno.pkAsk') : !on() && !ls.get('juno.lockAsk')) setTimeout(() => d.open || offer(login), 1900);
  });
})();
