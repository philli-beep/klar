// Juno's human voices. They run in this worker, a program of its own that the app only hands text and gets sound back from:
// Piper voices on ONNX Runtime (MIT): Thorsten Müller (CC0) and one woman of the many readers of Multilingual LibriSpeech (CC BY 4.0); eSpeak NG (GPL 3) turns the words into sounds.
importScripts('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.js', 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.js');
const PP = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize', HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/de/de_DE/';
const VOICES = { m: { at: 'thorsten/medium/de_DE-thorsten-medium' }, w: { at: 'mls/medium/de_DE-mls-medium', sid: 205, pace: .9 } }; // sid: which of the model's readers; she was picked by measuring: calm, clear, understood best by a speech recogniser. pace: below 1 talks faster
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/'; ort.env.wasm.numThreads = 1; // more threads would need a specially served page
let session = null, config = null, wasm = null, data = null, loaded = '', run = 0;
async function kept(url, total0, progress, store = true) { // a large file is fetched once and then stays on the device; what comes from the script network is already kept by the browser
  const c = store ? await caches.open('juno-voice').catch(() => null) : null, hit = await c?.match(url); if (hit) return hit.arrayBuffer();
  const r = await fetch(url); if (!r.ok) throw Error('http ' + r.status); const total = +r.headers.get('content-length') || total0, parts = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total)); }
  const b = new Blob(parts); await c?.put(url, new Response(b, { headers: { 'content-length': String(b.size) } })).catch(() => {}); return b.arrayBuffer();
}
async function load(kind) {
  if (loaded === kind) return; loaded = ''; const part = (from, share) => p => postMessage({ type: 'progress', part: from + p * share });
  const at = HF + VOICES[kind].at, model = await kept(at + '.onnx', 70e6, part(0, .7)); config = await (await fetch(at + '.onnx.json')).json();
  data ||= await kept(PP + '.data', 18e6, part(.7, .25), false); wasm ||= await (await fetch(PP + '.wasm')).arrayBuffer(); postMessage({ type: 'progress', part: .97 });
  session?.release?.(); session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }); loaded = kind;
  caches.open('juno-voice').then(c => c.delete(HF + 'kerstin/low/de_DE-kerstin-low.onnx')).catch(() => {}); // the earlier woman's voice, 63 MB nobody needs any more
}
const ids = l => { // every voice numbers its sounds in its own way: each sentence starts with ^ and ends with $, a pause sign follows every sound, a sound the voice never learned is left out
  const M = config.phoneme_id_map, out = []; let open = false;
  for (const p of l) { if (!open) { out.push(...M['^'], ...M['_']); open = true; } if (M[p]) out.push(...M[p], ...M['_']); if ('.!?'.includes(p)) { out.push(...M['$']); open = false; } }
  if (open) out.push(...M['$']); return out;
};
const sounds = text => new Promise((ok, no) => { // text -> the numbers of its sounds
  let out = null, err = '';
  createPiperPhonemize({ print: d => { try { out = ids(JSON.parse(d).phonemes); } catch {} }, printErr: m => { err += m; }, wasmBinary: wasm, getPreloadedPackage: () => data, locateFile: u => PP + (u.endsWith('.wasm') ? '.wasm' : '.data') })
    .then(m => { m.callMain(['-l', config.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']); out ? ok(out) : no(Error(err || 'no sounds')); }).catch(no);
});
async function say(text, v) {
  const ids = await sounds(text), big = a => BigInt64Array.from(a, BigInt), i = config.inference;
  const { output } = await session.run({ input: new ort.Tensor('int64', big(ids), [1, ids.length]), input_lengths: new ort.Tensor('int64', big([ids.length]), [1]), scales: new ort.Tensor('float32', Float32Array.from([i.noise_scale, i.length_scale * (v.pace || 1), i.noise_w]), [3]), ...(config.num_speakers > 1 && { sid: new ort.Tensor('int64', big([v.sid || 0]), [1]) }) });
  const pcm = Float32Array.from(output.data); let peak = 0; for (const x of pcm) peak = Math.max(peak, Math.abs(x)); const g = Math.min(8, .7 / (peak || 1)); for (let n = 0; n < pcm.length; n++) pcm[n] *= g; return pcm; // every voice equally loud, with room left for the echoes added when it plays
}
let chain = Promise.resolve(); // one thing at a time
onmessage = ({ data: m }) => chain = chain.then(async () => {
  try {
    if (m.type === 'drop') return void (run = m.run); // what was asked for before is no longer wanted
    if (m.type === 'load') { await load(m.kind); return postMessage({ type: 'ready', kind: m.kind }); }
    if (m.run < run) return postMessage({ type: 'error', id: m.id, message: 'dropped' });
    if (loaded !== m.kind) throw Error('not loaded'); const pcm = await say(m.text, VOICES[m.kind]); postMessage({ type: 'sound', id: m.id, pcm, rate: config.audio.sample_rate }, [pcm.buffer]);
  } catch (e) { postMessage({ type: 'error', id: m.id, load: m.type === 'load', message: String(e?.message || e) }); }
});
