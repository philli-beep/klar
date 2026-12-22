// Talking with Juno: listens, does what was said the same way as in the chat, reads the answer out, listens again.
// <logic7> pure, checked by test.mjs
function aloud(t) { // an answer as it should be spoken
  const s = t.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s*[-*]\s+/gm, '').replace(/[*_`#|]/g, '').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/,00(?=\s*€)/g, '').replace(/€/g, 'Euro').replace(/ %/g, ' Prozent').replace(/−(?=\d)/g, 'minus ').replace(/([^.!?:,\s])\s*\n+/g, '$1. ').replace(/\s+/g, ' ').trim();
  return s.length > 700 ? s.slice(0, 700).replace(/[^.!?]*$/, '') + ' Den Rest siehst du im Chat.' : s;
}
const command = q => { // steering the app by word
  const s = q.toLowerCase().replace(/[.!]+$/, '').trim(), m = /^(?:juno,? )?(?:öffne|öffnen|geh(?:e)? (?:zu|in|auf)|wechsel(?:e)? (?:zu|in))\s+(?:mal |bitte |die |den |das |meine |zu |mein )*(aufgaben|kunden|projekte|dateien|e-?mails|mails|postfach|einstellungen|chat)$/.exec(s);
  if (m) return { go: { aufgaben: 'task', kunden: 'cust', projekte: 'files', dateien: 'files', einstellungen: 'more', chat: 'chat' }[m[1]] || 'mail' };
  if (/^(?:juno,? )?(?:mach|stell|schalt)\w*\s.*\b(dunkel|hell|dunkelmodus|dark ?mode)\b/.test(s) && s.length < 50) return { dark: !/hell/.test(s) };
  if (/^(?:juno,? )?(guten morgen|briefing|tages-?briefing|mein (?:tages)?briefing|gib mir (?:ein|mein|das) (?:tages)?briefing|was steht (?:heute )?an|was liegt (?:heute )?an)\b/.test(s) && s.length < 60) return { brief: true };
  if (s.length < 70 && !/text|mail|schreib/.test(s) && (/stimme\b/.test(s) && /mach|sprich|rede|nimm|wechsel|änder|ander|männl|weibl|mann|frau/.test(s) || /\b(sprich|rede|red)\b.*\b(mann|frau|männlich|weiblich)\b/.test(s))) return { voice: /männ|mann/.test(s) ? 'm' : /weib|frau/.test(s) ? 'w' : 'x' };
  return null;
};
// Did Juno hear itself? True when most words of what was heard are words Juno just said.
function echoOf(heard, spoken) { const w = t => t.toLowerCase().match(/[a-zäöüß0-9]+/g) || [], said = new Set(w(spoken)), l = w(heard); return l.length > 1 && l.filter(x => said.has(x)).length / l.length >= .6; }
function pickVoice(all, kind) { // the best German voice of that kind ('w' or 'm'); where the device has none, the pitch comes closest
  const de = all.filter(v => /^de([-_]|$)/i.test(v.lang)), M = /martin|markus|viktor|yannick|conrad|killian|stefan|florian|jonas|bernd|christoph|kasper|klaus|ralf|reed|rocko|eddy|\bmale|männlich/i, W = /anna|petra|helena|katja|hedda|amala|elke|gisela|klarissa|louisa|maja|tanja|seraphina|vicki|marlene|sandy|shelley|flo\b|female|weiblich|google deutsch/i;
  const id = v => v.name + ' ' + v.voiceURI, TIN = /eloquence|reed|rocko|eddy|sandy|shelley|flo\b|grandpa|grandma/i, good = l => l.find(v => /premium|enhanced|neural|natural/i.test(id(v))) || l.find(v => !TIN.test(id(v))) || l[0]; // the phone's old synthesiser voices sound like a machine
  const man = kind === 'm', v = good(de.filter(v => man ? M.test(v.name) && !/female/i.test(v.name) : W.test(v.name)));
  return { voice: v || good(de) || null, pitch: v ? 1 : man ? .7 : 1.1, rate: 1.05 };
}
// </logic7>
const Voice = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, syn = window.speechSynthesis, d = () => $('voice');
  let mode = 'idle', rec = null, on = false, level = 0, mute = false, raf = 0, run = 0, keep = null, heard = '', ear = false, turn = 0, spoken = '', barged = false, slips = 0, carry = '', carryAt = 0; // ear: Juno listens itself, which only works with the online brain
  const canHear = () => ear || !!SR;
  const TEXT = { idle: 'Tipp auf die Kugel', listen: '', think: '', speak: '' };
  const set = m => { mode = m; $('vS').textContent = mute && m !== 'think' && m !== 'speak' ? 'Stumm' : TEXT[m]; $('vOrb').setAttribute('aria-label', TEXT[m] || 'Unterbrechen'); };
  const typed = why => { set('idle'); $('vS').textContent = why; $('vF').hidden = false; };
  function listen() {
    if (!on) return; if (mute) return set('idle'); if (ear) return own(); if (!SR) return typed('Tipp unten rein und nimm das Mikrofon deiner Tastatur');
    stopRec(); hush(); heard = ''; $('vT').textContent = ''; const r = rec = new SR(); r.lang = 'de-DE'; r.interimResults = true; let done = false, bad = '';
    r.onresult = e => { if (rec !== r) return; level = 1; heard = [...e.results].map(x => x[0].transcript).join(' ').trim(); if (e.results[e.results.length - 1].isFinal) { done = true; r.stop(); act(heard); } };
    r.onerror = e => { bad = e.error; };
    r.onend = () => { if (rec !== r) return; rec = null; if (done || !on) return; if (heard) return act(heard); /* some phones end without marking the last words as final */ /not-allowed|service|language|audio-capture/.test(bad) ? typed('Das Mikrofon ist hier nicht erlaubt. Tipp unten rein, das Mikrofon deiner Tastatur geht auch') : set('idle'); };
    set('listen'); try { r.start(); } catch { rec = null; typed('Sprechen geht hier nicht. Tipp unten rein'); }
  }
  const stopRec = () => { const r = rec; rec = null; try { r?.abort(); } catch {} turn++; };
  // Juno's own ear: the microphone stays open for the whole talk. Nobody is cut off, the phone plays no tone, and talking while Juno talks makes it stop and listen.
  // What was said goes to the online brain as a short recording and comes back as text.
  async function own() {
    heard = ''; $('vT').textContent = ''; set('listen'); if (Speech.open()) return; const my = turn;
    try { await Speech.listen({ busy: () => mode === 'think' || mode === 'speak', level: l => { level = Math.max(level, l); }, start: busy => busy && barge(), said }); }
    catch { if (my !== turn) return; ear = false; listen(); } // no microphone for Juno itself: the phone's dictation may still work
  }
  function barge() { if (!on || slips >= 2) return; barged = true; run++; turn++; keep = null; hush(); ctl?.abort(); $('vT').textContent = ''; set('listen'); } // someone talks while Juno thinks or speaks
  async function said(tape) {
    if (!on || mute || mode !== 'listen') return; const was = barged, my = ++turn; barged = false; set('think'); let text = '';
    try { const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(tape); }); text = String((await window.JUNO_AI({ action: 'hear', audio: data, type: tape.type })).text || '').trim(); }
    catch { if (!on || my !== turn) return; ear = false; Speech.deaf(); toast('Juno hört gerade über dein Gerät zu.'); return listen(); } // the online brain is busy or away
    if (!on) return; if (my !== turn) { if (text && !(was && echoOf(text, spoken))) { carry = (Date.now() - carryAt < 10000 ? carry + ' ' : '') + text; carryAt = Date.now(); } return; } // the person went on talking: this part is put in front of what follows
    if (was && (!text || echoOf(text, spoken))) { slips++; return set('listen'); } // that was Juno's own voice from the speaker, not a person: after two such slips it no longer lets itself be interrupted in this talk
    if (was) slips = 0; if (carry && Date.now() - carryAt < 10000) text = (carry + ' ' + text).trim(); carry = ''; text ? act(text) : set('listen');
  }
  async function act(q) {
    if (!q || !on) return; stopRec(); const my = ++run; set('think'); again = ''; $('vT').textContent = ''; $('vO').hidden = true; // what was said is not shown, only what Juno answers
    if (/^(stopp?|ende|schließen|tschüss|danke,? (das war's|das wars|tschüss))[.!]?$/i.test(q)) return close(d());
    if (view !== 'chat') go('chat'); if (ctl) { ctl.abort(); await new Promise(f => setTimeout(f, 300)); } $('q').value = q; size(); say(''); window.JUNO_VOICE = true; try { await send(); } finally { window.JUNO_VOICE = false; } if (!on || my !== run) return;
    const m = chat()?.msgs.at(-1), t = m?.r === 'ai' ? m.t : $('say').textContent || 'Das hat nicht geklappt.'; const f = m?.r === 'ai' && get(m.f.at(-1), 'file'); $('vO').hidden = !f; $('vO').onclick = () => { close(d()); openFile(f.id); };
    speak(aloud(t));
  }
  const bits = t => (t.match(/[^.!?]+[.!?]*\s*/g) || [t]).flatMap(x => x.length > 100 ? x.split(/(?<=[,;:])\s+/).map((y, i, a) => i < a.length - 1 ? y + ' ' : y) : [x]).reduce((l, x) => { if (l.length && (l.at(-1) + x).length < (l.length === 1 ? 90 : 160)) l[l.length - 1] += x; else l.push(x); return l; }, []).map(x => x.trim()).filter(Boolean); // short pieces, the first one shortest: long ones stop half way in some browsers, and a short start is heard sooner
  const hush = () => { syn?.cancel(); Speech.stop(); };
  function speak(t) {
    if (!t) return set('idle'); spoken = t; const l = bits(t), k = kind(), vo = voice(); let own = Speech.has(vo); if (!own && may(vo)) Speech.fetch(spec(vo), note); if (!syn && !own) { $('vT').textContent = t; return set('idle'); } // Juno's own voice where it is loaded, the phone's otherwise
    hush(); syn?.resume?.(); set('speak'); const p = pickVoice(syn?.getVoices() || [], k), my = keep = {}, made = [], job = i => made[i] ||= Speech.make(l[i], spec(vo)); let n = 0, began = own;
    const next = async () => {
      if (!on || keep !== my) return; if (n >= l.length) { $('vT').textContent = ''; Speech.stop(); return document.querySelector('dialog:modal:not(#voice)') || mute || !canHear() || !$('vF').hidden ? set('idle') : setTimeout(() => on && keep === my && mode === 'speak' && listen(), 350); } // a moment of quiet, so Juno does not hear itself
      if (own) {
        try { const a = await job(n); if (keep !== my) return; $('vT').textContent = l[n]; const end = Speech.play(a); if (n + 1 < l.length) job(n + 1).catch(() => {}); await end; } // the next piece is worked out while this one is heard
        catch { if (keep !== my) return; own = false; if (!syn) n = l.length; return next(); }
        if (keep === my) { n++; next(); } return;
      }
      const u = new SpeechSynthesisUtterance(l[n]); u.lang = 'de-DE'; u.voice = p.voice; u.pitch = p.pitch; u.rate = p.rate; my.u = u;
      u.onstart = () => { began = true; $('vT').textContent = l[n]; }; u.onboundary = () => level = 1; u.onend = () => { n++; next(); }; u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { n++; next(); } }; syn.speak(u);
    };
    setTimeout(next, 60);
    setTimeout(() => { if (on && keep === my && !began && !own) { keep = null; hush(); $('vT').textContent = t; set('idle'); $('vS').textContent = 'Tipp auf die Kugel, dann lese ich es vor'; again = t; } }, 3500); // the phone refused to speak without a fresh tap
  }
  // a human voice is a download of its own: offered once when talking starts, and whenever one is picked in the settings
  const note = v => {
    const vo = voice(); if (v === false && vo.st) { setVoice(small(vo).id); toast(Speech.why() === 'slow' ? `Die neue Stimme ist auf diesem Gerät zu langsam. Juno spricht als ${voice().name}.` : `Die neue Stimme passt nicht auf dieses Gerät. Juno spricht als ${voice().name}.`); local.set('voiceGo', '1'); return Speech.fetch(spec(voice()), note); } // who agreed to the large voice gets a small one instead
    const t = v === true ? '' : v === false ? 'Die Stimme ließ sich nicht laden' : `Stimme lädt … ${Math.round(v * 100)} %`; if (on && mode !== 'think' && mode !== 'speak') $('vS').textContent = t || (mute ? 'Stumm' : TEXT[mode]); $('voP').textContent = v === true ? 'Die Stimme ist geladen.' : t;
  };
  const LOAD = 'Einmal etwa 60 MB, am besten im WLAN. Danach spricht Juno mit seiner eigenen Stimme, auf jedem Gerät gleich. Bis dahin spricht die Stimme deines Geräts.', BIG = 'Einmal etwa 400 MB, am besten im WLAN. Das ist die natürliche Stimme. Ist dein Gerät dafür zu langsam, nimmt Juno von selbst eine kleinere. Bis sie da ist, spricht die Stimme deines Geräts.';
  function prepare(then) {
    const vo = voice(), A = vo.st ? 'voiceAskBig' : 'voiceAsk', less = () => { if (vo.st && !may(vo)) { setVoice(small(vo).id); return prepare(then); } then(); }; // no to the large voice: the small one of the same kind
    Speech.unlock(); if (Speech.has(vo) || may(vo)) { Speech.fetch(spec(vo), note); return then(); }
    if (local.get(A) === '1') return less(); local.set(A, '1'); $('cf').addEventListener('close', less, { once: true }); ask(vo.st ? 'Natürliche Stimme laden?' : 'Menschliche Stimme laden?', vo.st ? BIG : LOAD, () => { local.set(OK(vo), '1'); Speech.fetch(spec(vo), note); picked(); }, 'Laden'); // agreed once, a voice is fetched by itself whenever it is needed
  }
  let again = '';
  function tap() { if (moved > 12) { moved = 0; return; } Speech.unlock(); if (mute) return setMute(false); if (again && mode === 'idle') { const t = again; again = ''; return speak(t); } if (mode === 'listen') { if (heard) act(heard); else if (!(ear && Speech.cut())) { stopRec(); Speech.deaf(); set('idle'); } } else if (mode === 'think') { run++; turn++; ctl?.abort(); set(Speech.open() ? 'listen' : 'idle'); } else { keep = null; hush(); listen(); } }
  // a ball of pixels: it turns, breathes and ripples with what Juno is doing, and a finger can push it about and spin it
  const N = 1500, B = Array.from({ length: N }, (_, i) => { const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, k: (i * 7919 % 100) / 100, ox: 0, oy: 0, vx: 0, vy: 0 }; });
  let ry = 0, rx = .25, sy = 0, sx = 0, amp = 0, ring = 0, zoom = 1, last = 0, px = null, moved = 0;
  function paint(now) {
    if (!on) return; raf = requestAnimationFrame(paint); const c = $('vC'), k = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    const f = Math.min(3, (now - last) / 16.7 || 1), t = reduce ? 0 : now / 1000, g = c.getContext('2d'), R = Math.min(w, h) * .34; last = now; level = Math.max(level * .93 ** f, Speech.loud());
    amp += ((mute ? .015 : { idle: .012, listen: .02 + level * .05, think: .02, speak: .03 + .05 * Math.abs(Math.sin(t * 5.3) * Math.sin(t * 2.1)) + level * .03 }[mode]) - amp) * .08 * f; ring += ((mode === 'think' ? 1 : 0) - ring) * .05 * f; zoom += ((reduce || mute ? 1 : 1 + (mode === 'listen' ? level * (.15 + .04 * Math.sin(t * 9)) : mode === 'speak' ? level * .07 : 0)) - zoom) * .22 * f; // the whole ball grows and shrinks with the voice: clearly with the one talking to Juno, a little with Juno's own
    if (!px) { sy *= .97 ** f; sx *= .95 ** f; rx += (.25 - rx) * .02 * f; } ry += (reduce ? 0 : { idle: .003, listen: .005, think: .022, speak: .008 }[mode]) * f + sy * f; rx += sx * f;
    const cy = Math.cos(ry), ny = Math.sin(ry), cx = Math.cos(rx), nx = Math.sin(rx); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = mute ? '#8a8a92' : '#fff';
    for (const p of B) {
      const e = 1 + amp * (Math.sin(p.x * 6 + t * 2.3) + Math.sin(p.y * 7 - t * 1.9) + Math.sin(p.z * 6.500 + t * 2.7)) + (p.k - .5) * .05, flat = 1 - ring * .72; // thinking pulls the ball into a turning disc
      const X = p.x * e * (1 + ring * .18), Y = p.y * e * flat, Z = p.z * e * (1 + ring * .18), x1 = X * cy + Z * ny, z1 = Z * cy - X * ny, y1 = Y * cx - z1 * nx, z2 = z1 * cx + Y * nx, d1 = 2.6 / (2.6 - z2), bx = w / 2 + x1 * R * zoom * d1, by = h / 2 + y1 * R * zoom * d1;
      if (px) { const dx = bx + p.ox - px.x, dy = by + p.oy - px.y, q = Math.hypot(dx, dy) || 1; if (q < 78) { const u = (1 - q / 78) * 3.2 * f; p.vx += dx / q * u; p.vy += dy / q * u; } }
      p.vx = (p.vx - p.ox * .035 * f) * .9 ** f; p.vy = (p.vy - p.oy * .035 * f) * .9 ** f; p.ox += p.vx * f; p.oy += p.vy * f;
      const a = Math.max(.08, .5 + z2 * .5), sz = (1.1 + a * 1.500) * d1; g.globalAlpha = a * (.65 + p.k * .35); g.fillRect(bx + p.ox - sz / 2, by + p.oy - sz / 2, sz, sz);
    }
    g.globalAlpha = 1;
  }
  function setMute(m) { mute = m; $('vM').setAttribute('aria-pressed', m); $('vM').setAttribute('aria-label', m ? 'Mikrofon einschalten' : 'Mikrofon stumm schalten'); if (m) { Speech.deaf(); if (mode === 'listen') { stopRec(); $('vT').textContent = ''; set('idle'); } } else if (mode === 'idle') listen(); if (mode === 'idle') set('idle'); }
  const sample1 = () => { // what the picked voice sounds like: a recording, there at once, nothing to load
    const vo = voice(), my = keep = {}; Speech.unlock(); hush(); keep = my; Speech.sample(`voices/${vo.id}.m4a`).catch(() => {}); if (vo.st) Speech.retry(); if (may(vo)) Speech.fetch(spec(vo), note); // the voice itself is fetched meanwhile, so it is ready for the next talk
  };
  const phone = T => { if (!syn) return toast('Dieses Gerät kann nicht vorlesen.'); const p = pickVoice(syn.getVoices(), kind()), u = keep = new SpeechSynthesisUtterance(T); hush(); u.lang = 'de-DE'; u.voice = p.voice; u.pitch = p.pitch; u.rate = p.rate; syn.speak(u); };
  // Juno's voices. The first two are the natural ones (st: their style in the large model), picked by ear from ten; the others are small, the four German ones a speech recogniser understood without a mistake.
  // k: woman or man. pace: below 1 talks faster (she reads slowly).
  const VO = [{ id: 'sw', k: 'w', name: 'Frau', at: 'supertonic-3', st: 'F2' }, { id: 'w1', k: 'w', name: 'Frau 2', at: 'kerstin/low/de_DE-kerstin-low' }, { id: 'w2', k: 'w', name: 'Frau 3', at: 'eva_k/x_low/de_DE-eva_k-x_low', pace: .75 },
    { id: 'sm', k: 'm', name: 'Mann', at: 'supertonic-3', st: 'M1' }, { id: 'm1', k: 'm', name: 'Mann 2', at: 'thorsten/medium/de_DE-thorsten-medium' }, { id: 'm2', k: 'm', name: 'Mann 3', at: 'karlsson/low/de_DE-karlsson-low' }];
  const voice = () => VO.find(x => x.id === local.get('voice')) || VO[0], kind = () => voice().k, spec = x => ({ at: x.at, sid: x.sid, pace: x.pace, st: x.st, keep: VO.filter(y => !y.st).map(y => y.at) });
  const small = x => VO.find(y => !y.st && y.k === x.k), OK = x => x.st ? 'voiceBig' : 'voiceGo', may = x => local.get(OK(x)) === '1'; // a natural voice is a large download and is agreed to separately
  const picked = () => { const vo = voice(); for (const b of $('voL').children) b.setAttribute('aria-pressed', b.dataset.v === vo.id); $('voGo').hidden = may(vo); $('voGo').textContent = `Diese Stimme laden (etwa ${vo.st ? 400 : 60} MB)`; }, setVoice = id => { local.set('voice', id); picked(); }, after = () => VO[(VO.indexOf(voice()) + 1) % VO.length].id;
  function start() {
    if (on) return; on = true; mute = false; $('vM').setAttribute('aria-pressed', 'false'); for (const p of B) { p.ox = (Math.random() - .5) * 700; p.oy = (Math.random() - .5) * 900; p.vx = p.vy = 0; } // the pixels fly in
    $('q').blur(); hush(); Speech.unlock(); if (syn) { const u = new SpeechSynthesisUtterance('.'); u.volume = 0; u.lang = 'de-DE'; syn.speak(u); syn.resume?.(); } // iPhones only speak later if a tap started it once
    root.classList.add('vOn'); look(); $('vT').textContent = ''; again = ''; $('vO').hidden = true; $('vF').hidden = !!SR; d().showModal(); d().focus(); raf = requestAnimationFrame(paint);
    const go = async () => { ear = Speech.ears() && await window.JUNO_BRAIN.use().catch(() => false); if (!on) return; $('vF').hidden = canHear(); prepare(listen); }; // with the online brain Juno listens itself
    if (local.get('voiceOk') || !SR) return void go(); set('idle'); ask('Mit Juno sprechen?', 'Dein Gerät wandelt deine Stimme in Text um. Je nach Browser macht das Apple oder Google im Internet. Juno speichert keine Aufnahme, nur den Text im Chat.', () => { local.set('voiceOk', '1'); setTimeout(go, 50); }, 'Los geht’s');
  }
  function stop() { if (!on) return; on = false; run++; stopRec(); Speech.deaf(); keep = null; hush(); cancelAnimationFrame(raf); root.classList.remove('vOn'); look(); draw(); }
  addEventListener('DOMContentLoaded', () => {
    $('mic').onclick = start; $('vOrb').onclick = tap; $('vM').onclick = () => setMute(!mute); if (local.get('voiceSet') !== '7') { local.set('voiceSet', '7'); local.set('voice', /^m|^sm/.test(local.get('voice') || '') ? 'sm' : 'sw'); if (local.get('voiceHas.w') === '1') local.set('voiceGo', '1'); } // the natural voices are new and are the ones in use; their large download is asked for when talking starts
    $('vV').onclick = () => { setVoice(after()); if (mode === 'think') return void ($('vS').textContent = 'Stimme: ' + voice().name); stopRec(); hush(); prepare(() => speak(`Stimme: ${voice().name}.`)); };
    for (const x of VO) { const b = document.createElement('button'); b.type = 'button'; b.textContent = x.name; b.dataset.v = x.id; b.onclick = () => { setVoice(x.id); sample1(); }; $('voL').append(b); }
    picked(); $('voGo').onclick = () => { local.set(OK(voice()), '1'); picked(); Speech.unlock(); Speech.retry(); Speech.fetch(spec(voice()), note); };
    const at = e => { const b = $('vC').getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }, O = $('vOrb'); O.onpointerdown = e => { px = at(e); moved = 0; O.setPointerCapture(e.pointerId); }; O.onpointermove = e => { if (!px) return; const n = at(e), dx = n.x - px.x, dy = n.y - px.y; moved += Math.hypot(dx, dy); sy = dx * .006; sx = -dy * .004; px = n; }; O.onpointerup = O.onpointercancel = () => { px = null; }; d().onclose = stop; $('vF').onsubmit = e => { e.preventDefault(); const q = $('vI').value.trim(); if (!q) return; $('vI').value = ''; $('vI').blur(); act(q); };
    document.addEventListener('visibilitychange', () => { if (document.hidden && on) close(d()); }); syn?.getVoices();
  });
  async function chat1(q) {
    const c = command(q); if (!c) return null;
    if (c.go) { setTimeout(() => { if (on) close(d()); go(c.go); }, 700); return 'Mache ich.'; }
    if (c.voice) { setVoice(c.voice === 'x' ? after() : c.voice === kind() ? voice().id : (VO.find(x => x.k === c.voice && may(x)) || VO.find(x => x.k === c.voice)).id); if (!on) sample1(); else if (may(voice())) Speech.fetch(spec(voice()), note); return `Okay, ich spreche jetzt als ${voice().name}.`; }
    if ('dark' in c) { $(c.dark ? 'lookD' : 'lookL').click(); return c.dark ? 'Juno ist jetzt dunkel.' : 'Juno ist jetzt hell.'; }
    const h = new Date().getHours(), out = [`**${h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'}!** Heute ist ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}.`, Sales.today()];
    if (JunoMail.box()) { await JunoMail.load(); const l = JunoMail.mails.filter(m => !m.auto && !m.seen); out.push(JunoMail.error || (l.length ? `**${l.length} ungelesene ${l.length === 1 ? 'Mail' : 'Mails'}**\n\n${l.slice(0, 5).map(m => `- ${(m.name || m.from).replace(/[*_\[\]`<>#|]/g, '')}: ${m.subject.replace(/[*_\[\]`<>#|]/g, '')}`).join('\n')}` : 'Keine ungelesenen Mails.')); }
    return out.join('\n\n');
  }
  return { start, chat: chat1, bits, voices: VO.map(x => ({ id: x.id, ...spec(x) })), get mode() { return mode; } };
})();
