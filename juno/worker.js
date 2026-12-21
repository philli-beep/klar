// Juno's own model: runs in this worker on the device, nothing that is typed leaves it.
import { pipeline, TextStreamer, InterruptableStoppingCriteria } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const MODELS = { big: 'onnx-community/LFM3-1.7B-ONNX', small: 'LiquidAI/LFM2.5-1.2B-Instruct-ONNX' };
let gen = null; const stop = new InterruptableStoppingCriteria();
onmessage = async ({ data: m }) => {
  if (m.type === 'stop') return stop.interrupt();
  try {
    if (m.type === 'load') {
      const ad = await self.navigator.gpu?.requestAdapter().catch(() => null), files = {};
      if (!ad) throw Error('no-gpu'); // these models need the graphics chip, the plain processor lacks some of their steps
      gen = await pipeline('text-generation', MODELS[m.size], { device: 'webgpu', dtype: ad.features.has('shader-f16') ? 'q4f16' : 'q4',
        progress_callback: p => { if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); postMessage({ type: 'progress', loaded: v.reduce((a, x) => a + x[0], 0) }); } } });
      return postMessage({ type: 'ready' });
    }
    stop.reset(); let text = '';
    const streamer = new TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: t => { text += t; postMessage({ type: 'text', id: m.id, text }); } });
    await gen(m.messages, { max_new_tokens: m.max, do_sample: m.warm > 0, ...(m.warm > 0 && { temperature: m.warm, top_k: 40 }), repetition_penalty: m.warm > 0 ? 1.05 : 1, tokenizer_encode_kwargs: { enable_thinking: false }, streamer, stopping_criteria: stop });
    postMessage({ type: 'done', id: m.id, text });
  } catch (e) { postMessage({ type: 'error', id: m.id, load: m.type === 'load', message: String(e?.message || e) }); }
};
