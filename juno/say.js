// Juno's human voices. They run in this worker, a program of its own that the app only hands text and gets sound back from:
// Two engines, one per worker, on ONNX Runtime (MIT). Which voices there are is written in voice.js, this worker loads the one it is told.
// - the natural voices: Supertonic 3 by Supertone (model under OpenRAIL-M; the steps follow their MIT web example). Large, and fast only on the graphics chip.
// - the small voices: Piper; eSpeak NG (GPL 3) turns the words into sounds.
const ST = /[?&]e=st\b/.test(location.search), ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
importScripts(...(ST ? [ORT + 'ort.webgpu.min.js'] : [ORT + 'ort.wasm.min.js', 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.js']));
const PP = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize', HF = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/de/de_DE/';
const S3 = 'https://huggingface.co/Supertone/supertonic-3/resolve/main/';
ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1; // more threads would need a specially served page
let session = null, config = null, wasm = null, data = null, at = '', run = 0; // at: the voice model that is loaded
async function kept(url, total0, progress, store = true, want = true) { // a large file is fetched once and then stays on the device; what comes from the script network is already kept by the browser. want: hand its content back
  const c = store ? await caches.open('juno-voice').catch(() => null) : null, hit = await c?.match(url); if (hit) return want ? hit.arrayBuffer() : null;
  const r = await fetch(url); if (!r.ok) throw Error('http ' + r.status); const total = +r.headers.get('content-length') || total0, parts = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(1, got / total)); }
  const b = new Blob(parts); await c?.put(url, new Response(b, { headers: { 'content-length': String(b.size) } })).catch(() => {}); return want ? b.arrayBuffer() : null;
}
async function load(want, keep) {
  if (at === want) return; at = ''; const part = (from, share) => p => postMessage({ type: 'progress', part: from + p * share });
  const model = await kept(HF + want + '.onnx', 65e6, part(0, .7)); config = JSON.parse(new TextDecoder().decode(await kept(HF + want + '.onnx.json', 5e3, () => {})));
  data ||= await kept(PP + '.data', 18e6, part(.7, .25), false); wasm ||= await (await fetch(PP + '.wasm')).arrayBuffer(); postMessage({ type: 'progress', part: .97 });
  session?.release?.(); session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] }); at = want;
  caches.open('juno-voice').then(async c => { for (const k of await c.keys()) if (!k.url.startsWith(S3) && !keep.some(v => k.url.startsWith(HF + v + '.onnx'))) c.delete(k); }).catch(() => {}); // voices Juno no longer offers, files nobody needs any more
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
  const pcm = Float32Array.from(output.data); let peak = 0; for (const x of pcm) peak = Math.max(peak, Math.abs(x)); const g = Math.min(8, .85 / (peak || 1)); for (let n = 0; n < pcm.length; n++) pcm[n] *= g; return pcm; // every voice equally loud
}
// ---- the natural voices
const PARTS = [['duration_predictor', 3.7e6], ['text_encoder', 36.4e6], ['vector_estimator', 256.5e6], ['vocoder', 101.4e6]]; let steps = 5; // fewer steps are faster; under four the voice slurs words
let net = null, cfg = null, index = null, rtf = 0; const styles = {}, json = async url => JSON.parse(new TextDecoder().decode(await kept(url, 3e5, () => {})));
async function bring(step) { const all = PARTS.reduce((a, p) => a + p[1], 0); let before = 0; for (const [name, size] of PARTS) { await kept(S3 + 'onnx/' + name + '.onnx', size, p => step((before + p * size) / all), true, false); before += size; } } // the large files onto the device, nothing into memory
async function loadSt(style) {
  if (net) return; await bring(p => postMessage({ type: 'progress', part: p * .9 })); // first everything onto the device ...
  postMessage({ type: 'progress', part: .92, risky: true }); // ... then into memory, one part at a time. shortcut: where the device cannot keep the files they are fetched twice; give them a store of their own if that shows
  const chip = async (b, gpu) => { if (gpu) try { return await ort.InferenceSession.create(b, { executionProviders: ['webgpu'] }); } catch {} return ort.InferenceSession.create(b, { executionProviders: ['wasm'] }); };
  const build = async gpu => { const l = []; for (const [name, size] of PARTS) l.push(await chip(await kept(S3 + 'onnx/' + name + '.onnx', size, () => {}), gpu)); return l; };
  cfg = await json(S3 + 'onnx/tts.json'); index = await json(S3 + 'onnx/unicode_indexer.json'); net = await build(!!navigator.gpu); at = 'supertonic-3';
  const first = await saySt('Guten Tag.', style).catch(() => null); // also warms it up
  if (navigator.gpu && !(first && first.every(Number.isFinite) && first.some(x => Math.abs(x) > .05))) { for (const s of net) s.release?.(); net = await build(false); await saySt('Guten Tag.', style); } // the graphics chip gave nothing usable: the slow, sure way
  const time = async () => { const t = performance.now(), p = await saySt('Guten Tag, wie geht es dir heute?', style); return (performance.now() - t) / 1000 / (p.length / cfg.ae.sample_rate); }; // how long it works per second of speech, timed once it is warm
  steps = 5; rtf = await time(); if (rtf > .9) { steps = 4; rtf = await time(); } // a phone that just misses real time keeps the chosen voice with one step less
}
function plain(text) { // the model reads plain letters; this tidies what it was not trained on
  let t = text.normalize('NFKD').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, '').replace(/[–‑—]/g, '-').replace(/[“”„]/g, '"').replace(/[‘’´`]/g, "'").replace(/[_\[\]|\/#→←*]/g, ' ').replace(/[♥☆♡©\\]/g, '').replace(/@/g, ' at ');
  t = t.replace(/ ([,.!?;:'])/g, '$1').replace(/\s+/g, ' ').trim(); if (!/[.!?;:,'")\]}…»]$/.test(t)) t += '.';
  return '<de>' + t + '</de>';
}
async function saySt(text, style) {
  if (!styles[style]) { const s = await json(S3 + 'voice_styles/' + style + '.json'), t = x => new ort.Tensor('float32', Float32Array.from(x.data.flat(Infinity)), x.dims); styles[style] = { ttl: t(s.style_ttl), dp: t(s.style_dp) }; }
  const [dp, enc, est, voc] = net, s = styles[style], t = plain(text), n = t.length, F = (a, d) => new ort.Tensor('float32', a, d);
  const ids = new ort.Tensor('int64', BigInt64Array.from({ length: n }, (_, i) => { const c = t.codePointAt(i); return BigInt(c < index.length ? index[c] : -1); }), [1, n]), mask = F(new Float32Array(n).fill(1), [1, 1, n]);
  const secs = (await dp.run({ text_ids: ids, style_dp: s.dp, text_mask: mask })).duration.data[0] / 1.05, emb = (await enc.run({ text_ids: ids, style_ttl: s.ttl, text_mask: mask })).text_emb;
  const rate = cfg.ae.sample_rate, chunk = cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor, len = Math.floor((Math.floor(secs * rate) + chunk - 1) / chunk), dim = cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor;
  let x = Float32Array.from({ length: dim * len }, () => Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random())); const lmask = F(new Float32Array(len).fill(1), [1, 1, len]), total = F(Float32Array.of(steps), [1]); // noise that the steps below turn into speech
  for (let step = 0; step < steps; step++) x = Float32Array.from((await est.run({ noisy_latent: F(x, [1, dim, len]), text_emb: emb, style_ttl: s.ttl, latent_mask: lmask, text_mask: mask, current_step: F(Float32Array.of(step), [1]), total_step: total })).denoised_latent.data);
  const pcm = Float32Array.from((await voc.run({ latent: F(x, [1, dim, len]) })).wav_tts.data.subarray(0, Math.floor(secs * rate))); let peak = 0; for (const v of pcm) peak = Math.max(peak, Math.abs(v)); const g = Math.min(8, .85 / (peak || 1)); for (let i = 0; i < pcm.length; i++) pcm[i] *= g; return pcm; // every voice equally loud
}

let chain = Promise.resolve(); // one thing at a time
onmessage = ({ data: m }) => m.type === 'store' ? void bring(p => postMessage({ type: 'stored', part: p })).then(() => postMessage({ type: 'stored', done: true }), () => postMessage({ type: 'stored', fail: true })) : chain = chain.then(async () => { // 'store' runs beside the speaking: the small voice fetches the files of the natural one
  try {
    if (m.type === 'drop') return void (run = m.run); // what was asked for before is no longer wanted
    if (m.type === 'load') { ST ? await loadSt(m.style) : await load(m.at, m.keep || [m.at]); return postMessage({ type: 'ready', at: m.at, rtf }); }
    if (m.run < run) return postMessage({ type: 'error', id: m.id, message: 'dropped' });
    if (at !== m.at) throw Error('not loaded'); const pcm = ST ? await saySt(m.text, m.style) : await say(m.text, m); postMessage({ type: 'sound', id: m.id, pcm, rate: ST ? cfg.ae.sample_rate : config.audio.sample_rate }, [pcm.buffer]);
  } catch (e) { postMessage({ type: 'error', id: m.id, load: m.type === 'load', message: String(e?.message || e) }); }
});
