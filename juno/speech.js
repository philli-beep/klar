// Juno's own voice and Juno's own ear. The voice is worked out on the device in the worker say.js and played here.
// The ear records what is said without the phone's dictation: the microphone opens once and stays open for the whole talk, so nobody is cut off, the phone plays no tone, and one can talk while Juno talks.
// <logic8> pure, checked by test.mjs
// When did someone start and stop talking? Fed with the loudness of every 40 ms of microphone sound, it answers 'start', 'end', 'fresh' (nothing said for a while, start the tape again) or ''.
// busy: Juno itself is talking or thinking. Then it takes a clearly louder and longer sound to count, so that an echo of Juno's own voice is not taken for a person.
// shortcut: the numbers were set with recorded speech in a desktop browser, tune them once they are measured on real phones
function earStep(s, rms, ms = 40, busy = false) {
  const thr = Math.max(.012, s.floor * 3) * (busy && !s.talk ? 2.5 : 1); s.floor += (rms - s.floor) * (rms < thr ? .05 : .0005); // the room's own noise: followed down fast, up very slowly, so talking does not count as noise
  if (!s.talk) { s.on = rms > thr ? s.on + ms : 0; s.wait += ms; if (s.on >= (busy ? 280 : 120)) { s.talk = true; s.quiet = 0; s.long = s.on; return 'start'; } if (s.wait >= (busy ? 3000 : 12000)) { s.wait = 0; return 'fresh'; } return ''; }
  s.long += ms; s.quiet = rms > thr * .7 ? 0 : s.quiet + ms; return s.quiet >= 650 || s.long >= 25000 ? 'end' : '';
}
// Numbers as German words: the natural voice reads letters well and digits badly, and a price must not be said wrong.
function numWord(n) { // a whole number from 0 up to 999 999 999 999
  const U = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'], T = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const k = x => (x >= 100 ? U[Math.floor(x / 100)] + 'hundert' : '') + (x % 100 < 20 ? (x % 100 ? U[x % 100] : '') : (x % 10 ? U[x % 10] + 'und' : '') + T[Math.floor(x % 100 / 10)]); // below a thousand
  if (n < 1) return 'null'; const big = (x, one, many) => x ? (x === 1 ? 'eine ' + one : k(x) + ' ' + many) + ' ' : '', th = Math.floor(n / 1e3) % 1e3, r = n % 1e3;
  return (big(Math.floor(n / 1e9), 'Milliarde', 'Milliarden') + big(Math.floor(n / 1e6) % 1e3, 'Million', 'Millionen') + (th ? k(th) + 'tausend' : '') + (r ? k(r) + (r % 100 === 1 ? 's' : '') : '')).trim();
}
function numWords(t) { // every number in a text; a long row of digits (a phone or order number) is read digit by digit
  const D = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'], digits = s => [...s].map(d => D[d]).join(' ');
  return t.replace(/(\d{1,2}):(\d{2})(?!\d)/g, (_, h, m) => `${+h} Uhr${+m ? ' ' + +m : ''}`).replace(/\d+(?:,\d+)?/g, (x, i, all) => { const [a, b] = x.split(','); if (a.length > 12 || a.length > 1 && a[0] === '0') return digits(a) + (b ? ' Komma ' + digits(b) : '');
    const w = numWord(+a), one = +a === 1 && !b && /^ ?(Euro|Cent|Prozent|Uhr|Stück|Mal|Kilo|Meter|Liter|Jahr|Tag|Monat)\b/.test(all.slice(i + x.length)); return (one ? 'ein' : w) + (b ? ' Komma ' + digits(b) : ''); });
}
// </logic8>
const Speech = (() => {
  let ctx = null, cur = null, meter = null, w = null, eng = '', why = '', late1 = 0, busy = false, stored = null, ready = '', seq = 0, run = 0, mic = null, tape = null, tick = 0, ears = 0, cutNow = false, said = false, floor = .004; const jobs = new Map(), notes = new Set();
  const late = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('too slow')), ms))]);
  const session = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch {} }; // as 'playback' it also sounds while the phone's ringer is switched off; 'auto' while the microphone is open
  function unlock() { // a phone lets sound start only from a tap, so every tap that leads to speaking comes through here
    try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 256; meter.connect(ctx.destination); } } catch {}
  }
  // A voice is { at: its model, sid, pace, keep: all small models Juno offers } or, for a natural one, { at, st: its style, small: the small voice of the same kind }. It is loaded once and then kept on the device.
  // A natural voice is large. While its files are fetched the small voice already speaks. Where it is slower than speech itself, or the page died the last time it was put into memory, it is not used (why() says which) and the caller keeps the small one.
  const TRY = 'juno.voiceTry', HERE = 'juno.voiceBigHas', drop = () => { clearTimeout(late1); w?.terminate(); w = null; ready = ''; for (const j of jobs.values()) j.no(Error('voice stopped')); jobs.clear(); };
  function load(v, step) { // one worker runs one engine; resolves with whether v is ready to speak
    return new Promise(done => {
      const e = v.st ? 'st' : 'p'; if (ready === v.at) return done(true); if (w && eng !== e) drop(); // the other engine gives its memory back first
      if (v.st && localStorage.getItem(TRY)) { why = 'crash'; return done(false); }
      const fail = y => { why = y; localStorage.removeItem(TRY); drop(); done(false); };
      try {
        if (!w) { eng = e; w = new Worker('say.js?v=6' + (v.st ? '&e=st' : '')); } w.onerror = () => fail('load');
        w.onmessage = ({ data: m }) => {
          if (m.type === 'progress') { if (m.risky) { localStorage.setItem(TRY, '1'); late1 = setTimeout(() => fail('slow'), 120000); } return step(m.part); } // two minutes to get into memory and say a first sentence, or the device is too slow for it
          if (m.type === 'stored') return stored?.(m);
          if (m.type === 'ready') { clearTimeout(late1); localStorage.removeItem(TRY); if (m.rtf > 1) return fail('slow'); ready = m.at; return done(true); }
          if (m.load) return fail('load'); const j = jobs.get(m.id); jobs.delete(m.id); m.type === 'sound' ? j?.ok({ pcm: m.pcm, rate: m.rate }) : j?.no(Error(m.message));
        };
        ready = ''; w.postMessage({ type: 'load', at: v.at, keep: v.keep, style: v.st });
      } catch { fail('load'); }
    });
  }
  const bring = step => new Promise(done => { stored = m => { if (m.done || m.fail) { stored = null; done(!!m.done); } else step(m.part); }; w.postMessage({ type: 'store' }); }); // the running worker fetches the natural voice's files
  function fetchVoice(v, note) { // note gets the part that is loaded, then true or false
    if (note) notes.add(note); const tell = x => { for (const n of notes) n(x); if (x === true || x === false) notes.clear(); };
    if (ready === v.at) return tell(true); if (busy) return; busy = true;
    (async () => {
      if (v.st && !localStorage.getItem(HERE) && await load(v.small, p => tell(p * .1))) {
        if (await bring(p => tell(.1 + p * .8))) localStorage.setItem(HERE, '1');
        while (jobs.size || cur) await new Promise(f => setTimeout(f, 400)); // the natural voice takes over between two sentences, not in one
      }
      const ok = await load(v, p => tell(v.st ? Math.max(.9, p) : p)); busy = false; tell(ok);
    })();
  }
  // text -> sound; throws where this device cannot do it, and the caller takes the phone's own voice
  async function make(text, v) {
    if (ready !== v.at) throw Error('voice not loaded'); return late(new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no }); w.postMessage({ type: 'say', id, run, text: v.st ? numWords(text) : text, at: v.at, sid: v.sid, pace: v.pace, style: v.st }); }), 30000);
  }
  const sample = async url => { unlock(); const b = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()); return play({ pcm: b.getChannelData(0), rate: b.sampleRate }); }; // a recorded sample, through the same way out as Juno's speech: an audio element would break listening on some phones
  async function play(sound) { // resolves when it has been heard
    if (!ctx) throw Error('no sound'); await late(ctx.resume(), 500).catch(() => {}); if (ctx.state !== 'running') throw Error('sound is blocked');
    const b = ctx.createBuffer(1, sound.pcm.length, sound.rate); b.getChannelData(0).set(sound.pcm); const s = cur = ctx.createBufferSource(); s.buffer = b; s.connect(meter); if (!mic) session('playback');
    return new Promise(ok => { s.onended = () => { if (cur === s) cur = null; ok(); }; s.start(); });
  }
  const stop = () => { const s = cur; cur = null; try { s?.stop(); } catch {} if (jobs.size) w?.postMessage({ type: 'drop', run: ++run }); session('auto'); };
  // ---- the ear. on.level(l) gets the loudness, on.start(busy) is called when someone begins to talk, on.said(recording) when they have stopped; on.busy() says whether Juno is talking or thinking right now.
  // Echo cancelling is asked for, so Juno's own voice from the speaker is taken out of what the microphone hears.
  async function listen(on) {
    deaf(); unlock(); session('auto'); const my = ++ears, stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (my !== ears) { for (const t of stream.getTracks()) t.stop(); return; } mic = stream; await late(ctx.resume(), 500).catch(() => {});
    const an = ctx.createAnalyser(), still = ctx.createGain(), buf = new Float32Array(2048), s = { floor, on: 0, wait: 0 }; an.fftSize = 2048; still.gain.value = 0; ctx.createMediaStreamSource(stream).connect(an); an.connect(still); still.connect(ctx.destination); // some browsers only run what leads to the speaker
    const type = ['audio/webm;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t)), roll = () => { const r = tape = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 }), parts = r.parts = []; r.ondataavailable = e => { if (e.data.size) parts.push(e.data); }; r.start(); };
    roll(); cutNow = said = false;
    tick = setInterval(() => {
      an.getFloatTimeDomainData(buf); let e = 0; for (const x of buf) e += x * x; const rms = Math.sqrt(e / buf.length), busy = !!cur || on.busy(), ev = cutNow ? 'end' : earStep(s, rms, 40, busy); cutNow = false; said = !!s.talk; floor = s.floor; on.level(Math.min(1, rms * 8));
      if (ev === 'start') on.start(busy);
      if (ev === 'fresh') { try { tape.stop(); } catch {} roll(); } // the silence so far is thrown away
      if (ev === 'end') { const r = tape; Object.assign(s, { on: 0, wait: 0, talk: false }); said = false; r.onstop = () => { const b = new Blob(r.parts, { type: (r.mimeType || type || 'audio/mp4').split(';')[0] }); if (my === ears && b.size > 800) on.said(b); }; try { r.stop(); } catch {} roll(); } // the next recording runs at once, nothing said in between is lost
    }, 40);
  }
  function deaf() { ears++; clearInterval(tick); try { if (tape && tape.state !== 'inactive') tape.stop(); } catch {} tape = null; if (mic) for (const t of mic.getTracks()) t.stop(); mic = null; said = false; }
  const loud = () => { if (!cur) return 0; const a = new Uint8Array(meter.fftSize); meter.getByteTimeDomainData(a); let p = 0; for (const x of a) p = Math.max(p, Math.abs(x - 128)); return p / 128; };
  return { unlock, fetch: fetchVoice, has: v => ready === v.at, why: () => why, retry: () => localStorage.removeItem(TRY), make, play, sample, stop, loud, listen, deaf, open: () => !!mic, cut: () => said && (cutNow = true), ears: () => !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder }; // cut: a tap while someone talks means that was all, send it
})();
