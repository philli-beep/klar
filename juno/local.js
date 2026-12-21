// Stands in for what Juno gets inside Claude: the same functions, answered by the model on this device.
// <logic2> pure helpers, checked by test2.mjs
function intent(q) {
  const ask = /\b(mach|erstell|bau|schreib|schrieb|gib|brauch|will|möchte|kannst|hilf)/i.test(q) || q.split(/\s+/).length <= 6, why = /^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q);
  if (why || !ask) return 'chat';
  if (/(tabel|excel|liste\b|\w*plan\b|kalkulation|budget|einnahmen|ausgaben)/i.test(q)) return 'table';
  return /(angebot|brief\b|e-?mail|konzept|rechnung|bewerbung|flyer|blogbeitrag|artikel)/i.test(q) ? 'text' : 'chat';
}
// amounts of money the person never named are taken out, a small model likes to make them up
const known = src => new Set((src.match(/\d[\d.,]*/g) || []).map(n => n.replace(/[.,]+$/, '').replace(/\.(?=\d{3})/g, '').replace(/,00$/, '')));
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
// </logic2>
(() => {
  const MB = { big: 1090, small: 665 }, ls = { get: k => { try { return localStorage.getItem('juno.' + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('juno.' + k) : localStorage.setItem('juno.' + k, v); } catch {} } };
  const phone = matchMedia('(pointer:coarse)').matches;
  if (ls.get('fast') === null) ls.set('fast', phone ? '1' : '0');
  if (phone) ls.set('fast', '1'); // the large model does not fit into a phone
  // the mark is only left behind when the device threw the app out while the model was starting
  const crashed = ls.get('loading'); ls.set('loading', null); if (crashed === 'big') ls.set('fast', '1');
  addEventListener('pagehide', () => ls.set('loading', null));
  let w = null, size = '', jobs = new Map(), seq = 0;
  function setup(want) { // asks once per model, then shows how far the download is
    return new Promise((ok, no) => {
      const d = document.getElementById('dl'), T = document.getElementById('dlT'), P = document.getElementById('dlP'), go = document.getElementById('dlGo'), x = document.getElementById('dlX'), bar = document.getElementById('dlB'), had = ls.get('has2.' + want) === '1';
      let over = false, lock = null; const end = (f, v) => { if (over) return; over = true; lock?.release(); if (d.open) d.close(); f(v); };
      const quit = () => { w?.terminate(); w = null; size = ''; ls.set('loading', null); end(no, { code: 'setup' }); };
      const old = () => { T.textContent = 'Geht auf diesem Gerät nicht'; P.textContent = 'Juno rechnet direkt auf dem Gerät und braucht dafür den Grafikchip. Am iPhone geht das ab iOS 26, am Computer mit einem aktuellen Chrome, Edge oder Safari.'; go.hidden = bar.hidden = true; };
      const start = () => {
        go.hidden = true; bar.hidden = false; bar.value = 0; T.textContent = had ? 'Juno wacht auf' : 'Junos KI wird geladen'; P.textContent = had ? 'Einen Moment.' : 'Lass die App offen.';
        w?.terminate(); jobs.forEach(j => j.no({ code: 'cancelled' })); jobs.clear(); w = new Worker('worker.js?v=2', { type: 'module' }); size = want; navigator.wakeLock?.request('screen').then(l => { if (over) l.release(); else lock = l; }).catch(() => {}); navigator.storage?.persist?.().catch(() => {});
        w.onerror = e => fail(e.message || '');
        const fail = m => { const open = [...jobs.values()]; jobs.clear(); open.forEach(j => j.no({ code: 'upstream_error', message: m })); w?.terminate(); w = null; size = ''; ls.set('loading', null); console.warn(m); if (/no-gpu/.test(m)) return old(); T.textContent = 'Das hat nicht geklappt'; P.textContent = /quota/i.test(m) ? `Auf deinem Gerät ist zu wenig Platz. Mach etwa ${MB[want]} MB frei und tipp auf Nochmal.` : /memory|alloc|buffer/i.test(m) ? 'Dein Gerät hat dafür zu wenig Speicher. Stell oben auf „Schnell“ oder schließ andere Apps.' : 'Prüf dein Internet und versuch es nochmal.'; bar.hidden = true; go.hidden = false; go.textContent = 'Nochmal'; };
        w.onmessage = ({ data: m }) => {
          if (m.type === 'progress') { const v = Math.min(99, m.part * 100); bar.value = v; P.textContent = `${Math.floor(v)} % von ${MB[want]} MB. Lass die App offen. Bricht es ab, geht es beim nächsten Mal hier weiter.`; }
          else if (m.type === 'stored') { ls.set('has2.' + want, '1'); ls.set('loading', want); bar.value = 100; T.textContent = 'Juno wacht auf'; P.textContent = 'Die KI ist gespeichert. Das Starten dauert einen Moment.'; }
          else if (m.type === 'ready') end(ok);
          else if (m.type === 'error' && m.load) fail(m.message);
          else { const j = jobs.get(m.id); if (!j) return; if (m.type === 'text') j.on?.(m.text); else { jobs.delete(m.id); ls.set('loading', null); m.type === 'done' ? j.ok(m.text) : j.no({ code: 'upstream_error', message: m.message }); } }
        };
        w.postMessage({ type: 'load', size: want });
      };
      x.onclick = quit; d.oncancel = e => { e.preventDefault(); quit(); }; go.onclick = start;
      if (!navigator.gpu) old();
      else { T.textContent = 'Junos KI laden'; P.textContent = `Einmal ${MB[want]} MB, am besten im WLAN. Danach läuft Juno auf deinem Gerät, kostenlos und ohne Limit.`; go.textContent = 'Laden'; go.hidden = false; bar.hidden = true; if (had) start(); }
      d.showModal();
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
  const sample = async (input, o) => {
    const want = o.modelTier === 'complex' ? 'big' : 'small', run = async (m, x) => { if (!w || size !== want) await setup(want); return runNow(m, x); }; // working on a table needs no model, so it is only loaded when it is really used
    if (o.signal?.aborted) throw { code: 'cancelled' };
    const { file, cust, mem, status } = o.about || {}, past = input.slice(1), q = past.at(-1).content, day = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const about = `Heutiges Datum, nur wenn es gebraucht wird: ${day}.${mem ? ` Über die Person: ${mem.slice(0, 600)}` : ''}${cust ? ` Es geht um den Kunden ${cust.title}. Notizen: ${cust.info.slice(0, 800) || 'keine'}` : ''}`, src = past.map(m => m.content).join(' ') + (cust?.info || '') + (mem || '') + (file?.data || '');
    const tool = n => o.tools.find(t => t.name === n), who = cust?.title || all('cust').find(k => q.toLowerCase().includes(k.title.toLowerCase()))?.title || (/kund\w*\s+([A-ZÄÖÜ][\wäöüß&.-]+)/.exec(q) || [])[1];
    const kind = file && file.type !== 'svg' && !/^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q) ? (file.type === 'table' ? intent(q) : 'text') : intent(q), end = text => { o.onText({ text }); return { text, truncated: false }; };
    if (file?.type === 'table') { // the attached table: understood by rules and carried out exactly, the model only helps out where it is good enough
      const t = table(JSON.parse(file.data)); let l = understand(t, q); const wants = /sortier|lösch|losch|entfern|raus|weg|setz|spalte|zeile|summe|prozent|%|rechne|ersetz|änder|filter|markier|diagramm|bearbeit|erhöh|senk|trag|füg/i.test(q);
      if (!l && want === 'big' && wants) { status?.('Überlegt, was zu tun ist'); l = readSteps(await run(askSteps(t, q), { max: 260, signal: o.signal })); }
      if (l?.length) {
        status?.('Bearbeitet die Tabelle'); await new Promise(f => setTimeout(f, 350)); const r = steps(t, l), out = [];
        for (const a of r.answers) if (a.chart) { try { const c = barChart(t, a.chart); await tool('zeichne_bild').execute({ titel: c.title, svg: c.svg, kunde: who }); out.push(`Hier ist das Diagramm: ${c.title}.`); } catch (e) { out.push(typeof e === 'string' ? e : 'Das Diagramm hat nicht geklappt.'); } } else out.push(a);
        if (r.changed) { const copy = /neue datei|kopie|extra datei/i.test(q); await tool('speichere_tabelle').execute({ titel: copy ? `${file.title} neu`.slice(0, 80) : file.title, ...(!copy && { id: file.id }), spalten: r.t.cols, zeilen: r.t.rows }); out.unshift('Erledigt:\n' + r.said.map(x => '- ' + x[0].toUpperCase() + x.slice(1)).join('\n')); }
        return end([...out, ...r.bad].join('\n\n') || 'Da gab es nichts zu ändern.');
      }
      if (wants) return end(`Das habe ich nicht sicher verstanden, deshalb habe ich nichts geändert. Sag es zum Beispiel so:\n- sortier nach ${t.cols.at(-1)}\n- lösch alle mit …\n- neue Spalte Gesamt mit ${t.cols.find(c => /menge|anzahl/i.test(c)) || t.cols[0]} mal ${t.cols.find(euro) || t.cols.at(-1)}\n- Summe unten`);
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
    if (kind === 'text') {
      status?.('Schreibt den Text');
      const out = noPrices(await run([{ role: 'system', content: `Du schreibst fertige Texte auf Deutsch, freundlich und professionell, mit Überschrift und Absätzen in Markdown. Gib nur den Text aus. Erfinde keine Preise, Adressen oder Namen, schreib dafür [Preis], [Adresse], [Name]. ${about}` },
        ...(file ? [{ role: 'user', content: 'Zeig den Text' }, { role: 'assistant', content: file.data.slice(0, 5000) }, { role: 'user', content: `Ändere diesen Text und gib ihn ganz aus: ${q}` }] : [{ role: 'user', content: q }])], { max: 900, warm: .3, signal: o.signal }), src).trim();
      if (!out) throw { code: 'empty_completion' };
      if (file && file.data.length > 5000) return end(out); // never overwrite a text that was only read in part
      await tool('speichere_text').execute({ titel: file ? file.title : chatName(q), id: file?.id, kunde: who, inhalt: out });
      return end((file ? 'Ich habe den Text geändert.' : 'Der Text ist fertig.') + (/\[/.test(out) ? ' Füll die Stellen in [Klammern] noch aus.' : ''));
    }
    const out = await run([{ role: 'system', content: `Du bist Juno, eine eigene KI, die direkt auf dem Gerät läuft. Antworte in der Sprache der Person, freundlich, klar und kurz, das Wichtigste zuerst. Die Person schreibt oft mit Tippfehlern. Du kennst keine aktuellen Nachrichten und Preise. Wenn du etwas nicht sicher weißt, sag das ehrlich. ${about}${file?.type === 'table' ? ` Die Person hat gerade die Tabelle „${file.title}“ offen. ${describe(table(JSON.parse(file.data))).slice(0, 900)}` : ''}` },
      ...past.slice(-5).map((m, i, a) => ({ role: m.role, content: m.content.slice(0, i === a.length - 1 ? 5000 : 800) }))], { max: 900, warm: .4, on: text => text.trim() && o.onText({ text }), signal: o.signal });
    if (!out.trim()) throw { code: 'empty_completion' }; return { text: out, truncated: false };
  };
  sample.limits = async () => ({ tools: { maxCount: 9 } });
  const downloads = { async save({ filename, data }) {
    const f = new File([data], filename), url = URL.createObjectURL(f);
    if (phone && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; } }
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  } };
  window.claude = { use: async n => ({ sample, downloads, ...window.JUNO_CLOUD })[n] ?? null };
  addEventListener('DOMContentLoaded', () => {
    const s = document.getElementById('shareBtn'); s.onclick = async () => { try { await navigator.share({ title: 'Juno', url: location.href.split('#')[0] }); } catch (e) { if (e.name !== 'AbortError') copy(location.href.split('#')[0], s); } };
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
