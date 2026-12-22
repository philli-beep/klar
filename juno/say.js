// Juno's human voices. They run in this worker, a program of its own that the app only hands text and gets sound back from:
// One Piper model on ONNX Runtime (MIT) with the readers of Multilingual LibriSpeech (CC BY 4.0), of whom Juno uses one woman and one man; eSpeak NG (GPL 3) turns the words into sounds.
importScripts('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.min.js', 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.js');
const PP = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize', HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/de/de_DE/';
const MODEL = HF + 'mls/medium/de_DE-mls-medium', VOICES = { w: { sid: 69, pace: .82 }, m: { sid: 212, pace: .9 } }; // sid: which of the model's 236 readers; these two were picked by measuring: clear, little noise, understood best by a speech recogniser. pace: below 1 talks faster; much faster than this and words blur
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/'; ort.env.wasm.numThreads = 1; // more threads would need a specially served page
let session = null, config = null, wasm = null, data = null, run = 0;
async function kept(url, total0, progress, store = true) { // a large file is fetched once and then stays on the device; what comes from the script network is already kept by the browser
  const c = store ? await caches.open('juno-voice').catch(() => null) : null, hit = await c?.match(url); if (hit) return hit.arrayBuffer();
  const r = await fetch(url); if (!r.ok) throw Error('http ' + r.status); const total = +r.headers.get('content-length') || total0, parts = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total)); }
  const b = new Blob(parts); await c?.put(url, new Response(b, { headers: { 'content-length': String(b.size) } })).catch(() => {}); return b.arrayBuffer();
}
async function load() {
  if (session) return; const part = (from, share) => p => postMessage({ type: 'progress', part: from + p * share });
  const model = await kept(MODEL + '.onnx', 77e6, part(0, .7)); config = await (await fetch(MODEL + '.onnx.json')).json();
  data ||= await kept(PP + '.data', 18e6, part(.7, .25), false); wasm ||= await (await fetch(PP + '.wasm')).arrayBuffer(); postMessage({ type: 'progress', part: .97 });
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  caches.open('juno-voice').then(async c => { for (const k of await c.keys()) if (k.url !== MODEL + '.onnx') c.delete(k); }).catch(() => {}); // the earlier voices, files nobody needs any more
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
  const { output } = await session.run({ input: new ort.Tensor('int64', big(ids), [1, ids.length]), input_lengths: new ort.Tensor('int64', big([ids.length]), [1]), scales: new ort.Tensor('float32', Float32Array.from([i.noise_scale * .9, i.length_scale * v.pace, i.noise_w * .75]), [3]), ...(config.num_speakers > 1 && { sid: new ort.Tensor('int64', big([v.sid || 0]), [1]) }) });
  const pcm = Float32Array.from(output.data); let peak = 0; for (const x of pcm) peak = Math.max(peak, Math.abs(x)); const g = Math.min(8, .85 / (peak || 1)); for (let n = 0; n < pcm.length; n++) pcm[n] *= g; return pcm; // every voice equally loud
}
let chain = Promise.resolve(); // one thing at a time
onmessage = ({ data: m }) => chain = chain.then(async () => {
  try {
    if (m.type === 'drop') return void (run = m.run); // what was asked for before is no longer wanted
    if (m.type === 'load') { await load(); return postMessage({ type: 'ready' }); }
    if (m.run < run) return postMessage({ type: 'error', id: m.id, message: 'dropped' });
    if (!session) throw Error('not loaded'); const pcm = await say(m.text, VOICES[m.kind] || VOICES.w); postMessage({ type: 'sound', id: m.id, pcm, rate: config.audio.sample_rate }, [pcm.buffer]);
  } catch (e) { postMessage({ type: 'error', id: m.id, load: m.type === 'load', message: String(e?.message || e) }); }
});
