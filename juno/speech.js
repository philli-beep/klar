// Juno's own voices, made on the device, so Juno sounds the same on every phone whatever voices the phone itself has.
// Human: Piper voices, worked out in the worker say.js. Mechanical: SVOX Pico (Apache 2.0, in pico/), the small synthesiser old Android phones spoke with, plus a metal sound added here.
// Juno's own ear is here too: it records what is said without the phone's dictation, so the phone plays no tone each time the microphone goes on or off.
// <logic8> pure, checked by test.mjs
function picoEngine(m, ta, sg) { // the loaded module and the two German voice files -> text => Int16Array at 16 kHz
  const enc = new TextEncoder(), str = s => { const b = enc.encode(s + '\0'), p = m._malloc(b.length); m.HEAPU8.set(b, p); return p; }, cell = () => m._malloc(4), at = p => m.HEAP32[p >> 2];
  const must = (r, what) => { if (r) throw Error(`pico: ${what} (${r})`); }, size = 2500000, sys = cell(); must(m._pico_initialize(m._malloc(size), size, sys), 'start');
  const names = [['/ta.bin', ta], ['/sg.bin', sg]].map(([f, d]) => { m.FS.writeFile(f, d); const res = cell(), name = m._malloc(64); must(m._pico_loadResource(at(sys), str(f), res), 'load'); must(m._pico_getResourceName(at(sys), at(res), name), 'name'); return name; });
  const voice = str('Juno'), eng = cell(); must(m._pico_createVoiceDefinition(at(sys), voice), 'voice'); for (const n of names) must(m._pico_addResourceToVoiceDefinition(at(sys), voice, n), 'add'); must(m._pico_newEngine(at(sys), voice, eng), 'engine');
  const out = m._malloc(16384), got = m._malloc(2), kind = m._malloc(2), put = cell();
  return text => {
    const t = str(text), len = enc.encode(text).length + 1, parts = []; let n = 0;
    try {
      for (let off = 0; off < len;) { // the engine takes the text in pieces and hands back sound in between
        must(m._pico_putTextUtf8(at(eng), t + off, Math.min(len - off, 30000), put), 'text'); off += at(put);
        for (;;) { const r = m._pico_getData(at(eng), out, 16384, got, kind), c = m.HEAP16[got >> 1]; if (c > 0) { parts.push(m.HEAPU8.slice(out, out + c)); n += c; } if (r === 200) break; if (r !== 201) must(r || -1, 'sound'); }
      }
    } finally { m._free(t); }
    const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return new Int16Array(all.buffer, 0, n >> 1);
  };
}
const PICO_SAY = { marge: 'Marsche', margen: 'Marschen', excel: 'Ecksell', update: 'Appdeht', updates: 'Appdehts', team: 'Tihm', meeting: 'Mieting', website: 'Websait', design: 'Disain', outlook: 'Autluck', deal: 'Diel', icloud: 'Eiklaud' }; // words the German voice would read letter by letter, spelled the way they sound
const picoText = t => `<pitch level="70"><speed level="94">${t.replace(/[<>]/g, ' ').replace(/\p{L}+/gu, w => PICO_SAY[w.toLowerCase()] || w)}</speed></pitch>`; // deeper and a touch slower
function metal(pcm) { // the voice swells with a low hum and rings in a very short echo, like the robots of old films
  const n = pcm.length, o = new Float32Array(n + 2400), D = 112; let peak = 0; // 7 ms
  for (let i = 0; i < n; i++) o[i] = pcm[i] / 32768 * (.6 + .4 * Math.sin(2 * Math.PI * 60 * i / 16000));
  for (let i = D; i < o.length; i++) o[i] += o[i - D] * .5;
  for (let i = 0; i < o.length; i++) peak = Math.max(peak, Math.abs(o[i])); if (peak > .9) for (let i = 0; i < o.length; i++) o[i] *= .9 / peak;
  return o;
}
// When did someone start and stop talking? Fed with the loudness of every 40 ms of microphone sound, it answers 'start', 'end', 'fresh' (nothing said for a while, start the tape again) or ''.
// shortcut: the numbers were set with recorded speech in a desktop browser, tune them once they are measured on real phones
function earStep(s, rms, ms = 40) {
  const thr = Math.max(.012, s.floor * 3); s.floor += (rms - s.floor) * (rms < thr ? .05 : .0005); // the room's own noise: followed down fast, up very slowly, so talking does not count as noise
  if (!s.talk) { s.on = rms > thr ? s.on + ms : 0; s.wait += ms; if (s.on >= 120) { s.talk = true; s.quiet = 0; s.long = s.on; return 'start'; } if (s.wait >= 12000) { s.wait = 0; return 'fresh'; } return ''; }
  s.long += ms; s.quiet = rms > thr * .7 ? 0 : s.quiet + ms; return s.quiet >= 650 || s.long >= 25000 ? 'end' : '';
}
// </logic8>
// a touch of room and presence around the human voices, like a voice from a control room; three soft, short echoes and nothing that rings
function voiceRoom(ctx, out) {
  const inp = ctx.createGain(), hp = ctx.createBiquadFilter(), pk = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90; pk.type = 'peaking'; pk.frequency.value = 3000; pk.Q.value = .8; pk.gain.value = 2.5; inp.connect(hp); hp.connect(pk); pk.connect(out);
  for (const [t, g, f] of [[.019, .2, 4200], [.043, .11, 3000], [.071, .06, 2200]]) { const d = ctx.createDelay(.1), lp = ctx.createBiquadFilter(), v = ctx.createGain(); d.delayTime.value = t; lp.type = 'lowpass'; lp.frequency.value = f; v.gain.value = g; pk.connect(d); d.connect(lp); lp.connect(v); v.connect(out); }
  return inp;
}
const Speech = (() => {
  let engine = null, ctx = null, cur = null, meter = null, room = null, w = null, ready = '', loading = '', seq = 0, run = 0, mic = null, tape = null, tick = 0, ears = 0, cutNow = false, said = false, gone = null, floor = .004; const jobs = new Map(), notes = new Set();
  const late = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('too slow')), ms))]);
  const pico = () => engine ||= (async () => {
    const m = await (await import('./pico/svoxpico.js')).default(), bin = async f => { const r = await fetch('pico/' + f); if (!r.ok) throw Error(f); return new Uint8Array(await r.arrayBuffer()); };
    return picoEngine(m, ...await Promise.all([bin('de-DE_ta.bin'), bin('de-DE_gl0_sg.bin')]));
  })().catch(e => { engine = null; throw e; });
  const session = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch {} }; // as 'playback' it also sounds while the phone's ringer is switched off; back to 'auto' before the microphone listens
  function unlock() { // a phone lets sound start only from a tap, so every tap that leads to speaking comes through here
    try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 256; meter.connect(ctx.destination); } } catch {}
  }
  // the human voices: loaded once (about 95 MB), then kept on the device. note gets the part that is loaded, then true or false
  function fetchVoice(kind, note) {
    if (note) notes.add(note); const tell = v => { for (const n of notes) n(v, kind); if (v === true || v === false) notes.clear(); };
    if (ready === kind) return tell(true); if (loading === kind) return;
    try {
      if (!w) { w = new Worker('say.js?v=2'); w.onerror = () => { const k = loading; w.terminate(); w = null; ready = loading = ''; for (const j of jobs.values()) j.no(Error('voice stopped')); jobs.clear(); if (k) tell(false); };
        w.onmessage = ({ data: m }) => { if (m.type === 'progress') return tell(m.part); if (m.type === 'ready') { ready = m.kind; loading = ''; return tell(true); } if (m.load) { loading = ''; return tell(false); } const j = jobs.get(m.id); jobs.delete(m.id); m.type === 'sound' ? j?.ok({ pcm: m.pcm, rate: m.rate }) : j?.no(Error(m.message)); }; }
      ready = ''; loading = kind; w.postMessage({ type: 'load', kind });
    } catch { loading = ''; tell(false); }
  }
  // text -> sound; throws where this device cannot do it, and the caller takes the phone's own voice
  async function make(text, kind) {
    if (kind === 'r') return { pcm: metal((await late(pico(), 9000))(picoText(text))), rate: 16000 }; // shortcut: worked out on the main thread, about a tenth of a second per sentence; move it into a worker if the ball stutters
    if (ready !== kind) throw Error('voice not loaded'); return late(new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no }); w.postMessage({ type: 'say', id, run, kind, text }); }), 30000);
  }
  async function play(sound, plain) { // resolves when it has been heard; plain: without the room around the voice
    if (!ctx) throw Error('no sound'); await late(ctx.resume(), 500).catch(() => {}); if (ctx.state !== 'running') throw Error('sound is blocked');
    const b = ctx.createBuffer(1, sound.pcm.length, sound.rate); b.getChannelData(0).set(sound.pcm); const s = cur = ctx.createBufferSource(); s.buffer = b; s.connect(plain ? meter : room ||= voiceRoom(ctx, meter)); session('playback');
    return new Promise(ok => { s.onended = () => { if (cur === s) cur = null; ok(); }; s.start(); });
  }
  const stop = () => { const s = cur; cur = null; try { s?.stop(); } catch {} if (jobs.size) w?.postMessage({ type: 'drop', run: ++run }); session('auto'); };
  // ---- the ear: resolves with the recording once someone has spoken and stopped, with null when it was shut or nobody spoke for three minutes; note gets the loudness
  async function hear(note) {
    deaf(); unlock(); session('auto'); const my = ++ears, stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (my !== ears) { for (const t of stream.getTracks()) t.stop(); return null; } mic = stream; await late(ctx.resume(), 500).catch(() => {});
    const an = ctx.createAnalyser(), still = ctx.createGain(), buf = new Float32Array(2048), s = { floor, on: 0, wait: 0 }; an.fftSize = 2048; still.gain.value = 0; ctx.createMediaStreamSource(stream).connect(an); an.connect(still); still.connect(ctx.destination); // some browsers only run what leads to the speaker
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t)), roll = () => { const r = tape = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 }), parts = r.parts = []; r.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; r.start(); };
    roll(); cutNow = said = false; let fresh = 0;
    return new Promise(done => {
      gone = () => done(null);
      tick = setInterval(() => {
        an.getFloatTimeDomainData(buf); let e = 0; for (const x of buf) e += x * x; const rms = Math.sqrt(e / buf.length), ev = cutNow ? 'end' : earStep(s, rms); said = !!s.talk; floor = s.floor; note(Math.min(1, rms * 8)); // what was learned about the room's noise is kept for the next turn
        if (ev === 'fresh') { if (++fresh >= 15) return deaf(); try { tape.stop(); } catch {} roll(); } // the silence so far is thrown away
        if (ev === 'end') { const r = tape; clearInterval(tick); gone = null; r.onstop = () => { const b = new Blob(r.parts, { type: (r.mimeType || type || 'audio/mp4').split(';')[0] }); if (my === ears) { ears++; shut(); } done(b.size > 800 ? b : null); }; try { r.stop(); } catch { deaf(); done(null); } }
      }, 40);
    });
  }
  const shut = () => { clearInterval(tick); try { if (tape && tape.state !== 'inactive') tape.stop(); } catch {} tape = null; if (mic) for (const t of mic.getTracks()) t.stop(); mic = null; };
  function deaf() { ears++; shut(); const g = gone; gone = null; g?.(); }
  const loud = () => { if (!cur) return 0; const a = new Uint8Array(meter.fftSize); meter.getByteTimeDomainData(a); let p = 0; for (const x of a) p = Math.max(p, Math.abs(x - 128)); return p / 128; };
  return { unlock, fetch: fetchVoice, has: k => k === 'r' || ready === k, make, play, stop, loud, warm: () => pico().catch(() => {}), hear, deaf, cut: () => said && (cutNow = true), ears: () => !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder }; // cut: a tap while someone talks means that was all, send it
})();
