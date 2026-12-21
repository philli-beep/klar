// Stands in for what Juno gets inside Claude: the same functions, answered by the model on this device.
// <logic2> pure helpers, checked by test2.mjs
function intent(q) {
  const ask = /\b(mach|erstell|bau|schreib|schrieb|gib|brauch|will|möchte|kannst|hilf)/i.test(q) || q.split(/\s+/).length <= 6, why = /^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q);
  if (why || !ask) return 'chat';
  if (/(web-?seite|website|homepage|landing ?page|\bhtml\b|web-?app|taschenrechner|\b(mini)?spiel\b(?!plan))/i.test(q) && !/angebot|text für|ideen|tabelle|\bplan\b/i.test(q)) return 'web';
  if (/(tabel|excel|liste\b|\w*plan\b|kalkulation|budget|einnahmen|ausgaben)/i.test(q)) return 'table';
  return /(angebot|brief\b|e-?mail|konzept|rechnung|bewerbung|flyer|blogbeitrag|artikel)/i.test(q) ? 'text' : 'chat';
}
// amounts of money the person never named are taken out, a small model likes to make them up
const known = src => new Set((src.match(/\d[\d.,]*/g) || []).map(n => n.replace(/[.,]+$/, '').replace(/\.(?=\d{3})/g, '').replace(/,00$/, '')));
// the finished page out of the answer; one that was cut off in the middle of its code is not used
function page(t) { const s = t.replace(/```\w*/g, ''), a = s.search(/<!doctype|<html/i), b = s.toLowerCase().lastIndexOf('</html>'); return a >= 0 && b > a ? s.slice(a, b + 7) : ''; }
function noPrices(t, src) {
  const k = known(src), ok = n => k.has(n.replace(/\.(?=\d{3})/g, '').replace(/,(00|-)$/, ''));
  return t.replace(/(\d[\d.]*(?:,\d+|,-)?)\s?(€|Euro\b|EUR\b)/g, (m, n) => ok(n) ? m : '[Preis] €').replace(/(€|EUR)\s?(\d[\d.]*(?:,\d+)?)/g, (m, c, n) => ok(n) ? m : '[Preis] €');
}
function toTable(head, rows, src) { // Markdown cells -> clean cells, money as numbers, sums as formulas
  const cols = head.map(c => c.replace(/[*_`]/g, '').trim()), k = known(src); let blank = false;
  rows = rows.map(r => cols.map((_, i) => (r[i] ?? '').replace(/[*_`]/g, '').replace(/<br\s*\/?>/g, ' ').trim()));
  cols.forEach((c, i) => {
    const money = /€|eur|preis|kosten|betrag|summe/i.test(c) || rows.some(r => /€/.test(r[i])); if (!money) return;
    if (!/€/.test(c)) cols[i] = c + ' €';
    for (const r of rows) { const n = r[i].replace(/\s?(€|euro|eur)\s?/gi, '').trim(); if (/^\d[\d.,]*$/.test(n)) { if (k.has(n.replace(/\.(?=\d{3})/g, '').replace(/,00$/, ''))) r[i] = n; else r[i] = ''; } if (!r[i] && !/summe|gesamt/i.test(c)) blank = true; }
  });
  cols.forEach((c, i) => { if (/^status$/i.test(c)) for (const r of rows) r[i] ||= 'offen'; });
  const at = re => cols.findIndex(c => re.test(c)), q = at(/menge|anzahl|stück/i), p = at(/preis/i), s = at(/summe|gesamt/i);
  if (q >= 0 && p >= 0 && s >= 0 && new Set([q, p, s]).size === 3) {
    rows = rows.filter(r => !/^(gesamt|summe|total)/i.test(r[0])); const L = i => String.fromCharCode(65 + i);
    rows.forEach((r, i) => r[s] = `=${L(q)}${i + 2}*${L(p)}${i + 2}`);
    const end = cols.map(() => ''); end[0] = 'Gesamt'; if (s) { end[s] = `=SUM(${L(s)}2:${L(s)}${rows.length + 1})`; rows.push(end); }
  }
  return { cols, rows, blank };
}
// a plain calculation is worked out exactly, a small model guesses at numbers
function sum(q) {
  const N = '(\\d+(?:\\.\\d+)?)';
  let s = q.toLowerCase().replace(/^\s*(bitte |und )?(was (ist|sind|macht|ergibt)|wie ?viel (ist|sind|macht|ergibt)|rechne( mir)?( aus)?|berechne)[: ]*/, '').replace(/[=?!\s]+$/, '').replace(/\.(?=\d{3}(?!\d))/g, '').replace(/,(?=\d)/g, '.')
    .replace(/prozent/g, '%').replace(/geteilt durch|durch|÷|:/g, '/').replace(/\bmal\b|×|·|(?<=\d)\s*x\s*(?=\d)/g, '*').replace(/\bplus\b/g, '+').replace(/\bminus\b|–/g, '-').replace(/\bhoch\b/g, '^').trim();
  s = s.replace(new RegExp(`^${N} ?% von ${N}$`), '$1/100*$2').replace(new RegExp(`^${N} ?([+-]) ?${N} ?%$`), '$1*(1$2$3/100)');
  return /^[\d.+\-*/^() ]+$/.test(s) && /\d\s*[*/^+-]\s*[\d(]/.test(s) && !/(^|[^\d.])0\d|\d\.\d*\.|\d\.(?!\d)|\d \d/.test(s) ? s.replace(/ /g, '') : null;
}
// what to look up, or nothing when the question is about the two of them
function topic(q) {
  const s = q.replace(/^\s*((erklär|erkläre|erzähl|erzähle|sag|sage)( mir| uns)?( mal| bitte| einfach)*[: ]*|weißt du,? )/i, m => /erkl|erzähl/i.test(m) ? 'was ' : '').trim();
  if (!/^(wer|was|wann|wo|woher|warum|wieso|weshalb|welche[rsnm]?|wie (hoch|groß|alt|viele?|weit|lang|schnell|heißt|heißen|tief|schwer|funktioniert|entsteht|entstehen))\b/i.test(s) || /(?<!\p{L})(ich|mir|mich|mein\w*|du|dir|dich|dein\w*|wir|uns|unser\w*|kostet|kosten|soll\w*)(?!\p{L})/iu.test(s)) return '';
  const stop = new Set('wer was wann wo woher warum wieso weshalb welche welcher welches welchen wie viel viele ist sind war waren wird wurde werden hat haben gibt es der die das den dem des ein eine einen einer eines im in am an auf aus von vom zu zum zur für über mit und oder eigentlich genau denn einfach heißt heißen bedeutet funktioniert man so'.split(' '));
  return s.replace(/[?!.,:„“"']/g, ' ').split(/\s+/).filter(w => w && !stop.has(w.toLowerCase())).slice(0, 8).join(' ');
}
const SKY = c => c === 0 ? 'klar' : c <= 2 ? 'leicht bewölkt' : c === 3 ? 'bedeckt' : c <= 48 ? 'neblig' : c <= 57 ? 'Nieselregen' : c <= 67 ? 'Regen' : c <= 77 ? 'Schnee' : c <= 82 ? 'Regenschauer' : c <= 86 ? 'Schneeschauer' : 'Gewitter';
// </logic2>
(() => {
  const MB = { big: 1090, small: 665 }, ls = { get: k => { try { return localStorage.getItem('juno.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('juno.' + k) : localStorage.setItem('juno.' + k, v); } catch {} } };
  const phone = matchMedia('(pointer:coarse)').matches;
  if (ls.get('fast') === null) ls.set('fast', phone ? '1' : '0');
  if (phone) ls.set('fast', '1'); // the large model does not fit into a phone
  // the mark is only left behind when the device threw the app out while the model was starting
  const crashed = ls.get('loading'); ls.set('loading', null); if (crashed === 'big') ls.set('fast', '1');
  addEventListener('pagehide', () => ls.set('loading', null));
  let w = null, size = '', jobs = new Map(), seq = 0, booting = null; // booting: the model while it starts, so that nothing is asked of it too early
  const boot = (want, signal, quiet) => booting = setup(want, signal, quiet).finally(() => { booting = null; });
  window.JUNO_WARM = async () => { // a model that is already on the device starts before the first question is sent, without any window
    const want = ls.get('fast') === '1' ? 'small' : 'big'; if (w || booting || !navigator.gpu || ls.get('has2.' + want) !== '1' || await ready.then(r => r && brainOn())) return;
    if (!w && !booting) boot(want, null, true).catch(() => {});
  };
  function setup(want, signal, quiet) { // asks once per model, then shows how far the download is
    return new Promise((ok, no) => {
      const d = document.getElementById('dl'), T = document.getElementById('dlT'), P = document.getElementById('dlP'), go = document.getElementById('dlGo'), x = document.getElementById('dlX'), bar = document.getElementById('dlB'), had = ls.get('has2.' + want) === '1';
      let over = false, lock = null; const end = (f, v) => { if (over) return; over = true; lock?.release(); if (d.open) d.close(); f(v); };
      const quit = () => { w?.terminate(); w = null; size = ''; ls.set('loading', null); end(no, { code: 'setup' }); };
      signal?.addEventListener('abort', () => { if (!over) quit(); }, { once: true }); const show = () => { if (!d.open) d.showModal(); }; // stays out of sight while a stored model starts
      const old = () => { show(); T.textContent = 'Geht auf diesem Gerät nicht'; P.textContent = 'Juno rechnet direkt auf dem Gerät und braucht dafür den Grafikchip. Am iPhone geht das ab iOS 26, am Computer mit einem aktuellen Chrome, Edge oder Safari.'; go.hidden = bar.hidden = true; };
      const start = () => {
        go.hidden = true; bar.hidden = false; bar.value = 0; T.textContent = had ? 'Juno wacht auf' : 'Junos KI wird geladen'; P.textContent = had ? 'Einen Moment.' : 'Lass die App offen.';
        w?.terminate(); jobs.forEach(j => j.no({ code: 'cancelled' })); jobs.clear(); w = new Worker('worker.js?v=2', { type: 'module' }); size = want; navigator.wakeLock?.request('screen').then(l => { if (over) l.release(); else lock = l; }).catch(() => {}); navigator.storage?.persist?.().catch(() => {});
        w.onerror = e => fail(e.message || '');
        const fail = m => { const open = [...jobs.values()]; jobs.clear(); open.forEach(j => j.no({ code: 'upstream_error', message: m })); w?.terminate(); w = null; size = ''; ls.set('loading', null); console.warn(m); if (over) return; if (quiet) return quit(); show(); if (/no-gpu/.test(m)) return old(); T.textContent = 'Das hat nicht geklappt'; P.textContent = /quota/i.test(m) ? `Auf deinem Gerät ist zu wenig Platz. Mach etwa ${MB[want]} MB frei und tipp auf Nochmal.` : /memory|alloc|buffer/i.test(m) ? 'Dein Gerät hat dafür zu wenig Speicher. Stell oben auf „Schnell“ oder schließ andere Apps.' : 'Prüf dein Internet und versuch es nochmal.'; bar.hidden = true; go.hidden = false; go.textContent = 'Nochmal'; };
        w.onmessage = ({ data: m }) => {
          if (m.type === 'progress') { const v = Math.min(99, m.part * 100); bar.value = v; P.textContent = `${Math.floor(v)} % von ${MB[want]} MB. Lass die App offen. Bricht es ab, geht es beim nächsten Mal hier weiter.`; }
          else if (m.type === 'stored') { ls.set('has2.' + want, '1'); ls.set('loading', want); bar.value = 100; T.textContent = 'Juno wacht auf'; P.textContent = 'Die KI ist gespeichert. Das Starten dauert einen Moment.'; }
          else if (m.type === 'ready') { if (quiet) ls.set('loading', null); end(ok); }
          else if (m.type === 'error' && m.load) fail(m.message);
          else { const j = jobs.get(m.id); if (!j) return; if (m.type === 'text') j.on?.(m.text); else { jobs.delete(m.id); ls.set('loading', null); m.type === 'done' ? j.ok(m.text) : j.no({ code: 'upstream_error', message: m.message }); } }
        };
        w.postMessage({ type: 'load', size: want });
      };
      x.onclick = quit; d.oncancel = e => { e.preventDefault(); quit(); }; go.onclick = start;
      if (!navigator.gpu) old();
      else { T.textContent = 'Junos KI laden'; P.textContent = `Einmal ${MB[want]} MB, am besten im WLAN. Danach läuft Juno auf deinem Gerät, kostenlos und ohne Limit.`; go.textContent = 'Laden'; go.hidden = false; bar.hidden = true; if (had) start(); }
      if (!had) show();
    });
  }
  const runNow = (messages, { max = 700, warm = 0, on, signal }) => new Promise((ok, no) => {
    const id = ++seq; if (signal?.aborted) return no({ code: 'cancelled' }); let last = '';
    signal?.addEventListener('abort', () => { w?.postMessage({ type: 'stop' }); clearTimeout(dog); if (jobs.delete(id)) no({ code: 'cancelled', text: last }); }, { once: true });
    // a graphics chip that ran out of memory simply stops answering
    let dog; const watch = () => { clearTimeout(dog); dog = setTimeout(() => { if (!jobs.delete(id)) return; w?.terminate(); w = null; size = ''; no({ code: 'silent', text: last }); }, 12e4); }; watch();
    jobs.set(id, { ok: v => { clearTimeout(dog); ok(v); }, no: e => { clearTimeout(dog); no(e); }, on: t => { watch(); last = t; on?.(t); } }); w.postMessage({ type: 'run', id, messages, max, warm });
  });
  const EX = [{ role: 'user', content: 'Putzplan für zwei Tage mit Uhrzeit und Status' }, { role: 'assistant', content: '| Tag | Uhrzeit | Aufgabe | Wer | Status |\n|---|---|---|---|---|\n| Montag | 09:00 | Küche putzen | | offen |\n| Dienstag | 10:00 | Bad putzen | | offen |' },
    { role: 'user', content: 'Tabelle für Einkauf mit Preisen' }, { role: 'assistant', content: '| Artikel | Menge | Preis € | Summe € |\n|---|---|---|---|\n| Mehl | 2 | | |\n| Milch | 3 | | |' }];
  const json = async (u, signal) => { const r = await fetch(u, { signal: AbortSignal.any ? AbortSignal.any([AbortSignal.timeout(8000), ...(signal ? [signal] : [])]) : signal }); if (!r.ok) throw Error('http ' + r.status); return r.json(); };
  async function wiki(words, signal) {
    const get = async w => Object.values((await json('https://de.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: w, gsrlimit: 3, prop: 'extracts', exintro: 1, explaintext: 1, exlimit: 3, format: 'json', origin: '*' }), signal)).query?.pages || {}).filter(p => p.extract).sort((a, b) => a.index - b.index);
    let l = await get(words); if (!l.length && / /.test(words)) l = await get(words.split(' ').sort((a, b) => b.length - a.length)[0]);
    if (!l.length) l = await get(words.split(' ').map(w => w.length > 4 ? w + '~2' : w).join(' ')); // also finds words that are written wrong
    const key = words.toLowerCase().split(' ').filter(x => x.length > 3).map(x => x.slice(0, 4)); l = l.filter(p => !key.length || key.some(k => (p.title + ' ' + p.extract).toLowerCase().includes(k))); // the search also returns pages that only mention a word far down
    return l.map(p => ({ title: 'Wikipedia: ' + p.title, url: 'https://de.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_')), text: `${p.title}: ${p.extract.slice(0, 1100)}` }));
  }
  // shortcut: Open-Meteo is free for private use only, take their paid plan before Juno earns money
  async function weather(place, signal) {
    const g = (await json('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: place, count: 1, language: 'de' }), signal)).results?.[0]; if (!g) return `Den Ort „${place}“ finde ich nicht.`;
    const f = await json('https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({ latitude: g.latitude, longitude: g.longitude, current: 'temperature_2m,weather_code', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max', timezone: 'auto', forecast_days: 4 }), signal), d = f.daily, n = Math.round;
    return `**${g.name}** (${[g.admin1, g.country].filter(Boolean).join(', ')}): gerade ${n(f.current.temperature_2m)} °C, ${SKY(f.current.weather_code)}.\n\n` + d.time.map((t, i) => `- **${['Heute', 'Morgen'][i] || new Date(t + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long' })}:** ${n(d.temperature_2m_min[i])} bis ${n(d.temperature_2m_max[i])} °C, ${SKY(d.weather_code[i])}, Niederschlag ${d.precipitation_probability_max[i] ?? 0} %`).join('\n');
  }
  window.JUNO_WIKI = wiki;
  // ---- the online brain: the same tools as inside Claude, answered by a large open model behind Juno's own server
  let can = false; const look = async () => { try { if (!window.JUNO_ACC?.inside()) return false; const r = await window.JUNO_AI({ action: 'ready' }); can = r.can === true; return r.ready === true; } catch { return false; } }; // can: this person may type in the key
  let ready = look();
  const brainOn = () => ls.get('brain') === '1';
  const SENT = 'Deine Nachrichten, im Gespräch das, was du sagst, die Datei, um die es geht, dein Gedächtnis und die Namen und Notizen deiner Kunden gehen dafür an den KI-Dienst Groq (USA).';
  async function consent() { // asked once, before anything leaves the device
    if (ls.get('brain') === null) { await new Promise(f => { const d = document.getElementById('cf'); d.addEventListener('close', f, { once: true }); ls.set('brain', '0'); ask('Juno viel schlauer machen?', `Dann beantwortet eine große KI im Internet deine Fragen. ${SENT} Du kannst das jederzeit in den Einstellungen ausschalten.`, () => ls.set('brain', '1'), 'Einschalten'); }); mark(); }
    return brainOn();
  }
  window.JUNO_BRAIN = { use: async () => await ready && consent(), on: async () => await ready && brainOn() };
  // Plain talk and questions go out small: no tools and short rules, about a tenth of a full request. The free plan of the online brain counts every word per minute.
  const TASK = /tabell|excel|spalte|zeile|mail|angebot|kund|aufgab|datei|projekt|internet|google|such|recherch|aktuell|nachricht|rechn|webs(e|a)ite|termin|erinner|speicher|merk dir|notier|schreib|erstell|entw[iu]rf|mach (mir|mal|eine?n?|de[nr]|die|das)|bau|öffne|zeig|sortier|filter|summe|preis|rabatt|marge|umsatz|bericht|plan|liste|übersetz|zusammenfass|fass .* zusammen|code|programm|\d/i;
  const talkRules = about => `Du bist Juno, eine eigene KI in einer App (technisch ein offenes KI-Modell, nicht ChatGPT oder Claude). ${about} Rede wie ein kluger, freundlicher Kollege, per Du, in der Sprache der Person. Man kann mit dir über alles reden: geh auf das ein, was sie erzählt, sag etwas Eigenes dazu, merk dir das Gespräch und stell höchstens eine Rückfrage. Fragt sie, wie es dir geht, antworte kurz und natürlich. Biete nicht von dir aus Hilfe an und frag nicht, wie du helfen kannst. Kein Lob für die Frage, keine leeren Floskeln. Wissensfragen beantwortest du direkt und richtig; was du nicht sicher weißt, sagst du offen. ${window.JUNO_VOICE ? 'Das ist ein gesprochenes Gespräch: ein bis drei kurze Sätze, ohne Listen und Formatierung.' : 'Kurze Frage, kurze Antwort; ein großes Thema bekommt den Platz, den es braucht.'} Braucht die Antwort Junos Werkzeuge (Tabellen, Dateien, E-Mails, Aufgaben, Kunden, Angebote oder aktuelle Infos aus dem Internet), antworte nur mit dem einen Wort WERKZEUG.`;
  async function brain(input, o, lean) { // an answer, or nothing when the model on the device has to do it; lean: short rules for plain talk
    if (!await ready || !await consent()) return null;
    const list = (o.tools || []).filter(t => o.about?.file || t.name !== 'bearbeite_tabelle' || all('file').some(f => f.type === 'table')), used = [], msgs = [{ role: 'system', content: lean || input[0].content }]; let left = lean ? 2500 : 7000; const past = [];
    for (const m of input.slice(1).reverse()) { const t = m.content.slice(0, past.length ? (lean ? 600 : 1500) : 12000); if (past.length && (left -= t.length) < 0) break; past.unshift({ role: m.role, content: t }); } msgs.push(...past);
    try {
      for (let n = 0; n < 7; n++) {
        o.about?.status?.(n ? 'Arbeitet weiter' : 'Denkt nach'); let r;
        const body = { messages: msgs, max: lean ? 900 : undefined, tools: !lean && n < 6 ? list.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } })) : undefined };
        try { r = await window.JUNO_AI(body, o.signal); } catch (e) { if (e.status !== 429 || !e.wait || e.wait > 25) throw e; o.about?.status?.('Wartet kurz'); await new Promise(f => setTimeout(f, e.wait * 1000 + 500)); if (o.signal?.aborted) throw { code: 'cancelled' }; r = await window.JUNO_AI(body, o.signal); }
        const m = r.message; if (!m) throw Error('empty');
        if (lean && /^\W*WERKZEUG\W*$/i.test(m.content || '')) return brain(input, o); // it needs the tools after all
        if (!m.tool_calls?.length) { const text = tidy(String(m.content || '')) || String(m.content || '').trim(); if (!text) throw Error('empty'); o.onText({ text }); return { text, truncated: r.cut === true }; }
        msgs.push({ role: 'assistant', content: m.content || '', tool_calls: m.tool_calls });
        for (const c of m.tool_calls) { let out; try { const t = list.find(x => x.name === c.function.name); if (!t) throw Error('Dieses Werkzeug gibt es nicht.'); out = await t.execute(JSON.parse(c.function.arguments || '{}'), { signal: o.signal }); used.push(c.function.name); } catch (e) { out = { fehler: String(e?.message || e) }; } msgs.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out ?? null).slice(0, 12000) }); }
      }
      throw Error('too many rounds');
    } catch (e) {
      if (o.signal?.aborted || e?.code === 'cancelled') throw { code: 'cancelled' };
      if (used.some(n => !/^(lies|suche)/.test(n))) { const text = 'Das Ergebnis ist gespeichert, aber das Online-Gehirn ist gerade ausgelastet. Schau es dir an und schreib mir in einer Minute, falls noch etwas fehlt.'; o.onText({ text }); return { text, truncated: false }; } // never do the same work twice
      console.warn(e); if (e?.status === 429) toast('Das Online-Gehirn hat gerade Pause. Juno antwortet jetzt auf dem Gerät.'); return null;
    }
  }
  const mark = () => document.getElementById('brainSw')?.setAttribute('aria-checked', brainOn());
  const WHERE = 'Für welchen Ort möchtest du das Wetter?';
  const sample = async (input, o) => {
    const want = o.modelTier === 'complex' ? 'big' : 'small', run = async (m, x) => { if (booting) await booting.catch(() => {}); if (!w || size !== want) await boot(want, x?.signal); return runNow(m, x); }; // working on a table needs no model, so it is only loaded when it is really used
    if (o.signal?.aborted) throw { code: 'cancelled' };
    const said = input.at(-1).content, from = said.length < 300 && !o.about?.file && JunoMail.box() && /mail|nachricht|antwort|beantwort|schreib\w* .*zurück|lies|les |vorlesen/i.test(said) ? byName(JunoMail.mails, said) : null; // "antworte Max, dass …" means the mail in the inbox
    if (from && /\b(lies|les|vorlesen|was (schreibt|will|steht))\b/i.test(said)) { const text = `${from.name || from.from} schreibt, Betreff ${from.subject || 'leer'}:\n\n${from.text.slice(0, 1500).replace(/[*_\[\]`<>#|]/g, '')}`; o.onText({ text }); return { text, truncated: false }; }
    if (from && /antwort|schreib/i.test(said)) input = [...input.slice(0, -1), { role: 'user', content: `Beantworte diese E-Mail von ${from.from}. Das soll in die Antwort: ${said}\n\nDie E-Mail, Betreff „${from.subject}“:\n${from.text.slice(0, 5000)}` }];
    const { file, cust, mem, status } = o.about || {}, past = input.slice(1), raw = past.at(-1).content, q = mend(raw, [...all('cust').map(c => c.title), ...(file?.type === 'table' ? [describe(table(JSON.parse(file.data)))] : [])]), day = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const first = (n => !n || n.includes('@') || n === 'Konto' ? '' : n.split(' ')[0])(document.getElementById('accName')?.textContent || '');
    const about = `Heutiges Datum, nur wenn es gebraucht wird: ${day}.${first ? ` Die Person heißt ${first}.` : ''}${mem ? ` Über die Person: ${mem.slice(-1500)}` : ''}${cust ? ` Es geht um den Kunden ${cust.title}. Notizen: ${cust.info.slice(0, 800) || 'keine'}` : ''}`, src = past.map(m => m.content).join(' ') + (cust?.info || '') + (mem || '') + (file?.data || '');
    const lean = !file && !cust && q.length < 400 && !TASK.test(q) ? talkRules(about) : null, tool = n => o.tools.find(t => t.name === n), who = cust?.title || all('cust').find(k => q.toLowerCase().includes(k.title.toLowerCase()))?.title || (/kund\w*\s+([A-ZÄÖÜ][\wäöüß&.-]+)/.exec(q) || [])[1];
    const kind = file && file.type !== 'svg' && !/^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q) ? (file.type === 'table' ? intent(q) : file.type === 'html' ? 'web' : 'text') : intent(q), end = text => { o.onText({ text }); return { text, truncated: false }; };
    const x = sum(q), n = x && calc({ cols: ['A'], rows: [['=' + x]] })[0][0];
    if (typeof n === 'number') return end(`**${n.toLocaleString('de-DE', { maximumFractionDigits: 6 })}**`);
    if (/^\s*(wie (spät|viel uhr) ist es|wieviel uhr ist es|welcher tag ist heute|welches datum (ist|haben wir)( heute)?|der wievielte ist heute)\b/i.test(q)) return end(`Es ist ${day}, ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr.`);
    const asked = past.at(-2)?.content === WHERE && q.length < 50, w = asked || (/\bwetter\b|regnet es|schneit es|wie (warm|kalt) (ist|wird) es/i.test(q) && !/^\s*(warum|wieso|mach|schreib|erstell)/i.test(q));
    if (w) {
      const place = asked ? q.replace(/^\s*(in|für) /i, '').replace(/[?!.]/g, '').trim() : (/(?:\bin|für)\s+((?!den|die|das|dem|der|meine)\p{L}[\p{L} .-]*?)(?=\s+(?:heute|morgen|übermorgen|gerade|jetzt|am|diese|wird|ist|aus)(?!\p{L})|[?!.,]|$)/iu.exec(q) || [])[1]; if (!place || /^(heute|morgen|übermorgen)$/i.test(place)) return end(WHERE);
      status?.('Schaut nach dem Wetter'); let t; try { t = await weather(place, o.signal); } catch (e) { if (o.signal?.aborted) throw { code: 'cancelled' }; return end('Das Wetter konnte ich gerade nicht laden. Bist du online?'); }
      return { ...end(t), sources: [{ url: 'https://open-meteo.com/', title: 'Wetterdaten: Open-Meteo' }] };
    }
    const post = file?.type === 'table' ? null : await JunoMail.chat(q); if (post) return end(post);
    const many = nextN(q); if (many) { if (!JunoMail.box()) return end('Verbinde zuerst dein Postfach, unter „Einstellungen“ → „E-Mails“.'); setTimeout(() => JunoMail.order(many), 300); return end(`Prüf kurz den Text und schalte es ein, dann bestätige ich die nächsten ${many} Anfragen. Annehmen kann nur du selbst: Ich schreibe, dass die Anfrage eingegangen und in Bearbeitung ist.`); }
    if (!file && q.length < 200 && askInbox(q)) { if (!JunoMail.box()) return end('Dein Postfach ist noch nicht verbunden. Das geht unter „Einstellungen“ → „E-Mails“.'); status?.('Schaut ins Postfach'); await JunoMail.load(); if (JunoMail.error) return end(JunoMail.error); const l = JunoMail.mails.filter(m => !m.auto).slice(0, 8); return end(l.length ? `Die neuesten Mails:\n\n${l.map(m => `- **${m.name || m.from}**${m.seen ? '' : ' (neu)'}: ${m.subject.replace(/[*_\[\]`<>]/g, '') || 'Ohne Betreff'}`).join('\n')}\n\nUnter „E-Mails“ kannst du sie öffnen und beantworten.` : 'Aus den letzten 7 Tagen sind keine Mails da, außer Werbung und automatischen.'); }
    const cmd = await Voice.chat(q); if (cmd) return end(cmd);
    const talk = !(await ready && brainOn()) && smalltalk(q, first); if (talk) return end(talk); // with the online brain a talk is a real one
    const sale = Sales.chat(q, file?.type === 'table'); if (sale) return end(sale);
    const learn = lesson(q); if (learn?.secret) return end('Passwörter und Bankdaten merke ich mir nicht, das wäre nicht sicher.');
    if (learn) { try { await tool('merke_ueber_mich').execute({ angabe: learn.note }); return end('Das habe ich mir gemerkt und denke ab jetzt daran. Unter „Einstellungen“ kannst du alles ansehen und ändern, was ich weiß.'); } catch (e) { return end(e.message); } }
    const fo = fonts(q); if (fo) return end((raw.toLowerCase().includes(fo.word.toLowerCase()) ? '' : `Ich habe „${fo.word}“ verstanden:\n\n`) + (fo.list.length === 1 ? fo.list[0][1] : fo.list.map(([n, t]) => `- **${n}:** ${t}`).join('\n')));
    const of = file ? null : offer(q); if (of?.unclear) return end(`Gilt der Preis bei „${of.unclear}“ pro Stück oder zusammen? Schreib es mit „je“, zum Beispiel „3 Fenster je 80 €“, dann rechne ich das Angebot aus.`);
    if (of) { await tool('speichere_tabelle').execute({ titel: `Angebot ${of.who}`.trim(), kunde: of.who || who, spalten: of.t.cols, zeilen: of.t.rows }); { const k = all('cust').find(c => c.title.toLowerCase() === (of.who || who || '').toLowerCase()); if (k && !/angebot|verhandlung|gewonnen/.test(k.stage)) Sales.setStage(k, 'kontakt', calc(table(of.t)).at(-1)[3]); } return end(`Das Angebot ist fertig: **${show(calc(table(of.t)).at(-1)[3], '€')} €** gesamt${of.vat ? ' mit MwSt' : ', ohne MwSt gerechnet'}. Öffne es und tipp auf „Als E-Mail“, dann prüfst du die Mail und sendest sie selbst.`); }
    const read = f => ({ title: f.title, t: table(JSON.parse(f.data)) }), here = [...new Set((chat()?.msgs || []).flatMap(m => m.f))].map(i => get(i, 'file')).filter(f => f?.type === 'table');
    if (wants.merge(q)) {
      const l = here.length > 1 && (/\bhier\b|diese/i.test(q) || !/alle (meine|dateien|tabellen)|über alles/i.test(q)) ? here : all('file').filter(f => f.type === 'table' && f.title !== 'Große Tabelle'); if (l.length < 2) return end('Dafür brauche ich mindestens zwei Tabellen. Schick sie mir mit der Büroklammer.');
      status?.('Führt die Tabellen zusammen'); const r = mergeTables(l.map(read)); if (JSON.stringify(r.t).length > 380000) return end('Zusammen sind die Tabellen zu groß für Juno. Nimm weniger auf einmal.');
      await tool('speichere_tabelle').execute({ titel: 'Große Tabelle', spalten: r.t.cols, zeilen: r.t.rows }); return end(`Ich habe ${l.length} Tabellen zusammengeführt: ${l.map(f => f.title).join(', ')}. In der Spalte „Quelle“ steht, woher jede Zeile kommt.${r.cut ? ` ${r.cut} Zeilen passten nicht mehr hinein.` : ''}${r.lost ? ` ${r.lost} Spalten passten nicht mehr hinein.` : ''}\n\n${overview('Große Tabelle', r.t)}`);
    }
    const wsum = wants.sum(q), long = q.length > 300;
    if (wsum && !long && (!file || file.type === 'table')) {
      const l = file && !/alles|alle\b/i.test(q) ? [file] : here.length ? here : all('file').filter(f => f.type === 'table').slice(0, 12);
      if (l.length && !await ready.then(r => r && brainOn())) return end(l.map(f => overview(f.title, read(f).t)).join('\n\n'));
    }
    if (file?.type === 'table') { // the attached table: understood by rules and carried out exactly, the model only helps out where it is good enough
      const t = table(JSON.parse(file.data)); let l = wsum ? null : understand(t, q); const change = /sortier|lösch|losch|entfern|raus|weg|setz|spalte|zeile|summe|prozent|%|rechne|ersetz|änder|filter|markier|diagramm|bearbeit|erhöh|senk|trag|füg/i.test(q);
      if (!l?.length) { const b = await brain(input, o, lean); if (b) return b; }
      if (!l && want === 'big' && change) { status?.('Überlegt, was zu tun ist'); l = readSteps(await run(askSteps(t, q), { max: 260, signal: o.signal })); }
      if (l?.length) {
        status?.('Bearbeitet die Tabelle'); await new Promise(f => setTimeout(f, 350)); const r = steps(t, l), out = [];
        for (const a of r.answers) if (a.chart) { try { const c = barChart(t, a.chart); await tool('zeichne_bild').execute({ titel: c.title, svg: c.svg, kunde: who }); out.push(`Hier ist das Diagramm: ${c.title}.`); } catch (e) { out.push(typeof e === 'string' ? e : 'Das Diagramm hat nicht geklappt.'); } } else out.push(a);
        if (r.changed) { const copy = /neue datei|kopie|extra datei/i.test(q); await tool('speichere_tabelle').execute({ titel: copy ? `${file.title} neu`.slice(0, 80) : file.title, ...(!copy && { id: file.id }), spalten: r.t.cols, zeilen: r.t.rows }); out.unshift('Erledigt:\n' + r.said.map(x => '- ' + x[0].toUpperCase() + x.slice(1)).join('\n')); }
        return end([...out, ...r.bad].join('\n\n') || 'Da gab es nichts zu ändern.');
      }
      if (change) return end(`Das habe ich nicht sicher verstanden, deshalb habe ich nichts geändert. Sag es zum Beispiel so:\n- sortier nach ${t.cols.at(-1)}\n- lösch alle mit …\n- neue Spalte Gesamt mit ${t.cols.find(c => /menge|anzahl/i.test(c)) || t.cols[0]} mal ${t.cols.find(euro) || t.cols.at(-1)}\n- Summe unten`);
    }
    if (file?.type !== 'table') { const b = await brain(input, o, lean); if (b) return b; }
    if (wsum && (long || file?.type === 'text')) {
      status?.('Fasst zusammen'); const all = long ? q : file.data, out = await run([{ role: 'system', content: 'Du fasst Texte auf Deutsch zusammen. Zuerst ein Satz mit dem Wichtigsten, dann höchstens fünf kurze Stichpunkte. Nur was im Text steht, Zahlen und Namen genau übernehmen.' }, { role: 'user', content: all.slice(0, 7000) }], { max: 500, on: text => text.trim() && o.onText({ text }), signal: o.signal });
      if (!out.trim()) throw { code: 'empty_completion' }; return end(out.trim() + (all.length > 7000 ? '\n\n*Der Text ist lang, ich habe nur den Anfang gelesen.*' : ''));
    }
    if (file?.type === 'mail' ? !/^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q) : wants.mail(q)) {
      const old = file?.type === 'mail' ? JSON.parse(file.data) : null; status?.('Schreibt die E-Mail');
      const out = noPrices(await run([{ role: 'system', content: `Du schreibst kurze, freundliche Geschäfts-E-Mails auf Deutsch. Erste Zeile „Betreff: …“, dann eine Leerzeile, dann die fertige Nachricht mit Anrede und Gruß. Kommt eine E-Mail eines Kunden vor, schreibst du die Antwort darauf. Sag nichts zu, was die Person nicht gesagt hat. Erfinde keine Preise, Termine oder Namen, schreib dafür [Preis], [Termin]. Unterschreib am Ende genau mit [Dein Name], nie mit dem Namen des Kunden. ${about}` },
        ...(old ? [{ role: 'user', content: 'Zeig die Mail' }, { role: 'assistant', content: `Betreff: ${old.betreff}\n\n${old.text}` }, { role: 'user', content: `Ändere die Mail und gib sie ganz aus: ${q}` }] : [{ role: 'user', content: q.slice(0, 6000) }])], { max: 700, warm: .2, signal: o.signal }), src + (old?.text || ''));
      if (!out.trim()) throw { code: 'empty_completion' }; const m = readMail(out, q); if (old) m.an ||= old.an;
      await tool('entwirf_mail').execute({ ...m, titel: old ? file.title : m.betreff.slice(0, 80), id: old ? file.id : undefined, kunde: who });
      return end('Der Entwurf ist fertig. Prüf ihn und tipp dann auf „Prüfen und senden“. Ich schicke nichts von allein ab.');
    }
    if (kind === 'table') {
      status?.('Baut die Tabelle');
      const out = await run([{ role: 'system', content: `Du erstellst Tabellen und Pläne auf Deutsch. Antworte nur mit einer Markdown-Tabelle. Jede Zeile ist ein eigener Eintrag, mit sinnvollen, verschiedenen Aufgaben. Mach sie vollständig. Erfinde keine Preise und keine Namen, lass solche Zellen leer. ${about}` },
        ...[...EX, { role: 'user', content: q + (/plan/i.test(q) ? '\n\nSpalten: Tag, Uhrzeit, Aufgabe, Wer, Status. Status ist immer „offen“.' + (/woche/i.test(q) ? ' Genau fünf Zeilen: Montag, Dienstag, Mittwoch, Donnerstag, Freitag, jeden Tag eine andere Aufgabe.' : '') : '') }]], { max: 900, signal: o.signal });
      const m = marked.lexer(out, { gfm: true }).find(x => x.type === 'table'); if (!m || !m.rows.length) return end(out || 'Das hat nicht geklappt. Schreib genauer, welche Spalten du brauchst.');
      const t = toTable(m.header.map(c => c.text), m.rows.map(r => r.map(c => c.text)), src);
      await tool('speichere_tabelle').execute({ titel: chatName(q), kunde: who, spalten: t.cols, zeilen: t.rows });
      return end('Die Tabelle ist fertig.' + (t.blank ? ' Preise habe ich leer gelassen, weil du keine genannt hast.' : '') + ' Tipp eine Zelle an, um sie zu ändern.');
    }
    if (kind === 'web') {
      const old = file?.type === 'html' ? file : null; if (old?.data.length > 6000) return end('Die Seite ist zu lang, um sie auf dem Gerät umzubauen. Du kannst sie über „Code“ selbst ändern.');
      status?.(old ? 'Baut die Seite um' : 'Baut die Seite');
      const out = await run([{ role: 'system', content: `Du bist Webentwickler. Gib nur eine vollständige HTML-Datei aus, von <!DOCTYPE html> bis </html>, ohne Erklärung. CSS in <style>, JavaScript in <script>, keine externen Dateien, keine Bilder. Schönes, modernes, helles Design mit viel Abstand und runden Ecken, gut lesbar auf dem Handy. Alles auf Deutsch. Knöpfe müssen funktionieren. Halte den Code kurz. Erfinde keine Preise, Adressen oder Telefonnummern. ${about}` },
        ...(old ? [{ role: 'user', content: 'Zeig den Code' }, { role: 'assistant', content: old.data }, { role: 'user', content: `Ändere die Seite und gib sie ganz aus: ${q}` }] : [{ role: 'user', content: q }])], { max: 2000, signal: o.signal });
      const html = page(out); if (!html) return end('Die Seite ist nicht fertig geworden. Beschreib sie etwas kleiner, zum Beispiel mit zwei oder drei Abschnitten.');
      await tool('speichere_webseite').execute({ titel: old ? old.title : chatName(q), id: old?.id, kunde: who, html });
      return end(`${old ? 'Ich habe die Seite geändert.' : 'Die Seite ist fertig.'} Tipp sie an, um sie auszuprobieren.`);
    }
    if (kind === 'text') {
      status?.('Schreibt den Text');
      const out = noPrices(await run([{ role: 'system', content: `Du schreibst fertige Texte auf Deutsch, freundlich und professionell, mit Überschrift und Absätzen in Markdown. Gib nur den Text aus. Erfinde keine Preise, Adressen oder Namen, schreib dafür [Preis], [Adresse], [Name]. ${about}` },
        ...(file ? [{ role: 'user', content: 'Zeig den Text' }, { role: 'assistant', content: file.data.slice(0, 5000) }, { role: 'user', content: `Ändere diesen Text und gib ihn ganz aus: ${q}` }] : [{ role: 'user', content: q }])], { max: 900, warm: .3, signal: o.signal }), src).trim();
      if (!out) throw { code: 'empty_completion' };
      if (file && file.data.length > 5000) return end(out); // never overwrite a text that was only read in part
      await tool('speichere_text').execute({ titel: file ? file.title : chatName(q), id: file?.id, kunde: who, inhalt: out });
      return end((file ? 'Ich habe den Text geändert.' : 'Der Text ist fertig.') + (/\[/.test(out) ? ' Füll die Stellen in [Klammern] noch aus.' : ''));
    }
    const words = file || cust ? '' : topic(q); let found = [];
    if (words) { status?.('Schlägt nach'); found = await wiki(words, o.signal).catch(() => []); if (o.signal?.aborted) throw { code: 'cancelled' }; }
    const out = await run([{ role: 'system', content: `Du bist Juno, eine eigene KI, die direkt auf dem Gerät läuft.${window.JUNO_VOICE ? ' Das ist ein gesprochenes Gespräch: antworte natürlich wie ein Mensch am Telefon, in ein bis drei kurzen Sätzen, ohne Listen, Überschriften oder Formatierung.' : ''} Antworte in der Sprache der Person. Das Ergebnis zuerst, meist in ein bis drei Sätzen; länger nur, wenn die Person ausdrücklich eine ausführliche Erklärung will. Du bist kompetent, direkt und freundlich, wie ein kluger Kollege, per Du. Man kann mit dir über alles reden, auch über den Alltag: geh auf das ein, was die Person erzählt, sag kurz etwas Eigenes dazu und stell höchstens eine Rückfrage. Biete nicht von dir aus Hilfe an und frag nicht, wie du helfen kannst. Kein Lob für die Frage, keine leeren Floskeln. Bei Aufgaben sagst du klar, was Sache ist und was du empfiehlst. Die Person schreibt oft mit Tippfehlern. Du kennst keine aktuellen Nachrichten und Preise. Wenn du etwas nicht sicher weißt, sag das ehrlich. ${about}${file?.type === 'table' ? ` Die Person hat gerade die Tabelle „${file.title}“ offen. ${describe(table(JSON.parse(file.data))).slice(0, 900)}` : ''}${found.length ? ` Nutze für Fakten nur diese Auszüge aus Wikipedia, wenn sie zur Frage passen. Steht die Antwort nicht darin, sag, dass du es nicht sicher weißt.\n\n${found.map(f => f.text).join('\n\n')}` : ''}` },
      ...past.slice(-5).map((m, i, a) => ({ role: m.role, content: i === a.length - 1 ? q.slice(0, 5000) : m.content.slice(0, 800) }))], { max: window.JUNO_VOICE ? 110 : 450, warm: found.length ? .1 : .4, on: text => { const c = tidy(text); if (c) o.onText({ text: c }); }, signal: o.signal });
    if (!out.trim()) throw { code: 'empty_completion' }; const neat = tidy(out) || out.trim(), whole = window.JUNO_VOICE && !/[.!?]\s*$/.test(neat) && neat.replace(/[^.!?]*$/, '').trim() || neat; // spoken answers never stop in the middle of a sentence
    o.onText({ text: whole }); return { text: whole, truncated: false, sources: found.slice(0, 2) };
  };
  sample.limits = async () => ({ tools: { maxCount: 9 } });
  const downloads = { async save({ filename, data }) {
    const f = new File([data], filename), url = URL.createObjectURL(f);
    if (phone && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; } }
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  } };
  window.claude = { use: async n => ({ sample, downloads, ...window.JUNO_CLOUD })[n] ?? null };
  addEventListener('DOMContentLoaded', () => {
    document.getElementById('q').addEventListener('focus', () => window.JUNO_WARM(), { once: true }); document.getElementById('mic').addEventListener('click', () => window.JUNO_WARM());
    const el = id => document.getElementById(id), show = () => ready.then(r => { el('brainBox').hidden = !r; el('brainNo').hidden = r || can; el('brainKey').hidden = !can; el('brainKeyT').textContent = r ? 'Schlüssel ersetzen' : 'Online-Gehirn einschalten'; el('brainSent').textContent = SENT; mark(); });
    show(); window.JUNO_BRAIN.look = () => { ready = look(); return show(); }; el('brainSw').onclick = () => { ls.set('brain', brainOn() ? '0' : '1'); mark(); };
    el('brainKey').onsubmit = async e => { // the key goes straight to Juno's server and is never shown again
      e.preventDefault(); const f = el('brainK'), k = f.value.trim(), msg = t => { el('brainMsg').textContent = t; }; if (!k) return f.focus(); msg('Prüft den Schlüssel …');
      try { await window.JUNO_AI({ action: 'key', key: k }); f.value = ''; ls.set('brain', '1'); ready = Promise.resolve(true); await show(); msg('Das Online-Gehirn ist an. Juno antwortet jetzt wie eine große KI und hört im Gespräch selbst zu.'); }
      catch (x) { msg(x.code === 'bad_key' ? 'Dieser Schlüssel funktioniert nicht. Kopier ihn bei Groq noch einmal ganz, er beginnt mit gsk_.' : x.code === 'not_yours' ? 'Den Schlüssel hat schon jemand anderes eingetragen.' : 'Das hat gerade nicht geklappt. Versuch es gleich noch einmal.'); }
    };
    const s = document.getElementById('shareBtn'); s.onclick = async () => { try { await navigator.share({ title: 'Juno', url: location.href.split('#')[0] }); } catch (e) { if (e.name !== 'AbortError') copy(location.href.split('#')[0], s.querySelector('.who')); } };
    if (phone) { const b = document.getElementById('mode'); b.onclick = null; b.disabled = true; }
    document.getElementById('attach').onchange = async e => {
      const list = [...e.target.files].slice(0, 5); e.target.value = ''; if (!list.length || ctl) return; say('Liest die Datei …'); const ids = [], notes = [];
      for (const file of list) try {
        const r = await readFile(file), add = (type, title, data) => { if (data.length > 380000) throw 'Die Tabelle ist zu groß für Juno. Teil sie auf.'; ids.push(put({ id: newId(), k: 'file', type, title, cust: chat()?.cust || '', at: 0, data, prev: '' }).id); };
        if (Array.isArray(r)) for (const x of r) { const { cut, ...t } = x.t; add('table', x.title, JSON.stringify(t)); notes.push(`„${x.title}“: ${t.rows.length === 1 ? '1 Zeile' : t.rows.length + ' Zeilen'}, Spalten ${t.cols.slice(0, 8).join(', ')}${t.cols.length > 8 ? ' und mehr' : ''}.${cut ? ` Die Datei hat ${cut} Zeilen, ich nehme die ersten ${t.rows.length}.` : ''}`); }
        else { add('text', r.title, r.text); notes.push(`„${r.title}“ habe ich gelesen.`); }
      } catch (x) { notes.push(`${file.name}: ${typeof x === 'string' ? x : 'Die Datei lässt sich nicht lesen.'}`); }
      say(''); if (!ids.length) return say(notes.join(' '));
      const c = chat() || put({ id: newId(), k: 'chat', title: '', at: 0, cust: '', file: '', msgs: [] }); chatId = c.id; c.title ||= get(ids[0]).title.slice(0, 40); c.file = ids[0]; c.msgs.push({ r: 'me', t: '', f: ids, src: [] }); put(c); go('chat');
      if ($('q').value.trim()) return send(); c.msgs.push({ r: 'ai', t: `Ich habe die Datei gelesen.\n\n${notes.join('\n\n')}\n\nWas soll ich damit machen?`, f: [], src: [] }); put(c); draw(); bottom();
    };
    if (crashed) toast(crashed === 'big' ? 'Das große Modell war zu viel für dein Gerät. Juno nutzt jetzt „Schnell“.' : 'Beim Starten ist Juno zugegangen. Schließ andere Apps und versuch es nochmal, laden musst du nicht neu.');
    navigator.serviceWorker?.register('sw.js').catch(() => {});
  });
})();
