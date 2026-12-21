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
  return null;
};
// </logic7>
const Voice = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, syn = window.speechSynthesis, d = () => $('voice');
  let mode = 'idle', rec = null, on = false, level = 0, raf = 0, run = 0, keep = null, heard = '';
  const TEXT = { idle: 'Tipp auf den Kern und sprich', listen: 'Ich höre zu', think: 'Ich kümmere mich darum', speak: 'Tipp, um mich zu unterbrechen' };
  const set = m => { mode = m; $('vS').textContent = TEXT[m]; $('vOrb').setAttribute('aria-label', TEXT[m]); };
  const typed = why => { set('idle'); $('vS').textContent = why; $('vF').hidden = false; };
  function listen() {
    if (!on) return; if (!SR) return typed('Tipp unten rein und nimm das Mikrofon deiner Tastatur');
    stopRec(); syn?.cancel(); heard = ''; $('vT').textContent = ''; const r = rec = new SR(); r.lang = 'de-DE'; r.interimResults = true; let done = false, bad = '';
    r.onresult = e => { if (rec !== r) return; level = 1; heard = [...e.results].map(x => x[0].transcript).join(' ').trim(); $('vT').textContent = heard; if (e.results[e.results.length - 1].isFinal) { done = true; r.stop(); act(heard); } };
    r.onerror = e => { bad = e.error; };
    r.onend = () => { if (rec !== r) return; rec = null; if (done || !on) return; if (heard) return act(heard); /* some phones end without marking the last words as final */ /not-allowed|service|language|audio-capture/.test(bad) ? typed('Das Mikrofon ist hier nicht erlaubt. Tipp unten rein, das Mikrofon deiner Tastatur geht auch') : set('idle'); };
    set('listen'); try { r.start(); } catch { rec = null; typed('Sprechen geht hier nicht. Tipp unten rein'); }
  }
  const stopRec = () => { const r = rec; rec = null; try { r?.abort(); } catch {} };
  async function act(q) {
    if (!q || !on) return; stopRec(); const my = ++run; set('think'); $('vT').textContent = q; $('vA').textContent = ''; $('vO').hidden = true;
    if (/^(stopp?|ende|schließen|tschüss|danke,? (das war's|das wars|tschüss))[.!]?$/i.test(q)) return close(d());
    if (view !== 'chat') go('chat'); if (ctl) { ctl.abort(); await new Promise(f => setTimeout(f, 300)); } $('q').value = q; size(); say(''); await send(); if (!on || my !== run) return;
    const m = chat()?.msgs.at(-1), t = m?.r === 'ai' ? m.t : $('say').textContent || 'Das hat nicht geklappt.'; $('vA').replaceChildren(md(t)); $('vA').scrollTop = 0; const f = m?.r === 'ai' && get(m.f.at(-1), 'file'); $('vO').hidden = !f; $('vO').onclick = () => { close(d()); openFile(f.id); };
    speak(aloud(t));
  }
  function speak(t) {
    if (!syn || !t) return set('idle'); syn.cancel(); set('speak'); const u = keep = new SpeechSynthesisUtterance(t), v = syn.getVoices().filter(x => /^de/i.test(x.lang)); u.lang = 'de-DE'; u.voice = v.find(x => /premium|enhanced|neural|natural/i.test(x.name + x.voiceURI)) || v.find(x => x.localService) || v[0] || null; u.rate = 1.05;
    u.onboundary = () => level = 1; u.onend = () => { if (on && keep === u && mode === 'speak') document.querySelector('dialog:modal:not(#voice)') ? set('idle') : SR && $('vF').hidden ? listen() : set('idle'); }; u.onerror = () => { if (keep === u && mode === 'speak') set('idle'); }; syn.speak(u);
  }
  function tap() { if (mode === 'listen') { if (heard) act(heard); else { stopRec(); set('idle'); } } else if (mode === 'think') { run++; ctl?.abort(); set('idle'); } else { keep = null; syn?.cancel(); listen(); } }
  function paint(now) { // rings, ticks and sparks around a glowing core; how fast and how wide shows what Juno is doing
    if (!on) return; raf = requestAnimationFrame(paint); const c = $('vC'), k = Math.min(2, devicePixelRatio || 1), n = c.clientWidth; if (!n) return; if (c.width !== n * k) c.width = c.height = n * k;
    const g = c.getContext('2d'), t = reduce ? 0 : now / 1000, R = n / 2, sp = { idle: .35, listen: .9, think: 2.6, speak: 1.2 }[mode], hue = { idle: 205, listen: 188, think: 262, speak: 200 }[mode]; level *= .94; const beat = level * .5 + (mode === 'idle' ? .06 : .18) * (1 + Math.sin(t * 3.1) * .5 + Math.sin(t * 7.3) * .3);
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, n, n); g.translate(R, R); g.globalCompositeOperation = 'lighter'; const col = (a, l = 65) => `hsla(${hue},95%,${l}%,${a})`;
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, R * (.62 + beat * .3)); glow.addColorStop(0, col(.95, 92)); glow.addColorStop(.16, col(.75)); glow.addColorStop(.45, col(.16)); glow.addColorStop(1, col(0)); g.fillStyle = glow; g.fillRect(-R, -R, n, n);
    const arc = (r, from, len, w, a) => { g.beginPath(); g.arc(0, 0, R * r, from, from + len); g.lineWidth = w; g.strokeStyle = col(a); g.stroke(); }; g.lineCap = 'round';
    [[.42, 3, .8, 3, .9], [.55, 2, -.5, 1.5, .6], [.68, 4, .3, 5, .5], [.8, 1, -.22, 1.2, .7], [.92, 5, .14, 2, .35]].forEach(([r, parts, v, w, a], i) => { for (let j = 0; j < parts; j++) arc(r + beat * .05 * (i % 2 ? 1 : -1), t * v * sp + j * Math.PI * 2 / parts, Math.PI * 2 / parts * (.55 + .2 * Math.sin(t + i)), w, a); });
    for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2 - t * .1 * sp, h = .012 + (mode === 'idle' ? .006 : .045 * (beat * 2) * Math.abs(Math.sin(i * 1.7 + t * 6))); g.beginPath(); g.moveTo(Math.cos(a) * R * .73, Math.sin(a) * R * .73); g.lineTo(Math.cos(a) * R * (.73 + h), Math.sin(a) * R * (.73 + h)); g.lineWidth = 1.4; g.strokeStyle = col(i % 5 ? .4 : .9); g.stroke(); }
    for (let i = 0; i < 46; i++) { const a = i * 2.399 + t * .25 * sp * (i % 2 ? 1 : -1), r = R * (.3 + ((i * .137 + t * .05 * sp) % 1) * .66); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, i % 4 ? 1 : 2, 0, 7); g.fillStyle = col(.7, 80); g.fill(); }
  }
  function start() {
    if (on) return; on = true; $('q').blur(); syn?.cancel(); if (syn) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; syn.speak(u); } // iPhones only speak later if a tap started it once
    root.classList.add('vOn'); look(); $('vA').textContent = $('vT').textContent = ''; $('vO').hidden = true; $('vF').hidden = !!SR; d().showModal(); $('vOrb').focus(); raf = requestAnimationFrame(paint);
    if (local.get('voiceOk') || !SR) return listen(); set('idle'); ask('Mit Juno sprechen?', 'Dein Gerät wandelt deine Stimme in Text um. Je nach Browser macht das Apple oder Google im Internet. Juno speichert keine Aufnahme, nur den Text im Chat.', () => { local.set('voiceOk', '1'); listen(); }, 'Los geht’s');
  }
  function stop() { if (!on) return; on = false; run++; stopRec(); keep = null; syn?.cancel(); cancelAnimationFrame(raf); root.classList.remove('vOn'); look(); draw(); }
  addEventListener('DOMContentLoaded', () => {
    $('mic').onclick = start; $('vOrb').onclick = tap; d().onclose = stop; $('vF').onsubmit = e => { e.preventDefault(); const q = $('vI').value.trim(); if (!q) return; $('vI').value = ''; $('vI').blur(); act(q); };
    document.addEventListener('visibilitychange', () => { if (document.hidden && on) close(d()); }); syn?.getVoices();
  });
  async function chat1(q) {
    const c = command(q); if (!c) return null;
    if (c.go) { setTimeout(() => { if (on) close(d()); go(c.go); }, 700); return 'Mache ich.'; }
    if ('dark' in c) { $(c.dark ? 'lookD' : 'lookL').click(); return c.dark ? 'Juno ist jetzt dunkel.' : 'Juno ist jetzt hell.'; }
    const h = new Date().getHours(), out = [`**${h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend'}!** Heute ist ${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}.`, Sales.today()];
    if (JunoMail.box()) { await JunoMail.load(); const l = JunoMail.mails.filter(m => !m.auto && !m.seen); out.push(JunoMail.error || (l.length ? `**${l.length} ungelesene ${l.length === 1 ? 'Mail' : 'Mails'}**\n\n${l.slice(0, 5).map(m => `- ${(m.name || m.from).replace(/[*_\[\]`<>#|]/g, '')}: ${m.subject.replace(/[*_\[\]`<>#|]/g, '')}`).join('\n')}` : 'Keine ungelesenen Mails.')); }
    return out.join('\n\n');
  }
  return { start, chat: chat1, get mode() { return mode; } };
})();
