// Working on tables: the model only says WHAT should happen, as a short list of steps; this file carries the steps out exactly, on any number of rows.
// <logic3> pure helpers, checked by test3.mjs (uses cell, calc, isF, shift, delRow, colName, show, euro from the app)
const low = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
function findCol(t, name) { // the column that is meant, also with typing mistakes or another ending
  const n = low(name); if (!n) return -1; const L = t.cols.map(low);
  let i = L.indexOf(n); if (i >= 0) return i;
  if (/^[a-z]$/.test(n) && n.charCodeAt(0) - 97 < L.length) return n.charCodeAt(0) - 97;
  i = L.findIndex(c => c && (c.split(' ').includes(n) || n.split(' ').includes(c))); if (i >= 0) return i;
  i = L.findIndex(c => c.length > 2 && n.length > 2 && (c.startsWith(n) || n.startsWith(c) || c.includes(n))); if (i >= 0) return i;
  const far = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let x = 1; x <= a.length; x++) { const q = [x]; for (let y = 1; y <= b.length; y++) q[y] = Math.min(p[y] + 1, q[y - 1] + 1, p[y - 1] + (a[x - 1] !== b[y - 1])); p = q; } return p[b.length]; };
  const d = L.map(c => c ? far(c, n) : 99), m = Math.min(...d); return m <= Math.max(1, Math.floor(n.length / 4)) ? d.indexOf(m) : -1;
}
const dateNum = v => { const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?$/.exec(v); return m ? (m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0) * 1e4 + m[2] * 100 + +m[1] : null; };
const sortKey = v => typeof v === 'number' ? [0, v] : v?.err || v === '' || v == null ? [3, 0] : dateNum(v) != null ? [1, dateNum(v)] : [2, low(v)];
const isTotal = (t, y) => y === t.rows.length - 1 && y > 0 && (t.rows[y].some(v => isF(v) && v.includes(':')) || /^(gesamt|summe|total)\b/i.test(String(t.rows[y][0])));
function test(v, how, want) {
  const w = cell(String(want ?? '').replace(/\s?(€|euro|eur|%)$/i, '')), a = low(v), b = low(want), da = typeof v === 'string' ? dateNum(v) : null, db = typeof w === 'string' ? dateNum(w) : null;
  const [x, y] = da != null && db != null ? [da, db] : [v, w], num = typeof x === 'number' && typeof y === 'number';
  switch (how) {
    case 'groesser': return num && x > y; case 'mindestens': return num && x >= y; case 'kleiner': return num && x < y; case 'hoechstens': return num && x <= y;
    case 'leer': return v === '' || v == null; case 'nicht_leer': return !(v === '' || v == null);
    case 'enthaelt': return !!b && a.includes(b); case 'nicht_gleich': return num ? x !== y : a !== b;
    default: return num ? x === y : a === b;
  }
}
const WORD = { gleich: '=', nicht_gleich: 'nicht', groesser: 'über', mindestens: 'ab', kleiner: 'unter', hoechstens: 'bis', enthaelt: 'enthält', leer: 'leer', nicht_leer: 'nicht leer' };

