// Face ID in front of the app: a passkey that never leaves the device, checked at every start and after a minute away.
// shortcut: this keeps other people out of the app, it does not encrypt what is stored; encrypt with the passkey's PRF output if that is ever needed
(() => {
  const KEY = 'juno.lock', root = document.documentElement, ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const on = () => !!ls.get(KEY), able = window.PublicKeyCredential ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false) : Promise.resolve(false);
  async function create() {
    const c = await navigator.credentials.create({ publicKey: { challenge: rnd(32), rp: { name: 'Juno', id: location.hostname }, user: { id: rnd(16), name: 'Juno', displayName: 'Juno' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 6e4 } });
    ls.set(KEY, b64(c.rawId)); if (!on()) throw Error('not stored');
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
  const $ = id => document.getElementById(id); let open = true, busy = false, sure = false;
  const close = () => { open = true; root.classList.remove('locked'); d.close(); };
  d.oncancel = e => e.preventDefault(); d.onclose = () => { if (!open) d.showModal(); }; // a second Escape closes any dialog, so it comes straight back
  async function ask() {
    if (busy) return; busy = true; $('lockP').textContent = '';
    try { if (await check()) close(); else throw 0; } catch { $('lockP').textContent = 'Nicht erkannt. Tipp auf den Knopf und versuch es nochmal.'; } finally { busy = false; }
  }
  function lock() {
    if (d.open && !open) return; open = false; sure = false; root.classList.add('locked');
    $('lockT').textContent = 'Juno ist gesperrt'; $('lockP').textContent = ''; $('lockGo').textContent = 'Mit Face ID öffnen'; $('lockNo').textContent = 'Geht nicht mehr?'; $('lockGo').onclick = ask;
    $('lockNo').onclick = () => { // the way out when the passkey is gone must not show anything that was locked away
      if (!sure) { sure = true; $('lockP').textContent = 'Du kannst Juno nur ganz zurücksetzen. Alle Chats, Dateien und Kunden sind dann gelöscht.'; $('lockNo').textContent = 'Alles löschen und neu anfangen'; return; }
      for (const k of Object.keys(localStorage)) if (k.startsWith('juno.') && !/^juno\.(has2\.|theme|fast)/.test(k)) localStorage.removeItem(k); location.reload();
    };
    if (!d.open) d.showModal(); ask();
  }
  function offer() { // asked once
    ls.set('juno.lockAsk', '1'); $('lockT').textContent = 'Juno mit Face ID schützen?'; $('lockP').textContent = 'Dann kommst nur du rein.'; $('lockGo').textContent = 'Face ID einschalten'; $('lockNo').textContent = 'Jetzt nicht';
    $('lockGo').onclick = async () => { try { await create(); mark(); d.close(); } catch { $('lockP').textContent = 'Das hat nicht geklappt. Versuch es nochmal.'; } }; $('lockNo').onclick = () => d.close(); d.showModal();
  }
  const mark = () => $('lockSw')?.setAttribute('aria-checked', on());
  if (on()) lock();
  let left = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else if (on() && open && left && Date.now() - left > 6e4) lock(); });
  addEventListener('DOMContentLoaded', async () => {
    if (!await able && !on()) return; $('lockBox').hidden = false; mark();
    $('lockSw').onclick = async () => { try { if (!on()) await create(); else if (await check()) localStorage.removeItem(KEY); } catch { toast('Face ID hat nicht geklappt.'); } mark(); };
    if (!on() && !ls.get('juno.lockAsk')) setTimeout(offer, 2000);
  });
})();
