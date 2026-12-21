// Juno's own voices, made on the device, so Juno sounds the same on every phone whatever voices the phone itself has.
// Human: Piper voices, worked out in the worker say.js. Mechanical: SVOX Pico (Apache 2.0, in pico/), the small synthesiser old Android phones spoke with, plus a metal sound added here.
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
// </logic8>
const Speech = (() => {
  let engine = null, ctx = null, cur = null, meter = null, w = null, ready = '', loading = '', seq = 0, run = 0; const jobs = new Map(), notes = new Set();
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
      if (!w) { w = new Worker('say.js?v=1'); w.onerror = () => { const k = loading; w.terminate(); w = null; ready = loading = ''; for (const j of jobs.values()) j.no(Error('voice stopped')); jobs.clear(); if (k) tell(false); };
        w.onmessage = ({ data: m }) => { if (m.type === 'progress') return tell(m.part); if (m.type === 'ready') { ready = m.kind; loading = ''; return tell(true); } if (m.load) { loading = ''; return tell(false); } const j = jobs.get(m.id); jobs.delete(m.id); m.type === 'sound' ? j?.ok({ pcm: m.pcm, rate: m.rate }) : j?.no(Error(m.message)); }; }
      ready = ''; loading = kind; w.postMessage({ type: 'load', kind });
    } catch { loading = ''; tell(false); }
  }
  // text -> sound; throws where this device cannot do it, and the caller takes the phone's own voice
  async function make(text, kind) {
    if (kind === 'r') return { pcm: metal((await late(pico(), 9000))(picoText(text))), rate: 16000 }; // shortcut: worked out on the main thread, about a tenth of a second per sentence; move it into a worker if the ball stutters
    if (ready !== kind) throw Error('voice not loaded'); return late(new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no }); w.postMessage({ type: 'say', id, run, kind, text }); }), 30000);
  }
  async function play(sound) { // resolves when it has been heard
    if (!ctx) throw Error('no sound'); await late(ctx.resume(), 500).catch(() => {}); if (ctx.state !== 'running') throw Error('sound is blocked');
    const b = ctx.createBuffer(1, sound.pcm.length, sound.rate); b.getChannelData(0).set(sound.pcm); const s = cur = ctx.createBufferSource(); s.buffer = b; s.connect(meter); session('playback');
    return new Promise(ok => { s.onended = () => { if (cur === s) cur = null; ok(); }; s.start(); });
  }
  const stop = () => { const s = cur; cur = null; try { s?.stop(); } catch {} if (jobs.size) w?.postMessage({ type: 'drop', run: ++run }); session('auto'); };
  const loud = () => { if (!cur) return 0; const a = new Uint8Array(meter.fftSize); meter.getByteTimeDomainData(a); let p = 0; for (const x of a) p = Math.max(p, Math.abs(x - 128)); return p / 128; };
  return { unlock, fetch: fetchVoice, has: k => k === 'r' || ready === k, make, play, stop, loud, warm: () => pico().catch(() => {}) };
})();