function steps(t, list) { // -> { t, said: what was done, answers: figures asked for, bad: what could not be done }
  t = { cols: [...t.cols], rows: t.rows.map(r => [...r]) }; const said = [], answers = [], bad = []; let changed = false;
  const col = (n, o) => { const i = findCol(t, n); if (i < 0) throw `Die Spalte „${n || '?'}“ finde ich nicht.`; return i; };
  const body = () => t.rows.map((_, y) => y).filter(y => !isTotal(t, y));
  const where = s => { // the rows a step is about
    if (Array.isArray(s.nr)) return { ys: s.nr.map(n => n - 2).filter(y => y >= 0 && y < t.rows.length), text: ` (${s.nr.length > 1 ? s.nr[0] + ' bis ' + s.nr.at(-1) : 'Nummer ' + s.nr[0]})` };
    if (!s.wo_spalte) return { all: true, ys: body(), text: '' }; const c = col(s.wo_spalte), h = WORD[s.vergleich] ? s.vergleich : 'gleich', v = calc(t);
    return { ys: body().filter(y => test(v[y][c], h, s.wo_wert)), text: ` (${t.cols[c]} ${WORD[h]}${/leer/.test(h) ? '' : ' ' + (s.wo_wert ?? '')})` };
  };
  const drop = ys => { if (!t.rows.some(r => r.some(isF))) { const d = new Set(ys); t.rows = t.rows.filter((_, y) => !d.has(y)); return; } for (const y of [...ys].sort((a, b) => b - a)) t = delRow(t, y); };
  const rows = n => n === 1 ? '1 Zeile' : n + ' Zeilen';
  for (const s of list.slice(0, 12)) try {
    switch (s.tu) {
      case 'sortieren': {
        const c = col(s.spalte), v = calc(t), ys = body(), down = s.richtung === 'ab', k = ys.map(y => [sortKey(v[y][c]), y]);
        k.sort(([a, i], [b, j]) => (a[0] === 3) - (b[0] === 3) || (down ? -1 : 1) * (a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)) || i - j);
        const total = t.rows.filter((_, y) => isTotal(t, y)); // a calculation inside its own row moves along, one that points elsewhere becomes its value
        t.rows = [...k.map(([, y], n) => t.rows[y].map((x, i) => !isF(x) ? x : (x.match(/[A-Z]+\d+/g) || []).every(m => +m.replace(/\D/g, '') === y + 2) ? outside(x, p => p.replace(/([A-Z]+)\d+/g, `$1${n + 2}`)) : v[y][i]?.err ? '' : v[y][i])), ...total];
        said.push(`nach ${t.cols[c]} sortiert, ${down ? 'absteigend' : 'aufsteigend'}`); break;
      }
      case 'zeilen_loeschen': case 'zeilen_behalten': {
        const w = where(s); if (w.all) throw 'Sag mir genauer, welche Zeilen ich meine.'; const ys = s.tu === 'zeilen_loeschen' ? w.ys : body().filter(y => !w.ys.includes(y));
        if (s.tu === 'zeilen_behalten' && !w.ys.length) throw `Keine Zeile passt${w.text}, deshalb habe ich nichts gelöscht.`; if (!ys.length) throw `Keine Zeile passt${w.text}.`;
        drop(ys); said.push(s.tu === 'zeilen_loeschen' ? `${rows(ys.length)} gelöscht${w.text}` : `nur ${rows(w.ys.length)} behalten${w.text}`); break;
      }
      case 'doppelte_loeschen': {
        const c = s.spalte ? col(s.spalte) : -1, v = calc(t), seen = new Set(), ys = body().filter(y => { const k = c < 0 ? JSON.stringify(v[y].map(low)) : low(v[y][c]); if (seen.has(k)) return true; seen.add(k); return false; });
        drop(ys); said.push(ys.length ? `${rows(ys.length)} doppelt gelöscht` : 'keine doppelten Zeilen gefunden'); break;
      }
      case 'setzen': { const w = where(s); let c = findCol(t, s.spalte); if (c < 0) { t.cols.push(String(s.spalte)); t.rows.forEach(r => r.push('')); c = t.cols.length - 1; } if (!w.ys.length) throw `Keine Zeile passt${w.text}.`; for (const y of w.ys) t.rows[y][c] = cell(String(s.wert ?? '').replace(/^(\d[\d.,]*)\s?(€|euro|eur)$/i, '$1')); said.push(`${t.cols[c]} auf „${s.wert ?? ''}“ gesetzt${w.text || ' in allen Zeilen'}`); break; }
      case 'ersetzen': { const c = col(s.spalte), a = String(s.alt ?? ''); if (!a) throw 'Was soll ich ersetzen?'; let n = 0; for (const y of body()) { const x = t.rows[y][c]; if (!isF(x) && low(x).includes(low(a))) { t.rows[y][c] = low(x) === low(a) ? cell(s.wert ?? '') : cell(String(x).split(a).join(s.wert ?? '')); n++; } } said.push(`in ${rows(n)} „${a}“ durch „${s.wert ?? ''}“ ersetzt`); break; }
      case 'rechnen': {
        const w = where(s); let f = String(s.formel ?? '').replace(/×/g, '*').replace(/÷/g, '/').replace(/(\d),(\d)/g, '$1.$2').replace(/^=/, '').replace(/\s+/g, ' ');
        const names = t.cols.map((c, i) => [c, i]).filter(([c]) => c).sort((a, b) => b[0].length - a[0].length);
        f = f.replace(/\[([^\]]+)\]/g, (_, n) => `\u0001${col(n)}\u0002`); for (const [c, i] of names) f = f.replace(new RegExp('(?<![\\p{L}\\d])' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\d])', 'giu'), `\u0001${i}\u0002`);
        if (/[^\d\s+\-*/().%^,\u0001\u0002]/.test(f.replace(/\b(ROUND|RUNDEN)\b/gi, '')) || !/[\d\u0001]/.test(f)) throw 'Diese Rechnung verstehe ich nicht.';
        let c = findCol(t, s.spalte); const isNew = c < 0, self = !isNew && f.includes(`\u0001${c}\u0002`), v = calc(t);
        if (isNew) { t.cols.push(String(s.spalte || 'Ergebnis')); t.rows.forEach(r => r.push('')); c = t.cols.length - 1; if (!euro(t.cols[c]) && names.some(([n, i]) => euro(n) && f.includes(`\u0001${i}\u0002`)) && !/%|prozent|anteil|menge/i.test(t.cols[c])) t.cols[c] += ' €'; }
        const at = y => '=' + tidyF(f.replace(/ /g, '').replace(/\u0001(\d+)\u0002/g, (_, i) => colName(+i) + (y + 2)));
        if (self) { // a column that is calculated from itself gets values, everything else stays a living formula
          const L = colName(t.cols.length), r = calc({ cols: [...t.cols, L], rows: t.rows.map((x, y) => [...x.map((_, i) => v[y][i]?.err ? '' : v[y][i]), at(y)]) });
          for (const y of w.ys) { const n = r[y].at(-1); if (typeof n === 'number' && t.rows[y][c] !== '') t.rows[y][c] = Math.round(n * 100) / 100; }
        } else for (const y of w.ys) t.rows[y][c] = at(y);
        if (calc(t).some((r, y) => w.ys.includes(y) && r[c]?.err)) bad.push(`In „${t.cols[c]}“ klappt die Rechnung nicht überall, weil dort Text statt Zahlen steht.`);
        said.push(`${t.cols[c]} berechnet: ${String(s.formel).replace(/[[\]]/g, '')}${w.text}`); break;
      }
      case 'summe': {
        let y = t.rows.findIndex((_, k) => isTotal(t, k)); const v = calc(t), nums = t.cols.map((_, i) => i).filter(i => body().some(k => typeof v[k][i] === 'number') && body().every(k => typeof v[k][i] === 'number' || v[k][i] === '')), pick = s.spalte ? [col(s.spalte)] : nums.filter(i => !/^(einzel|stück|stueck|vk)?-?preis|nr|nummer|jahr|plz|id$|telefon|%$|prozent$/i.test(t.cols[i])); if (!pick.length) throw 'Ich finde keine Zahlen zum Zusammenrechnen.';
        if (y < 0) { t.rows.push(t.cols.map(() => '')); y = t.rows.length - 1; if (!pick.includes(0)) t.rows[y][0] = 'Gesamt'; } for (const c of pick) t.rows[y][c] = `=SUM(${colName(c)}2:${colName(c)}${y + 1})`;
        said.push(`Summe unten für ${pick.map(c => t.cols[c]).join(', ')}`); break;
      }
      case 'spalte_neu': if (findCol(t, s.spalte) >= 0 && low(t.cols[findCol(t, s.spalte)]) === low(s.spalte)) throw `Die Spalte „${s.spalte}“ gibt es schon.`; t.cols.push(String(s.spalte || 'Neu')); t.rows.forEach((r, y) => r.push(isTotal(t, y) ? '' : cell(s.wert ?? ''))); said.push(`Spalte ${t.cols.at(-1)} angelegt`); break;
      case 'spalte_loeschen': { const c = col(s.spalte); if (t.cols.length < 2) throw 'Die letzte Spalte lösche ich nicht.'; const v = calc(t), n = t.cols[c], L = colName(c), sh = f => outside(f, p => p.replace(/([A-Z]{1,2})(\d+)/g, (m, a, b) => { const i = [...a].reduce((x, ch) => x * 26 + ch.charCodeAt(0) - 64, 0) - 1; return i > c ? colName(i - 1) + b : m; }));
        t = { cols: t.cols.filter((_, i) => i !== c), rows: t.rows.map((r, y) => r.map((x, i) => !isF(x) ? x : new RegExp(`(?<![A-Z])${L}\\d`).test(x) ? (v[y][i]?.err ? '' : v[y][i]) : sh(x)).filter((_, i) => i !== c)) }; said.push(`Spalte ${n} gelöscht`); break; }
      case 'spalte_umbenennen': { const c = col(s.spalte), n = t.cols[c]; if (!s.neu) throw 'Wie soll die Spalte heißen?'; t.cols[c] = String(s.neu).slice(0, 80); said.push(`Spalte ${n} heißt jetzt ${t.cols[c]}`); break; }
      case 'zeile_neu': {
        const w = s.werte && typeof s.werte === 'object' ? s.werte : {}, r = t.cols.map(() => ''); for (const [n, x] of Object.entries(w)) { const c = findCol(t, n); if (c >= 0) r[c] = cell(String(x ?? '').replace(/^(\d[\d.,]*)\s?(€|euro|eur)$/i, '$1')); } if (r.every(x => x === '')) throw 'Was soll in die neue Zeile?';
        const y0 = t.rows.length; t = addRow(t); const y = t.rows.length > 1 && isTotal(t, t.rows.length - 1) ? t.rows.length - 2 : y0; t.rows[y] = t.rows[y].map((x, i) => r[i] !== '' ? r[i] : x); said.push(`neue Zeile: ${r.filter(x => x !== '').join(', ')}`); break;
      }
      case 'antwort': {
        if (s.formel) { const h = steps(t, [{ tu: 'rechnen', spalte: s.spalte, formel: s.formel }]); if (h.bad.length) throw h.bad[0]; const { formel, ...rest } = s, r = steps(h.t, [{ ...rest, spalte: h.t.cols.at(-1) }]); answers.push(...r.answers); bad.push(...r.bad); continue; }
        const w = where(s), v = calc(t), c = s.spalte ? col(s.spalte) : -1, art = ['summe', 'schnitt', 'min', 'max', 'anzahl', 'verschieden'].includes(s.art) ? s.art : 'summe', g = s.je ? col(s.je) : -1; if (c < 0 && art !== 'anzahl') throw 'Von welcher Spalte?';
        const f = ys => { const n = ys.map(y => c < 0 ? 1 : v[y][c]).filter(x => typeof x === 'number'); return art === 'verschieden' ? new Set(ys.map(y => low(show(v[y][c], ''))).filter(Boolean)).size : art === 'anzahl' ? ys.length : !n.length ? null : art === 'summe' ? n.reduce((a, b) => a + b, 0) : art === 'schnitt' ? n.reduce((a, b) => a + b, 0) / n.length : art === 'min' ? Math.min(...n) : Math.max(...n); };
        const name = { summe: 'Summe', schnitt: 'Durchschnitt', min: 'Kleinster Wert', max: 'Größter Wert', anzahl: 'Anzahl', verschieden: 'Verschiedene' }[art], money = c >= 0 && euro(t.cols[c]), out = x => x == null ? 'keine Zahlen' : show(x, money && art !== 'anzahl' ? '€' : '') + (money && art !== 'anzahl' ? ' €' : ''), head = `${name}${c < 0 || art === 'anzahl' ? '' : ' ' + t.cols[c].replace(/\s*€/, '')}`.replace('Summe Summe', 'Summe') + w.text;
        if (g >= 0) { const m = new Map(); for (const y of w.ys) { const k = show(v[y][g], ''); m.set(k, [...(m.get(k) || []), y]); } const l = [...m].map(([k, ys]) => [k, f(ys)]).sort((a, b) => (b[1] ?? -1e99) - (a[1] ?? -1e99)); answers.push(`**${head} je ${t.cols[g]}:**\n` + l.slice(0, 15).map(([k, x]) => `- ${k || 'ohne Angabe'}: ${out(x)}`).join('\n') + (l.length > 15 ? `\n- und ${l.length - 15} weitere` : '')); }
        else { const x = f(w.ys), y = /min|max/.test(art) ? w.ys.find(k => v[k][c] === x) : -1; answers.push(`**${head}:** ${out(x)}` + (y >= 0 ? ` (${v[y].filter((z, i) => i !== c && typeof z === 'string' && z).slice(0, 2).join(', ')})` : '')); }
        continue;
      }
      case 'erste': { const n = Math.max(1, Math.min(1000, +s.n || 5)), ys = body(); if (ys.length > n) drop(ys.slice(n)); said.push(`die ersten ${n} behalten`); break; }
      case 'leeren': { const c = col(s.spalte); for (const y of body()) t.rows[y][c] = ''; said.push(`Spalte ${t.cols[c]} geleert`); break; }
      case 'diagramm': answers.push({ chart: s }); continue;
      default: throw 'Das kann ich mit Tabellen noch nicht.';
    }
    changed = true;
  } catch (e) { if (typeof e !== 'string') throw e; bad.push(e); }
  return { t, said, answers, bad, changed };
}
// ---- understanding everyday German about a table. It knows the columns and what stands in them, so nothing has to be named exactly.
const NUM = '(\\d[\\d.]*(?:,\\d+)?)', numOf = x => String(x).replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
function understand(t, q) { // -> list of steps, or null when it is not clear what is meant
  const v = calc(t), text = q.replace(/\s+/g, ' ').trim(), N = s => ' ' + s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/[?!"„“”']+|:(?!\d)/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const C = t.cols.map((c, i) => ({ c, i, n: low(c.replace(/€/g, '')) })), kinds = C.map(({ i }) => { const x = v.map(r => r[i]).filter(y => y !== '' && !y?.err); const k = f => x.length && x.filter(f).length / x.length > .6; return k(y => typeof y === 'number') ? 'num' : k(y => dateNum(y) != null) ? 'date' : 'text'; });
  const by = re => C.find(x => re.test(x.n)), price = by(/^(einzel|stuck|vk|verkaufs)?preis/) || by(/preis|kosten|betrag/) || C.find(x => euro(x.c)), qty = by(/menge|anzahl|stuck|bestand/), sum = by(/gesamt|summe|betrag|umsatz|netto/), date = C.find(x => kinds[x.i] === 'date') || by(/datum|termin|frist/);
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), END = '(?:e|en|er|es|em|n|s)?';
  const colsIn = s => { // named columns, in the order they are named
    const out = []; let r = N(s); for (const x of [...C].sort((a, b) => b.n.length - a.n.length)) { if (!x.n) continue; const m = new RegExp(` ${esc(x.n)}${END}(?= |,|\\.|$)`).exec(r); if (m) { out.push([m.index, x]); r = r.slice(0, m.index) + ' '.repeat(m[0].length) + r.slice(m.index + m[0].length); } }
    for (const m of r.matchAll(/ ([a-z]{4,})(?= |,|$)/g)) if (!out.some(([, x]) => x.n === m[1]) && !/^(spalte|spalten|zeile|zeilen|tabelle|datei|alle|alles|euro|prozent|unten|oben|neue|nach|wert|nicht|oder|dann|bitte|losch|losche|loschen|mach|mache|setz|setze|summe|sortier|sortiere|liste|unter|uber|mehr|weniger|hoher|gesamt)$/.test(m[1])) { const i = findCol({ cols: C.map(x => x.n) }, m[1]); if (i >= 0 && C[i].n.length > 3 && !out.some(([, x]) => x.i === i)) out.push([m.index, C[i]]); }
    return out.sort((a, b) => a[0] - b[0]).map(x => x[1]);
  };
  const vals = []; for (const { i } of C) if (kinds[i] === 'text') for (const x of new Set(v.map(r => r[i]).filter(y => typeof y === 'string' && y && y.length < 60))) vals.push({ i, x, n: low(x) }); vals.sort((a, b) => b.n.length - a.n.length);
  const valsIn = (s, skip = []) => { let r = ' ' + low(s) + ' '; const out = []; for (const w of vals) { if (w.n.length < 2 || skip.includes(w.n)) continue; const m = new RegExp(` ${esc(w.n)}${w.n.length > 3 ? END : ''}(?= )`).exec(r); if (m) { out.push({ ...w, at: m.index }); r = r.slice(0, m.index) + ' '.repeat(m[0].length) + r.slice(m.index + m[0].length); } } return out.sort((a, b) => a.at - b.at); };
  const cond = s => { // which rows are meant
    const n = N(s), named = colsIn(s).filter(x => kinds[x.i] !== 'text'); let m;
    if ((m = / (?:zeilen?|nummer|nr) (\d+)(?: ?(?:bis|-) ?(\d+))?/.exec(n))) { const a = +m[1], b = +(m[2] || a); return { nr: Array.from({ length: Math.min(3000, b - a + 1) }, (_, k) => a + k) }; }
    if ((m = / (vor|nach|seit|ab|bis|am|vom) (?:dem )?(\d{1,2}\.\d{1,2}\.(?:\d{2,4})?)/.exec(n)) && date) return { wo_spalte: date.c, vergleich: { vor: 'kleiner', nach: 'groesser', seit: 'mindestens', ab: 'mindestens', bis: 'hoechstens', am: 'gleich', vom: 'gleich' }[m[1]], wo_wert: m[2] };
    const cmp = [['kleiner', 'unter|weniger als|kleiner als|billiger als|gunstiger als|niedriger als|<'], ['groesser', 'uber|mehr als|grosser als|teurer als|hoher als|>'], ['mindestens', 'ab|mindestens|von mindestens'], ['hoechstens', 'bis|bis zu|hochstens|maximal']];
    for (const [k, w] of cmp) if ((m = new RegExp(` (?:${w}) ${NUM}(?! ?(?:%|prozent))`).exec(n))) { const c = named.find(x => kinds[x.i] === 'num') || (/kost|teur|billig|gunstig|euro|€|preis/.test(n) ? price : null) || (/stuck|menge|anzahl/.test(n) ? qty : null) || C.filter(x => kinds[x.i] === 'num').find((_, __, l) => l.length === 1) || price; if (c) return { wo_spalte: c.c, vergleich: k, wo_wert: m[1] }; }
    const all = colsIn(s); if (/ (leer|leere|leeren|fehlt|fehlen) | ohne | kein(e|en)? /.test(n) && all.length) { const o = / ohne | kein(e|en)? /.exec(n), c = o ? colsIn(n.slice(o.index + o[0].length))[0] || all.at(-1) : all.at(-1); return { wo_spalte: c.c, vergleich: 'leer' }; }
    const w = valsIn(s); if (w.length) return { wo_spalte: t.cols[w[0].i], vergleich: / (nicht|ausser|kein|keine|keinen) /.test(n) && !/ (nicht mehr|losch)/.test(n) ? 'nicht_gleich' : 'gleich', wo_wert: w[0].x };
    if ((m = / (?:mit|gleich|=|ist|sind|hat) /.exec(n)) && named.length) { const x = new RegExp(` ${NUM} `).exec(n); if (x) return { wo_spalte: named[0].c, vergleich: 'gleich', wo_wert: x[1] }; }
    return null;
  };
  const expr = s => { // "menge mal preis" -> formula
    let r = N(s), n = 0; const parts = []; for (const x of [...C].sort((a, b) => b.n.length - a.n.length)) if (x.n) r = r.replace(new RegExp(` ${esc(x.n)}${END}(?= |$|[*+/-])`, 'g'), () => { n++; parts.push(x); return ` [${x.c}] `; });
    if (!n) return null; const nm = n; r = r.replace(/ mal | multipliziert mit | x /g, ' * ').replace(/ geteilt durch | dividiert durch | durch /g, ' / ').replace(/ plus | und /g, ' + ').replace(/ minus | abzuglich | weniger /g, ' - ');
    const m = new RegExp(`(?:\\[[^\\]]+\\]|\\(|${NUM}%?)(?:\\s*[*+/()-]\\s*(?:\\[[^\\]]+\\]|\\(|\\)|${NUM}%?))+`).exec(r); return m && /\[/.test(m[0]) && /[*+/-]/.test(m[0]) ? { f: m[0].trim(), cols: parts.slice(0, nm) } : null;
  };
  const worth = () => sum && !/anzahl/.test(sum.n) ? `[${sum.c}]` : qty && price ? `[${qty.c}] * [${price.c}]` : price ? `[${price.c}]` : null;
  const free = (s, re) => { const m = re.exec(s); return m ? m[1].replace(/[„“"'.!?]/g, '').replace(/\s+(bitte|dann|mal|dazu|hinzu|ein|an|rein)$/i, '').trim() : ''; };
  const one = s0 => {
    const s = s0.replace(/[?!.\s]+$/, '');
    const n = N(s), named = colsIn(s), ask = !/^ (kannst|konntest|wurdest|kann) /.test(n) && (/\?/.test(s0) || /^ (wie ?viel|wieviel|was |welche|wer |wo |wann |gib mir die (summe|anzahl)|sag|berechne (mir )?(die|den) (summe|durchschnitt|schnitt)|durchschnitt|anzahl )/.test(n) || (/^ (die )?summe /.test(n) && named.length > 0 && !/ (unten|darunter|drunter|zeile|spalte) /.test(n))), del = / (losch|entfern|streich|schmeiss|raus|weg|werf|nimm)/.test(n) && !/ hinweg/.test(n); let m;
    const num1 = named.find(x => kinds[x.i] === 'num'), je = (m = / (?:pro|je|nach|fur jeden|fur jede|fur jedes) ([a-z]+)/.exec(n)) && colsIn(m[1])[0];
    if (/diagramm|chart|grafik|schaubild|balken/.test(n)) { const g = je || named.find(x => kinds[x.i] !== 'num') || C.find(x => kinds[x.i] === 'text'), y = named.find(x => kinds[x.i] === 'num'), w = worth(); return g ? { tu: 'diagramm', je: g.c, ...(y ? { spalte: y.c } : w ? { spalte: 'Umsatz €', formel: w } : { art: 'anzahl' }) } : null; }
    if (/doppel|duplikat|mehrfach/.test(n)) return { tu: 'doppelte_loeschen', ...(named[0] && { spalte: named[0].c }) };
    if ((m = / (?:die |nur die |zeig mir die |behalte die )?(?:top|besten|ersten|obersten) (\d+)| (?:die )?(\d+) (?:teuersten|billigsten|gunstigsten|grossten|kleinsten|hochsten|besten|neuesten|altesten)/.exec(n)) && !ask) { const c = named[0] || (/neu|alt/.test(n) ? date : /teuer|billig|gunstig/.test(n) ? price : price || num1); return [...(/ ersten | obersten /.test(n) ? [] : c ? [{ tu: 'sortieren', spalte: c.c, richtung: /billig|gunstig|kleinst|altest/.test(n) ? 'auf' : 'ab' }] : []), { tu: 'erste', n: +(m[1] || m[2]) }]; }
    if (/ (sort|sotier|soriter|srotier)|ordne |anordn|alphabet/.test(n) || (/ (oben|zuerst|unten|zuletzt) /.test(n) && /teuerst|billigst|grosst|kleinst|hochst|neuest|altest|gunstigst|meist/.test(n) && !ask)) {
      const c = named[0] || (/teuer|billig|gunstig|preis/.test(n) ? price : /neuest|altest|datum|zeit/.test(n) ? date : /meist|menge|anzahl/.test(n) ? qty : /alphabet|name/.test(n) ? C.find(x => kinds[x.i] === 'text') : null); if (!c) return null;
      let down = /absteig|grosst|hochst|teuerst|meist|neuest|runter|z bis a| z a |gross nach klein/.test(n); if (/ (unten|zuletzt|am ende) /.test(n) && /teuerst|billigst|grosst|kleinst|hochst|neuest|altest|meist/.test(n)) down = !down; return { tu: 'sortieren', spalte: c.c, richtung: down ? 'ab' : 'auf' };
    }
    if ((m = /(?:nenn|benenn?e?|umbenenn\w*)\s+(?:mir\s+)?(?:bitte\s+)?(?:die\s+)?(?:spalte\s+)?(.+?)\s+(?:um\s+)?(?:in|zu|nach|als)\s+(.+?)(?:\s+um(?:benennen)?)?[.!]?$/i.exec(s)) || (m = /(?:spalte\s+)?(\S+(?:\s\S+)?)\s+soll\s+(.+?)\s+(?:heißen|heissen)/i.exec(s))) { const c = findCol(t, m[1].replace(/^(die|der|das)\s+/i, '').replace(/^spalte\s+/i, '')); return c >= 0 ? { tu: 'spalte_umbenennen', spalte: t.cols[c], neu: m[2].replace(/[„“"']/g, '') } : null; }
    if (/spalten? /.test(n) && / (losch|entfern|streich|raus|weg|nimm)/.test(n)) return named.length ? named.map(x => ({ tu: 'spalte_loeschen', spalte: x.c })) : (m = / spalte ([a-z])(?= )/.exec(n)) ? { tu: 'spalte_loeschen', spalte: m[1] } : null;
    if ((m = /(?:ersetz\w*|tausch\w*|änder\w*|aender\w*|ander\w*|mach\w*)\s+(?:mir\s+)?(?:überall\s+|alle\s+)?(?:den|die|das\s+)?\s*(.+?)\s+(?:durch|gegen|mit|zu|in)\s+(.+?)(?:\s+(?:ersetzen|tauschen|ändern|um))?[.!]?$/i.exec(s))) { const a = valsIn(m[1]); if (a.length && low(m[1]).split(' ').length <= a[0].n.split(' ').length + 1) return { tu: 'ersetzen', spalte: t.cols[a[0].i], alt: a[0].x, wert: m[2].replace(/[„“"']/g, '') }; }
    if (del && !ask) { const c = cond(s); if (c) return { tu: 'zeilen_loeschen', ...c }; if (/ zeilen? /.test(n) && /leer/.test(n) && C[0]) return { tu: 'zeilen_loeschen', wo_spalte: C[0].c, vergleich: 'leer' }; }
    // money and percent
    const pc = new RegExp(`${NUM} ?(?:%|prozent)`).exec(n), base = num1 && kinds[num1.i] === 'num' ? `[${num1.c}]` : worth();
    if (/brutto|mwst|mehrwertsteuer|umsatzsteuer|ust /.test(n) && !ask && base) { const p = pc ? numOf(pc[1]) : '19', B = /[*]/.test(base) ? `(${base})` : base; return /brutto/.test(n) ? { tu: 'rechnen', spalte: 'Brutto €', formel: `${B} * (1 + ${p} / 100)` } : { tu: 'rechnen', spalte: `MwSt ${p}% €`, formel: `${B} * ${p} / 100` }; }
    const upD = /erhoh|teurer|hoher|rauf|hoch|anheb|steiger|aufschlag|drauf|mehr/.test(n) ? 1 : /senk|billiger|gunstiger|runter|reduzier|rabatt|niedriger|weniger|abzieh|nachlass/.test(n) ? -1 : 0, target = num1 || price || sum;
    if (pc && upD && target && !ask) { const c = cond(s.replace(new RegExp(`${NUM} ?(?:%|prozent)`, 'i'), ' ')); return { tu: 'rechnen', spalte: target.c, formel: `[${target.c}] * (1 ${upD > 0 ? '+' : '-'} ${numOf(pc[1])} / 100)`, ...c }; }
    if (upD && target && !ask && (m = new RegExp(` um ${NUM}`).exec(n))) return { tu: 'rechnen', spalte: target.c, formel: `[${target.c}] ${upD > 0 ? '+' : '-'} ${numOf(m[1])}`, ...cond(s.replace(/\bum\s+[\d.,]+\s*(€|euro)?/i, ' ')) };
    if (/ rund/.test(n) && target) { m = / (\d) (?:stellen|nachkomma|komma)/.exec(n); return { tu: 'rechnen', spalte: target.c, formel: `ROUND([${target.c}],${m ? m[1] : /ganz|voll|glatt/.test(n) ? 0 : 0})` }; }
    // questions
    const owed = / wie ?viel (ist|steht|muss|mussen|bekomm\w*|krieg\w*|habe|hat) /.test(n) && !!worth();
    const agg = owed ? 'summe' : /durchschnitt|schnitt|mittel/.test(n) ? 'schnitt' : /hochst|grosst|teuerst|maximal|meist|am besten/.test(n) ? 'max' : /niedrigst|kleinst|billigst|gunstigst|wenigst|minimal|am schlechtest/.test(n) ? 'min' : /wie ?viele? |anzahl|zahl /.test(n) && !/umsatz|geld|euro|kost|verdien|summe|insgesamt wert/.test(n) ? 'anzahl' : 'summe';
    if (ask || (/ (pro|je) /.test(n) && je && !/spalte/.test(n))) {
      const e = expr(s), w = valsIn(s), c0 = cond(s), c = c0 && !(c0.wo_spalte === je?.c) ? c0 : {}, money = owed || /euro|€|umsatz|geld|verdien|einnahm|wert|insgesamt|gesamt|kost/.test(n);
      const who = (m = /^ (?:wer|welche[rsnm]?) ?([a-z]*)/.exec(n)) && (colsIn(m[1] || '')[0] || (/^ wer/.test(n) ? C.find(x => /kunde|name|person|mitarbeiter|firma/.test(x.n)) : null));
      const val = e ? { spalte: /umsatz/.test(n) || !e.cols.some(x => euro(x.c)) ? 'Umsatz' + (e.cols.some(x => euro(x.c)) ? ' €' : '') : 'Umsatz €', formel: e.f } : null, numC = named.find(x => kinds[x.i] === 'num' && x !== je) || (/ stuck /.test(n) ? qty : null);
      if (who && (agg === 'max' || agg === 'min')) { const y = val || (numC ? { spalte: numC.c } : /verkauf|bestell|gekauft/.test(n) && !/umsatz|geld|euro/.test(n) && qty ? { spalte: qty.c } : /umsatz|geld|bestell|verkauf|gekauft|ausgegeben/.test(n) && worth() ? { spalte: 'Umsatz €', formel: worth() } : /teuer|billig|gunstig/.test(n) && price ? { spalte: price.c } : null); if (!y) return { tu: 'antwort', art: 'anzahl', je: who.c, ...c }; return /umsatz|insgesamt|gesamt|am meisten|zusammen|ausgegeben/.test(n) ? { tu: 'antwort', art: 'summe', ...y, je: who.c, ...c } : { tu: 'antwort', art: agg, ...y, ...c }; }
      if (agg === 'anzahl') { if (je) return { tu: 'antwort', art: 'anzahl', je: je.c, ...c }; if (numC) return { tu: 'antwort', art: 'summe', spalte: numC.c, ...c }; if (w.length && qty && /produkt|artikel|ware|leistung/.test(low(t.cols[w[0].i]))) return { tu: 'antwort', art: 'summe', spalte: qty.c, ...c }; if (named[0] && !c0) return { tu: 'antwort', art: 'verschieden', spalte: named[0].c }; return c0 || /zeile|eintrag|eintrage|datensatz/.test(n) || !named.length ? { tu: 'antwort', art: 'anzahl', ...c } : null; }
      const y = val || (numC ? { spalte: numC.c } : /preis|teuer|billig|gunstig/.test(n) && price ? { spalte: price.c } : money && worth() ? (/\*/.test(worth()) ? { spalte: 'Umsatz €', formel: worth() } : { spalte: worth().slice(1, -1) }) : null); if (!y) return null;
      return { tu: 'antwort', art: agg, ...y, ...(je && { je: je.c }), ...c };
    }
    // new rows
    if (/ (hinzu|dazu|erganz\w*|eintrag\w*|neue zeile|neuer eintrag|neuen eintrag|fuge?|trage?) /.test(n) && !/ spalte /.test(n) && !/ auf | als /.test(n)) {
      let r = ' ' + s.replace(/["„“]/g, '').replace(/^(?:bitte\s+)?(?:füge?|fuege?|trage?|ergänze?|mach\w*|schreib\w*)\s+/i, '').replace(/\b(noch|bitte|mir|eine|einen|neue|neuen|neuer|zeile|eintrag|hinzu|dazu|ein|hinzufügen|eintragen|mit|für|von|zu|und|in|der|die|das|den|dem|tabelle|liste)\b:?/gi, ' ') + ' '; const w = {}, put = (c, x) => { if (c && w[c.c] === undefined) { w[c.c] = x; return true; } return false; };
      for (const x of [...C].sort((a, b) => b.n.length - a.n.length)) { if (!x.n) continue; const plain = x.c.replace(/\s*€/, ''), k = new RegExp(`[\\s,]${esc(plain)}\\s*[:=]?\\s+((?:\\d,\\d|[^,;])+?)(?=\\s*(?:[,;]|\\s(?:${C.filter(y => y !== x).map(y => esc(y.c.replace(/\s*€/, ''))).join('|')})[\\s:=]|$))`, 'i').exec(r); if (k) { put(x, k[1].trim()); r = r.replace(k[0], ' , '); } }
      if ((m = /(\d[\d.]*(?:,\d+)?)\s*(?:€|euro|eur)(?![a-z])/i.exec(r)) && put(price || sum, m[1])) r = r.replace(m[0], ' , ');
      if ((m = /(\d{1,2}\.\d{1,2}\.(?:\d{2,4})?)/.exec(r)) && put(date, m[1])) r = r.replace(m[0], ' , ');
      for (const x of valsIn(r)) if (put(C[x.i], x.x)) r = r.replace(new RegExp(`${esc(x.x)}${END}`, 'i'), ' , ');
      if ((m = /(?:^|[\s,])(\d+)\s*(?:x|mal|stück|stk)?(?=[\s,])/i.exec(r)) && put(qty || C.find(x => kinds[x.i] === 'num'), m[1])) r = r.replace(m[0], ' , ');
      for (const p of r.split(/[,;]/).map(x => x.trim()).filter(x => /\p{L}/u.test(x))) put(C.find(x => kinds[x.i] === 'text' && w[x.c] === undefined), p[0].toUpperCase() + p.slice(1));
      return Object.keys(w).length ? { tu: 'zeile_neu', werte: w } : null;
    }
    // calculated and new columns
    const e = expr(s.replace(/^.*?\b(?:mit|aus|als|=|:|wo|für)\s/i, x => colsIn(x).length > 1 || expr(x) ? x : '')) || expr(s), nameC = free(s, /spalte\s+(?:namens\s+|mit\s+(?:dem\s+)?namen\s+)?[„"']?((?!mit\b|für\b|wo\b|aus\b|die\b|in\b)[\p{L}\d][\p{L}\d .%-]*?)[“"']?(?=\s+(?:mit|aus|als|wo|für|=|die|in|hinzu|dazu|an|ein|und)\b|\s*[=:]|[.!,]|$)/iu);
    if (e) { const into = nameC || free(s, /\b(?:in|als)\s+(?:eine?\s+)?(?:neue\s+)?(?:spalte\s+)?[„"']?([\p{L}][\p{L}\d ]*?)[“"']?\s*[.!]?$/iu); return { tu: 'rechnen', spalte: into && !/^(neue|spalte)$/i.test(into) ? into : e.cols.length > 1 && /\*/.test(e.f) ? 'Gesamt' : 'Ergebnis', formel: e.f }; }
    if (/ spalte /.test(n) && / (neue|neu|fug|hinzu|dazu|mach|leg|erstell|erganz|brauch|will)/.test(n) && nameC) { if (/^(gesamt|gesamtpreis|summe|umsatz|betrag|total)/i.test(nameC) && qty && price) return { tu: 'rechnen', spalte: nameC, formel: `[${qty.c}] * [${price.c}]` }; return { tu: 'spalte_neu', spalte: nameC }; }
    if (/ (leere|leer) /.test(n) && named[0]) return { tu: 'leeren', spalte: named[0].c };
    if (/ (summe|summen|gesamtsumme|zusammenrechnen|zusammenzahlen|addier\w*|aufaddier\w*|gesamtzeile|summenzeile|insgesamt|total) /.test(n) || (/ rechne? /.test(n) && / zusammen /.test(n))) return { tu: 'summe', ...(num1 && !(/^summe/i.test(num1.c) && n.split(' summe ').length < 3) && { spalte: num1.c }) };
    // setting values
    if ((m = /^(.*?)\s*(?:\bauf\b|\bals\b|\bsoll(?:en)?\b.*?\b(?:sein|stehen)?\b|=|\bzu\b)\s*[„"']?(.+?)[“"']?\s*(?:setzen|stellen|ändern|markieren|eintragen|sein|stehen)?[.!]?$/i.exec(s)) && / (setz|stell|mach|ander|markier|trag|soll|schreib|pack)/.test(n)) {
      let left = m[1], x = m[2].trim(); if (/\bsoll/i.test(s)) { const k = /\bsoll(?:en)?\s+(.*?)\s*(?:sein|stehen)?[.!]?$/i.exec(s); if (k) x = k[1]; }
      let c = colsIn(left).find(y => !(kinds[y.i] === 'text' && valsIn(left).some(z => z.i === y.i && colsIn(left).length > 1 && z.i !== y.i))) || colsIn(x)[0]; const xc = colsIn(x)[0]; if (xc && c === xc) x = x.replace(new RegExp(`\\b${esc(xc.c.replace(/\s*€/, ''))}\\b\\s*`, 'i'), '').trim();
      const known = vals.find(y => y.n === low(x)) || vals.find(y => new RegExp(`^${esc(y.n)}${END}$`).test(low(x))); if (known) { x = known.x; if (!c) c = C[known.i]; } else if (!c && /\d/.test(x)) c = price; if (!c || !x) return null;
      const w = cond(left.replace(new RegExp(`\\b${esc(c.c.replace(/\s*€/, ''))}\\b`, 'i'), ' ')); if (!w && !/ alle | uberall | jede| ganze /.test(n) && valsIn(left).length === 0 && !/ (spalte|alles) /.test(n) && t.rows.length > 1) return null;
      return { tu: 'setzen', spalte: c.c, wert: x, ...w };
    }
    if (/ (nur|behalt\w*|filter\w*|zeig\w*) /.test(n)) { const c = cond(s.replace(/\b(nur|zeig\w*|behalt\w*|filter\w*)\b/gi, ' ')); if (c) return { tu: 'zeilen_behalten', ...c }; }
    return null;
  };
  // one message may hold several wishes; "und" only parts them when both sides make sense on their own
  const bits = text.split(/\s*(?:[;\n]|\.\s+|,?\s+(?:und dann|danach|dann|außerdem|und auch|und)\s+|,\s+(?=(?:sortier|lösch|mach|setz|füg|trag|nenn|rechne|ersetz|entfern|streich)))\s*/i).filter(Boolean), out = [];
  for (let i = 0; i < bits.length;) { let hit = null, len = 0; for (let k = bits.length; k > i; k--) { const s = bits.slice(i, k).join(' und '); if (k - i > 1 && bits.slice(i, k).every(b => one(b))) continue; const r = one(s); if (r) { hit = r; len = k - i; break; } } if (!hit) { if (!out.length && i === 0 && bits.length > 1 && /^(hey|hallo|hi|bitte|ok|also|so)\b/i.test(bits[0])) { i++; continue; } return null; } out.push(...[hit].flat()); i += len; }
  return out.length ? out : null;
}
function readSteps(out) { // the model's answer -> list of steps, forgiving about what stands around it
  const s = String(out).replace(/```\w*/g, ''), a = s.indexOf('['), o = s.indexOf('{'); let txt = a >= 0 && (o < 0 || a < o) ? s.slice(a, s.lastIndexOf(']') + 1) : `[${s.slice(o, s.lastIndexOf('}') + 1)}]`;
  try { return JSON.parse(txt).filter(x => x && typeof x === 'object' && x.tu); } catch {}
  return (s.match(/\{(?:[^{}]|\{[^{}]*\})*\}/g) || []).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(x => x?.tu);
}
const STEP_RULES = `Du übersetzt Wünsche zu einer Tabelle in eine JSON-Liste von Schritten. Antworte nur mit JSON. Benutze nur Spalten, die es gibt (außer bei neuen).
Schritte:
{"tu":"sortieren","spalte":"…","richtung":"auf" oder "ab"}
{"tu":"zeilen_loeschen","wo_spalte":"…","vergleich":"…","wo_wert":"…"}
{"tu":"zeilen_behalten","wo_spalte":"…","vergleich":"…","wo_wert":"…"}
{"tu":"setzen","spalte":"…","wert":"…","wo_spalte":"…","vergleich":"…","wo_wert":"…"} (wo_… weglassen = alle Zeilen)
{"tu":"rechnen","spalte":"Zielspalte","formel":"[Spalte] * [Spalte]"}
{"tu":"summe"} (Summenzeile unten)
{"tu":"spalte_neu","spalte":"…"}, {"tu":"spalte_loeschen","spalte":"…"}, {"tu":"spalte_umbenennen","spalte":"…","neu":"…"}
{"tu":"zeile_neu","werte":{"Spalte":"Wert"}}
{"tu":"ersetzen","spalte":"…","alt":"…","wert":"…"}, {"tu":"doppelte_loeschen","spalte":"…"}
{"tu":"antwort","art":"summe|schnitt|min|max|anzahl","spalte":"…","je":"Spalte zum Gruppieren"} (für Fragen, auch mit wo_…)
vergleich: gleich, nicht_gleich, groesser, mindestens, kleiner, hoechstens, enthaelt, leer, nicht_leer`;
const STEP_EX = [['Spalten: Artikel (Tisch, Stuhl), Anzahl (4, 10), Preis € (120, 35), Lager (Berlin, Köln)', [
  ['sortier nach anzahl, die meisten zuerst', [{ tu: 'sortieren', spalte: 'Anzahl', richtung: 'ab' }]],
  ['mach eine spalte wert mit anzahl mal preis und unten die summe', [{ tu: 'rechnen', spalte: 'Wert €', formel: '[Anzahl] * [Preis €]' }, { tu: 'summe' }]],
  ['alles was unter 50 euro kostet raus', [{ tu: 'zeilen_loeschen', wo_spalte: 'Preis €', vergleich: 'kleiner', wo_wert: '50' }]],
  ['preise 5% teurer machen', [{ tu: 'rechnen', spalte: 'Preis €', formel: '[Preis €] * 1.05' }]],
  ['wie viel stück haben wir je lager?', [{ tu: 'antwort', art: 'summe', spalte: 'Anzahl', je: 'Lager' }]],
  ['trag noch 3 lampen für 20 euro ein in köln', [{ tu: 'zeile_neu', werte: { Artikel: 'Lampe', Anzahl: '3', 'Preis €': '20', Lager: 'Köln' } }]],
  ['bei berlin soll lager hamburg stehen', [{ tu: 'setzen', spalte: 'Lager', wert: 'Hamburg', wo_spalte: 'Lager', vergleich: 'gleich', wo_wert: 'Berlin' }]],
]]];
const describe = t => { const v = calc(t); return 'Spalten: ' + t.cols.map((c, i) => `${c} (${[...new Set(v.map(r => r[i]).filter(x => x !== '' && !x?.err).map(x => show(x, '')))].slice(0, 4).join(', ')})`).join(', '); };
const askSteps = (t, q) => [{ role: 'system', content: STEP_RULES }, ...STEP_EX.flatMap(([c, l]) => l.flatMap(([u, a]) => [{ role: 'user', content: `${c}\nWunsch: ${u}` }, { role: 'assistant', content: JSON.stringify(a) }])), { role: 'user', content: `${describe(t)}\nWunsch: ${q}` }];
// </logic3>

// ---- files in and out
const ROWS = 3000;
function csv(text) { // German files use ; and a comma in numbers, so the separator is the one that occurs most
  const head = text.slice(0, 5000), sep = [';', '\t', ','].map(c => [head.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1], out = [[]]; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"' && !cur) q = true; else if (c === sep) { out.at(-1).push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; out.at(-1).push(cur); cur = ''; out.push([]); } else cur += c; }
  out.at(-1).push(cur); return out.map(r => r.map(x => ({ v: cell(x) })));
}
function fromGrid(g) { // raw cells ({v, f, money}) -> table; finds the heading row and leaves empty edges out
  const full = c => c && c.v !== '' && c.v != null; g = g.map(r => r || []); const w = Math.max(0, ...g.map(r => r.length)), used = Array.from({ length: w }, (_, i) => g.some(r => full(r[i])));
  let h = g.findIndex(r => { const n = r.filter(full); return n.length >= Math.max(1, Math.min(2, used.filter(Boolean).length)) && n.filter(c => typeof c.v === 'string').length >= n.length / 2; }); if (h < 0) h = g.findIndex(r => r.some(full)); if (h < 0) return null;
  const cols = used.map((u, i) => u ? i : -1).filter(i => i >= 0).slice(0, 40), at = new Map(), rest = g.slice(h + 1).filter((r, y) => r.some(full) && at.set(h + y + 2, at.size + 2));
  const move = f => { let ok = !/[!\[]/.test(f); const n = f.replace(/\$?\b([A-Z]{1,3})\$?(\d+)\b/g, (_, c, r) => { const x = cols.indexOf([...c].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1), y = +r === h + 1 ? 1 : at.get(+r); if (x < 0 || !y) ok = false; return colName(x < 0 ? 0 : x) + y; }); return ok ? tidyF('=' + n) : ''; }; // the table may start further down or to the right in the file
  const names = cols.map((c, i) => { const n = full(g[h][c]) ? String(g[h][c].v).trim().slice(0, 80) : 'Spalte ' + colName(i), m = rest.filter(r => full(r[c])); return m.length && m.filter(r => r[c].money).length > m.length / 2 && !euro(n) ? n + ' €' : n; });
  const rows = rest.slice(0, ROWS).map(r => cols.map(c => { const x = r[c]; return !full(x) && !x?.f ? '' : x.f && rest.length <= ROWS && move(x.f) || (typeof x.v === 'number' ? x.v : x.v == null ? '' : cell(String(x.v))); })), t = { cols: names, rows };
  for (let n = 0; n < 3; n++) { const v = calc(t); let wrong = 0; rows.forEach((r, y) => r.forEach((x, i) => { if (!isF(x)) return; const was = rest[y][cols[i]].v, now = v[y][i], ok = typeof was === 'number' ? typeof now === 'number' && Math.abs(now - was) < .006 : was == null || was === '' ? !now?.err : now === was; if (!ok) { r[i] = was == null ? '' : typeof was === 'number' ? was : String(was); wrong++; } })); if (!wrong) break; } // a formula this app calculates differently is kept as its value
  return { ...t, cut: rest.length > ROWS ? rest.length : 0 };
}
const pad2 = n => String(n).padStart(2, '0');
async function readFile(file) { // -> [{ title, t }] for tables, or { title, text }
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 70) || 'Datei', ext = (/\.([^.]+)$/.exec(file.name) || [])[1]?.toLowerCase(); if (file.size > 15e6) throw 'Die Datei ist zu groß, höchstens 15 MB.';
  const buf = await file.arrayBuffer(), txt = () => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } };
  if (['csv', 'tsv'].includes(ext)) { const t = fromGrid(csv(txt())); if (!t) throw 'Die Datei ist leer.'; return [{ title: name, t }]; }
  if (['txt', 'md'].includes(ext)) return { title: name, text: txt().slice(0, 100000) };
  if (!['xlsx', 'xls', 'xlsm', 'xlsb', 'ods'].includes(ext)) throw 'Ich kann Excel-, CSV- und Textdateien lesen.';
  await lib('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'); let wb; try { wb = XLSX.read(buf, { cellDates: true, UTC: true, cellNF: true }); } catch (e) { throw /password/i.test(e?.message) ? 'Die Datei hat ein Passwort. Speicher sie ohne Passwort und schick sie nochmal.' : 'Die Datei lässt sich nicht lesen.'; }
  const out = [];
  for (const n of wb.SheetNames.slice(0, 6)) {
    const ws = wb.Sheets[n]; if (!ws?.['!ref']) continue; const R = XLSX.utils.decode_range(ws['!ref']), g = [];
    for (let y = 0; y <= Math.min(R.e.r, ROWS + 50); y++) { const r = []; for (let x = 0; x <= Math.min(R.e.c, 60); x++) { const c = ws[XLSX.utils.encode_cell({ r: y, c: x })]; if (!c || c.t === 'z') { r.push({ v: '' }); continue; } let v = c.v; if (c.t === 'd' || v instanceof Date) { const d = new Date(v), day = d.getUTCFullYear() < 1901, h = d.getUTCHours() || d.getUTCMinutes(), clock = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; v = day ? clock : `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}` + (h ? ' ' + clock : ''); } else if (c.t === 'e') v = c.w || ''; else if (c.t === 'b') v = v ? 'ja' : 'nein'; r.push({ v, f: c.f, money: /€|EUR/.test(c.z || '') }); } g.push(r); }
    const t = fromGrid(g); if (t?.cut) t.cut = Math.max(t.cut, R.e.r); if (t) out.push({ title: wb.SheetNames.length > 1 && n !== name ? `${name} ${n}`.slice(0, 80) : name, t });
  }
  if (!out.length) throw 'In der Datei steht nichts.'; return out;
}
async function niceXlsx(f) { // a workbook that looks finished: heading, money and dates in their format, filter, fixed first row, working formulas
  await lib('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js');
  const t = table(JSON.parse(f.data)), v = calc(t), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(f.title.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Tabelle', { views: [{ state: 'frozen', ySplit: 1 }] }), thin = { style: 'thin', color: { argb: 'FFD9DBE1' } };
  ws.addRow(t.cols); t.rows.forEach((r, y) => ws.addRow(r.map((raw, x) => { const z = v[y][x], d = typeof raw === 'string' && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(raw) ? raw.split('.').map(Number) : null; if (d && new Date(Date.UTC(d[2], d[1] - 1, d[0])).getUTCDate() === d[0]) return new Date(Date.UTC(d[2], d[1] - 1, d[0])); return z?.err ? 'Fehler: ' + z.err : isF(raw) ? { formula: raw.slice(1), result: z } : raw === '' ? null : raw; })));
  t.cols.forEach((c, x) => { const k = ws.getColumn(x + 1); k.width = Math.min(45, Math.max(9, c.length + 3, ...v.map(r => show(r[x], c).length + 2))); k.eachCell({ includeEmpty: false }, (e, n) => { if (n > 1) { const z = v[n - 2]?.[x]; if (e.value instanceof Date) e.numFmt = 'dd.mm.yyyy'; else if (typeof z === 'number') { e.numFmt = euro(c) ? '#,##0.00 "€"' : /%|prozent/i.test(c) ? '0.##' : Number.isInteger(z) ? (Math.abs(z) >= 10000 ? '#,##0' : '0') : '#,##0.00'; e.alignment = { horizontal: 'right' }; } } }); });
  ws.eachRow((r, n) => { const total = n > 1 && isTotal(t, n - 2); for (let x = 1; x <= t.cols.length; x++) { const c = r.getCell(x); c.border = { bottom: thin }; if (n === 1) { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D1D1F' } }; c.alignment = { vertical: 'middle' }; } else if (total) { c.font = { bold: true }; c.border = { top: { style: 'medium', color: { argb: 'FF1D1D1F' } } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F7' } }; } } if (n === 1) r.height = 22; });
  if (t.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: t.rows.length + 1 - (isTotal(t, t.rows.length - 1) ? 1 : 0), column: t.cols.length } };
  return wb.xlsx.writeBuffer();
}
function barChart(t, s) { // -> SVG with one bar per group, the largest first
  if (s.formel) { const h = steps(t, [{ tu: 'rechnen', spalte: s.spalte, formel: s.formel }]); if (h.bad.length) throw h.bad[0]; t = h.t; s = { je: s.je, spalte: t.cols.at(-1) }; }
  const v = calc(t), g = findCol(t, s.je), c = s.spalte ? findCol(t, s.spalte) : -1, m = new Map(); if (g < 0) throw 'Wonach soll ich das Diagramm aufteilen?';
  t.rows.forEach((_, y) => { if (isTotal(t, y)) return; const k = show(v[y][g], '') || 'ohne Angabe', x = c < 0 ? 1 : v[y][c]; if (typeof x === 'number') m.set(k, (m.get(k) || 0) + x); });
  const l = [...m].sort((a, b) => b[1] - a[1]).slice(0, 12), max = Math.max(...l.map(x => x[1]), 0), x = s => String(s).replace(/[<>&"]/g, z => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[z]), money = c >= 0 && euro(t.cols[c]), H = 90 + l.length * 58; if (!l.length || max <= 0) throw 'Für ein Diagramm fehlen mir passende Zahlen.';
  return { title: `${c < 0 ? 'Anzahl' : t.cols[c].replace(/\s*€/, '')} je ${t.cols[g]}`, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 ${H}" font-family="-apple-system,Helvetica,Arial,sans-serif"><rect width="700" height="${H}" fill="#fff"/><text x="28" y="46" font-size="26" font-weight="700" fill="#1d1d1f">${x(c < 0 ? 'Anzahl' : t.cols[c].replace(/\s*€/, ''))} je ${x(t.cols[g])}</text>${l.map(([k, n], i) => `<text x="28" y="${92 + i * 58}" font-size="18" fill="#1d1d1f">${x(k.length > 40 ? k.slice(0, 39) + '…' : k)}</text><text x="672" y="${92 + i * 58}" font-size="18" font-weight="600" text-anchor="end" fill="#1d1d1f">${x(show(n, money ? '€' : '') + (money ? ' €' : ''))}</text><rect x="28" y="${101 + i * 58}" width="644" height="14" rx="7" fill="#ececf1"/><rect x="28" y="${101 + i * 58}" width="${Math.max(6, 644 * Math.max(0, n) / max).toFixed(1)}" height="14" rx="7" fill="#0a6cff"/>`).join('')}</svg>` };
}
