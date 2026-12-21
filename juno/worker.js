// Juno's own model: runs in this worker on the device, nothing that is typed leaves it.
// Phones: the model comes in many small pieces that are stored one by one and go straight to the graphics chip, so memory stays low.
// Computers may also take the larger one, which only exists as a single file.
const PIECES = 'LFM2.5-1.2B-Instruct', BIG = 'onnx-community/LFM3-1.7B-ONNX', BIG_MB = 1090;
let llm = null, gen = null, T = null, stop = null, loaded = 0;

// The browser's own cache refuses a single file this large, so it is written piece by piece into the app's
// private files. A second file marks it as complete; without that mark the next start continues where the last one ended.
const root = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('juno-ki', { create: true });
async function stored(url) {
  const dir = await root(), name = url.replace(/[^\w.-]/g, '_'), big = /\.onnx/.test(url);
  const file = async () => { const f = await (await dir.getFileHandle(name)).getFile(); return new Response(f, { headers: { 'content-length': String(f.size) } }); };
  if (await dir.getFileHandle(name + '.ok').catch(() => null)) return file();
  const out = await (await dir.getFileHandle(name, { create: true })).createSyncAccessHandle();
  try {
    let at = big ? out.getSize() : 0; loaded += at; if (!big) out.truncate(0);
    for (let tries = 0; ;) {
      try {
        const r = await fetch(url, at ? { headers: { Range: `bytes=${at}-` } } : {});
        if (r.status === 404) return undefined;
        if (r.status === 416) { out.truncate(0); loaded -= at; at = 0; throw Error('start over'); }
        if (!r.ok) throw Error('http ' + r.status);
        if (at && r.status !== 206) { out.truncate(0); loaded -= at; at = 0; }
        const end = at + Number(r.headers.get('content-length')), R = r.body.getReader(); let told = 0;
        for (;;) {
          const { done, value } = await R.read(); if (done) break;
          if (out.write(value, { at }) !== value.length) throw Error('quota');
          at += value.length; loaded += value.length; tries = 0;
          if (big && Date.now() - told > 250) { told = Date.now(); postMessage({ type: 'progress', part: loaded / 1e6 / BIG_MB }); }
        }
        if (big && end && at < end) throw Error('cut off');
        break;
      } catch (e) {
        out.flush(); if (/quota/i.test(e?.name + e?.message) || ++tries > 6) throw e;
        await new Promise(f => setTimeout(f, 1500 * tries));
      }
    }
    out.flush();
  } finally { out.close(); }
  const ok = await (await dir.getFileHandle(name + '.ok', { create: true })).createSyncAccessHandle(); ok.close();
  return file();
}
async function loadBig(f16) {
  T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2'); const { env } = T;
  env.useBrowserCache = false; env.allowLocalModels = false; env.useCustomCache = true;
  env.customCache = { match: async key => { const u = String(key?.url || key); return u.startsWith(env.remoteHost) ? stored(u) : undefined; }, put: async () => {} };
  const dtype = f16 ? 'q4f16' : 'q4', base = `${env.remoteHost}${BIG}/resolve/main/`; loaded = 0;
  for (const f of ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', `onnx/model_${dtype}.onnx`, `onnx/model_${dtype}.onnx_data`]) await stored(base + f);
  postMessage({ type: 'stored' }); stop = new T.InterruptableStoppingCriteria();
  gen = await T.pipeline('text-generation', BIG, { device: 'webgpu', dtype });
}
async function loadPieces(f16) {
  const L = await import('https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js'); let waking = false;
  for (let tries = 0; ; tries++) {
    try {
      llm = await L.CreateMLCEngine(`${PIECES}-q4f${f16 ? 16 : 32}_1-MLC`, { logLevel: 'ERROR', initProgressCallback: p => {
        if (/^Fetching/i.test(p.text)) postMessage({ type: 'progress', part: p.progress }); else if (!waking && /^(Loading|Finish)/i.test(p.text)) { waking = true; postMessage({ type: 'stored' }); }
      } }); return;
    } catch (e) { if (waking || tries > 4 || /quota/i.test(e?.name + e?.message)) throw e; await new Promise(f => setTimeout(f, 2000 * (tries + 1))); } // pieces that are already stored are not fetched again
  }
}

onmessage = async ({ data: m }) => {
  if (m.type === 'stop') return llm ? llm.interruptGenerate() : stop?.interrupt();
  try {
    if (m.type === 'load') {
      const ad = await self.navigator.gpu?.requestAdapter().catch(() => null);
      if (!ad) throw Error('no-gpu'); // these models need the graphics chip
      await caches.delete('transformers-cache').catch(() => {}); // what the first version of the app left half stored
      await (m.size === 'big' ? loadBig : loadPieces)(ad.features.has('shader-f16'));
      return postMessage({ type: 'ready' });
    }
    let text = ''; const add = t => { if (t) { text += t; postMessage({ type: 'text', id: m.id, text }); } };
    if (llm) {
      const out = await llm.chat.completions.create({ messages: m.messages, stream: true, max_tokens: m.max, temperature: m.warm, top_p: .9 });
      for await (const c of out) add(c.choices[0]?.delta?.content);
    } else {
      stop.reset(); const streamer = new T.TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: add });
      await gen(m.messages, { max_new_tokens: m.max, do_sample: m.warm > 0, ...(m.warm > 0 && { temperature: m.warm, top_k: 40 }), repetition_penalty: m.warm > 0 ? 1.05 : 1, tokenizer_encode_kwargs: { enable_thinking: false }, streamer, stopping_criteria: stop });
    }
    postMessage({ type: 'done', id: m.id, text });
  } catch (e) { postMessage({ type: 'error', id: m.id, load: m.type === 'load', message: `${e?.name || ''} ${e?.message || e}` }); }
};
