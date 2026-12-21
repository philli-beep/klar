// What a sales manager needs: exact calculations, tasks with a date, and how far each customer is.
// <logic6> pure, checked by test.mjs (uses amount and low)
const STAGE = { neu: ['Neu', .1], kontakt: ['Im Gespräch', .25], angebot: ['Angebot raus', .5], verhandlung: ['Verhandlung', .75], gewonnen: ['Gewonnen', 1], verloren: ['Verloren', 0] };
const eur = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €', pct = n => n.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' %';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function salesSum(q, now = new Date()) { // a question about money in sales -> the worked-out answer, or nothing when a figure is missing
  const s = ' ' + q.toLowerCase().replace(/prozent/g, '%').replace(/(\d)\s*(k|tsd\.?|tausend)(?![a-zäöü])/g, (_, a) => a + '.000') + ' ', N = '(\\d[\\d.]*(?:,\\d+)?)', has = r => r.test(s);
  if (/\d{1,2}\.\d{1,2}\.(\d{2,4})?/.test(s)) return null;
  const num = r => { const m = r.exec(s); return m ? amount(m[1]) : null; }, P = [...s.matchAll(new RegExp(N + '\\s*%', 'g'))].map(m => amount(m[1])), A = [...s.replace(new RegExp(N + '\\s*%', 'g'), ' ').matchAll(new RegExp(N, 'g'))].map(m => amount(m[1]));
  const after = w => num(new RegExp(`(?:${w})[^\\d,;]{0,18}?${N}(?!\\s*%|[\\d.,]*\\d)`)), before = w => num(new RegExp(`${N}\\s*(?:€|euro|eur)?\\s*(?:${w})`)), ends = l => l.join('\n');
  if (has(/break ?-?even|gewinnschwelle|kostendeckend/)) {
    const fix = after('fixkosten|fixe kosten|feste kosten'), v = after('variable\\w*(?: kosten)?|kosten pro stück|stückkosten|einkauf\\w*'), p = after('verkaufspreis|verkauf\\w*|(?<!einkaufs)preis|\\bvk'); if (fix == null || v == null || p == null) return null;
    return p <= v ? 'So lohnt es sich nie: Der Preis deckt nicht einmal die Kosten pro Stück.' : ends([`**${Math.ceil(fix / (p - v) - 1e-9).toLocaleString('de-DE')} Stück** musst du verkaufen, dann sind die Kosten gedeckt.`, '', `Pro Stück bleiben ${eur(p - v)}, die Fixkosten sind ${eur(fix)}.`]);
  }
  if (has(/marge|spanne|aufschlag|gewinn|deckungsbeitrag|\bek\b|einkauf/)) {
    const ek = after('einkauf\\w*|\\bek\\b|selbstkosten|kostet mich|kosten'), vk = after('verkauf\\w*|\\bvk\\b');
    if (ek != null && vk != null && ek > 0 && vk > 0) { const g = vk - ek; return ends([`**Gewinn: ${eur(g)}**, Marge ${pct(g / vk * 100)}`, '', `- Aufschlag auf den Einkauf: ${pct(g / ek * 100)}`, `- Gerechnet: ${eur(vk)} − ${eur(ek)}, beide Preise ohne MwSt`]); }
    if (ek != null && P.length === 1 && has(/marge|spanne/) && P[0] < 100) return `**Verkaufspreis: ${eur(ek / (1 - P[0] / 100))}** ohne MwSt, dann hast du ${pct(P[0])} Marge.`;
    if (ek != null && P.length === 1 && has(/aufschlag/)) return `**Verkaufspreis: ${eur(ek * (1 + P[0] / 100))}** ohne MwSt, das sind ${pct(P[0])} Aufschlag.`;
  }
  if (has(/provision|kommission/) && P.length === 1 && A.length === 1) return `**Provision: ${eur(A[0] * P[0] / 100)}**, das sind ${pct(P[0])} von ${eur(A[0])}.`;
  if (has(/rabatt|nachlass|skonto/)) {
    if (P.length && A.length === 1) { let x = A[0]; const l = P.map(p => { const w = x * p / 100; x -= w; return `- ${pct(p)}: −${eur(w)}`; }); return P.some(p => p > 100) ? null : ends([`**Neuer Preis: ${eur(x)}**, du gibst ${eur(A[0] - x)} nach.`, '', ...l]); }
    const m = new RegExp(`von ${N}[^\\d%]{0,8}auf ${N}`).exec(s); if (m && !P.length) { const a = amount(m[1]), b = amount(m[2]); if (a > b) return `**${pct((a - b) / a * 100)} Rabatt**, das sind ${eur(a - b)}.`; }
    return null;
  }
  if (has(/ziel|vorgabe|quota|\bsoll\b/) && has(/geschafft|erreicht|umsatz|\bist\b|stand|habe|bisher/)) {
    const z = after('ziel|vorgabe|quota|\\bsoll\\b') ?? before('ziel'); if (A.length !== 2 || !z || P.length) return null; const i = A[0] === z ? A[1] : A[0], left = z - i;
    if (left <= 0) return `**Ziel erreicht: ${pct(i / z * 100)}.** Du bist ${eur(-left)} drüber.`;
    let d = 0; if (has(/monat/)) for (const x = new Date(now.getFullYear(), now.getMonth(), now.getDate()); x.getMonth() === now.getMonth(); x.setDate(x.getDate() + 1)) if (x.getDay() % 6) d++;
    return ends([`**${pct(i / z * 100)} geschafft**, es fehlen noch ${eur(left)}.`, ...(d ? ['', `Bis Monatsende sind es mit heute ${d} Werktage (Feiertage nicht abgezogen), also ${eur(left / d)} pro Tag.`] : [])]);
  }
  if (has(/wachstum|steigerung|gestiegen|gesunken|veränderung|entwicklung|rückgang/)) { const m = new RegExp(`von ${N}[^\\d%]{0,8}auf ${N}`).exec(s); if (m) { const a = amount(m[1]), b = amount(m[2]); if (a > 0) return `**${b >= a ? '+' : '−'}${pct(Math.abs(b - a) / a * 100)}**, das sind ${eur(Math.abs(b - a))} ${b >= a ? 'mehr' : 'weniger'}.`; } }
  if (has(/quote|conversion|abschlussrate/)) { const a = before('angebote?|anfragen?|leads?|termine?|gespräche?|kontakte?|besucher'), b = before('aufträge?|abschlüsse?|verkäufe?|käufe?|kunden|gewonnen'); if (a > 0 && b != null) return `**Abschlussquote: ${pct(b / a * 100)}**, also ${b} von ${a}.`; }
  if (has(/netto/) && has(/brutto/) || has(/(mit|plus|ohne|zzgl|inkl|abzüglich)\S* (\d+ ?%? ?)?(mwst|mehrwertsteuer|umsatzsteuer)/)) {
    const r = P.length ? P[0] : 19; if (A.length !== 1 || P.length > 1) return null; const x = A[0];
    const gross = before('brutto') === x || (after('brutto(?:preis)?') === x && before('netto') !== x) || (!has(/netto|brutto/) && has(/ohne|abzüglich|inkl/)); return gross ? ends([`**Netto: ${eur(x / (1 + r / 100))}**`, '', `- Brutto: ${eur(x)}`, `- Darin ${pct(r)} MwSt: ${eur(x - x / (1 + r / 100))}`]) : ends([`**Brutto: ${eur(x * (1 + r / 100))}**`, '', `- Netto: ${eur(x)}`, `- ${pct(r)} MwSt: ${eur(x * r / 100)}`]);
  }
  if (has(/durchschnitt|im schnitt|pro (kunde|auftrag)|auftragswert/)) { const n = before('kunden|aufträgen?|verkäufen?|bestellungen'), u = after('umsatz|verkauft') ?? before('umsatz'); if (n > 0 && u != null) return `**${eur(u / n)}** im Schnitt, bei ${n} und ${eur(u)} Umsatz.`; }
  return null;
}
const DAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];
function when(text, now = new Date()) { // "Freitag Müller anrufen" -> the day, and the task without it
  let d = null, s = ' ' + text + ' '; const day = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n), take = (r, f) => { if (d) return; const m = r.exec(s); if (!m) return; const x = f(m); if (x) { d = x; s = s.replace(m[0], ' '); } };
  take(/\s(?:am |bis |zum )?(\d{1,2})\.\s?(\d{1,2})\.(\d{4}|\d{2})?(?=\D)/, m => { let y = m[3] ? (m[3].length === 2 ? 2000 : 0) + +m[3] : now.getFullYear(), x = new Date(y, m[2] - 1, +m[1]); if (x.getMonth() !== m[2] - 1) return null; if (!m[3] && x < day(0)) x = new Date(y + 1, m[2] - 1, +m[1]); return x; });
  take(/\s(?:bis )?übermorgen(?=\s)/i, () => day(2)); take(/\s(?:bis |ab )?morgen(?=\s)/i, () => day(1)); take(/\s(?:bis )?heute(?=\s)/i, () => day(0));
  take(/\sin (\d{1,3}|einem|einer|zwei|drei) (tag|woche|monat)(?:en|n|e)?(?=\s)/i, m => { const n = +m[1] || { zwei: 2, drei: 3 }[m[1].toLowerCase()] || 1; return /monat/i.test(m[2]) ? new Date(now.getFullYear(), now.getMonth() + n, now.getDate()) : day(n * (/woche/i.test(m[2]) ? 7 : 1)); });
  take(new RegExp(`\\s(?:am |bis |nächsten |kommenden )*(${DAYS.join('|')})(?=\\s)`, 'i'), m => day((DAYS.indexOf(m[1].toLowerCase()) - now.getDay() + 7) % 7 || 7)); take(/\snächste woche(?=\s)/i, () => day((8 - now.getDay()) % 7 || 7));
  s = s.replace(/\s+/g, ' ').trim().replace(/^(?:an|dass ich|daran,?|bitte|zu)\s+/i, '').replace(/[.,;:]+$/, ''); return { due: d ? iso(d) : '', title: s ? s[0].toUpperCase() + s.slice(1) : '' };
}
function newTask(q, now) { const m = /^\s*(?:bitte\s+)?(?:erinner\w*\s+mich(?:\s+(?:bitte|mal))?(?:\s+daran)?|(?:neue\s+)?(?:aufgabe|to-?do)\s*:?|(?:leg|schreib|trag|setz)\w*\s+(?:mir\s+)?(?:eine\s+)?(?:neue\s+)?aufgabe\s+(?:an|ein|auf)?\s*:?)[\s,:]+(?:dass ich\s+)?(.{3,})$/is.exec(q); if (!m || /\?\s*$/.test(q) || /^(n|liste)\b/i.test(m[1])) return null; const t = when(m[1], now); return t.title ? t : null; }
function stageIn(q) { const s = q.toLowerCase(); return /verloren|abgesagt|kein interesse/.test(s) ? 'verloren' : /gewonnen|zugesagt|hat gekauft|auftrag erteilt/.test(s) ? 'gewonnen' : /verhand/.test(s) ? 'verhandlung' : /angebot (ist )?raus|angebot (geschickt|gesendet|bekommen)/.test(s) ? 'angebot' : /im gespräch|kontaktiert|telefoniert/.test(s) ? 'kontakt' : ''; }
function funnel(custs, now = new Date()) { // the figures at the top of the customer page and in the report
  const open = custs.filter(c => c.stage && !/gewonnen|verloren/.test(c.stage)), won = custs.filter(c => c.stage === 'gewonnen'), lost = custs.filter(c => c.stage === 'verloren'), sum = l => l.reduce((a, c) => a + (c.value || 0), 0), month = won.filter(c => { const d = new Date(c.wonAt); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); });
  return { open: open.length, openSum: sum(open), likely: open.reduce((a, c) => a + (c.value || 0) * STAGE[c.stage][1], 0), won: won.length, month: sum(month), rate: won.length + lost.length ? won.length / (won.length + lost.length) * 100 : null };
}
// </logic6>
const Sales = (() => {
  let tid = '';
  const today = () => iso(new Date()), nice = d => { const n = Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5); return n === 0 ? 'Heute' : n === 1 ? 'Morgen' : n === -1 ? 'Gestern' : new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const custIn = q => all('cust').filter(c => c.title.length > 1 && new RegExp(`(?<!\\p{L})${c.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'iu').test(q)).sort((a, b) => b.title.length - a.title.length)[0];
  const add = (t, cust) => put({ id: newId(), k: 'task', title: t.title.slice(0, 80), at: 0, due: t.due, done: 0, cust: cust || custIn(t.title)?.id || '' });
  const opts = (sel, l, v) => { sel.replaceChildren(...l.map(([k, n]) => { const o = el('option', '', n); o.value = k; return o; })); sel.value = v; };
  const setStage = (c, s, value) => { if (s && s !== c.stage) { c.stage = s; if (s === 'gewonnen') c.wonAt = Date.now(); } if (value != null) c.value = value; put(c); };
  const row = t => { const r = el('div', 'set tk1' + (t.done ? ' dn' : '')), c = el('button', 'chk'), b = el('button', 'who'), late = !t.done && t.due && t.due < today(); c.setAttribute('role', 'checkbox'); c.setAttribute('aria-checked', !!t.done); c.setAttribute('aria-label', t.title + ' erledigt'); c.append(svg('', '<path d="M6.500 12.500l3.500 3.500 7.500-8"/>'));
    c.onclick = () => { t.done = t.done ? 0 : Date.now(); put(t); draw(); if (t.done) toast('Erledigt', 'Rückgängig', () => { const n = get(t.id); if (n) { n.done = 0; put(n); draw(); } }); }; const sub = [t.due && nice(t.due), get(t.cust, 'cust')?.title].filter(Boolean).join(' · '); b.append(el('b', '', t.title)); if (sub) b.append(el('small', late ? 'late' : '', sub)); b.onclick = () => edit(t.id); r.append(c, b); return r; };
  function list() {
    const l = all('task'), T = today(), by = (a, b) => (a.due || '9').localeCompare(b.due || '9') || a.at - b.at, o = l.filter(t => !t.done).sort(by), out = [];
    for (const [n, f] of [['Überfällig', t => t.due && t.due < T], ['Heute', t => t.due === T], ['Demnächst', t => t.due > T], ['Ohne Datum', t => !t.due]]) { const p = o.filter(f); if (p.length) out.push(el('p', 'sec', n), card(p.map(row))); }
    const d = l.filter(t => t.done).sort((a, b) => b.done - a.done).slice(0, 10); if (d.length) out.push(el('p', 'sec', 'Erledigt'), card(d.map(row))); $('taskList').replaceChildren(...(out.length ? out : [el('p', 'none', 'Noch keine Aufgaben. Schreib oben oder im Chat zum Beispiel: Freitag Müller anrufen.')]));
  }
  function edit(id) { const t = get(id, 'task'); if (!t) return; tid = id; $('tkT').value = t.title; $('tkD').value = t.due; opts($('tkC'), [['', 'Kein Kunde'], ...all('cust').map(c => [c.id, c.title])], t.cust); $('tk').showModal(); $('tkT').blur(); }
  function head() {
    const f = funnel(all('cust')), goal = get('mem')?.goal || 0, tile = (n, v, s) => { const d = el('div', 'kpi'); d.append(el('small', '', n), el('b', '', v), el('small', '', s)); return d; }, r = n => Math.round(n).toLocaleString('de-DE') + ' €';
    $('kpis').replaceChildren(tile('Offen', r(f.openSum), `${f.open} Kunden`), tile('Erwartet', r(f.likely), 'grob geschätzt'), tile('Diesen Monat', r(f.month), goal ? `${Math.round(f.month / goal * 100)} % vom Ziel` : 'gewonnen'), tile('Quote', f.rate == null ? '–' : Math.round(f.rate) + ' %', 'gewonnen')); if (document.activeElement !== $('goal')) $('goal').value = goal || '';
  }
  function report() {
    const c = all('cust'), f = funnel(c), goal = get('mem')?.goal || 0, T = today(), t = all('task').filter(x => !x.done && x.due && x.due <= T), top = c.filter(x => x.stage && !/gewonnen|verloren/.test(x.stage) && x.value).sort((a, b) => b.value - a.value).slice(0, 5), quiet = c.filter(x => /kontakt|angebot|verhandlung/.test(x.stage) && !all('task').some(k => !k.done && k.cust === x.id)).slice(0, 5), safe = s => s.replace(/[*_\[\]`<>]/g, '');
    return [`**Verkaufsbericht**\n\n- Offen: ${eur(f.openSum)} bei ${f.open} Kunden\n- Erwartet, grob geschätzt: ${eur(f.likely)}\n- Diesen Monat gewonnen: ${eur(f.month)}${goal ? `, das sind ${pct(Math.round(f.month / goal * 100))} von ${eur(goal)}` : ''}${f.rate == null ? '' : `\n- Abschlussquote: ${pct(Math.round(f.rate))}`}`,
      top.length && `**Größte Chancen**\n\n${top.map(x => `- ${safe(x.title)}: ${eur(x.value)}, ${STAGE[x.stage][0]}`).join('\n')}`, t.length && `**Heute dran oder überfällig**\n\n${t.map(x => `- ${safe(x.title)} (${nice(x.due)})`).join('\n')}`, quiet.length && `**Ohne nächsten Schritt**\n\n${quiet.map(x => `- ${safe(x.title)}`).join('\n')}`].filter(Boolean).join('\n\n');
  }
  function chat1(q, onTable) { // what can be answered or done at once; text, or nothing
    if (/verkaufsbericht|vertriebsbericht|sales.?report|\bpipeline\b|wie (läuft|laufen) (der|die|mein\w*) (verkauf|verkäufe|vertrieb)/i.test(q)) return all('cust').some(c => c.stage) ? report() : 'Dafür brauche ich Kunden mit Stand und Betrag. Öffne einen Kunden unter „Kunden“, oder schreib mir zum Beispiel „Müller im Gespräch 5000 €“.';
    if (/(was|welche)\b.*(heute|aufgaben|zu tun|ansteht|steht an)|meine aufgaben|aufgabenliste/i.test(q) && q.length < 80 && !/schreib|erstell|mach/i.test(q) && all('task').some(t => !t.done)) { const l = all('task').filter(t => !t.done && (!/heute/i.test(q) || t.due && t.due <= today())).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')); return l.length ? l.map(t => `- ${t.title.replace(/[*_\[\]`<>]/g, '')}${t.due ? ` (${nice(t.due)})` : ''}`).join('\n') : 'Heute steht nichts an.'; }
    const t = newTask(q); if (t) { add(t); draw(); return `Eingetragen: **${t.title.replace(/[*_\[\]`<>]/g, '')}**${t.due ? `, ${nice(t.due).replace(/^(Heute|Morgen)$/, x => x.toLowerCase())}` : ', ohne Datum'}. Du findest es unter „Aufgaben“.`; }
    const s = q.length < 90 && !/\?/.test(q) && !/schreib|mail|tabelle|mach mir/i.test(q) && stageIn(q), c = s && custIn(q); if (c) { const m = /(\d[\d.]*(?:,\d+)?)\s*(?:€|euro|eur)/i.exec(q); setStage(c, s, m ? amount(m[1]) : null); draw(); return `**${c.title}** steht jetzt auf „${STAGE[s][0]}“${c.value ? ` mit ${eur(c.value)}` : ''}.`; }
    return onTable || q.length > 220 || /schreib|\bmail|\btext\b|tabelle|angebot (für|an) /i.test(q) ? null : salesSum(q);
  }
  addEventListener('DOMContentLoaded', () => {
    $('taskForm').onsubmit = e => { e.preventDefault(); const t = when($('taskNew').value); if (!t.title) return $('taskNew').focus(); add(t); $('taskNew').value = ''; draw(); };
    const save = () => { const t = get(tid, 'task'); if (!t) return; t.title = $('tkT').value.trim() || t.title; t.due = $('tkD').value; t.cust = $('tkC').value; put(t); draw(); }; $('tkT').onchange = $('tkD').onchange = $('tkC').onchange = save;
    $('tkDel').onclick = () => { drop(tid); close($('tk')); draw(); };
    $('goal').onchange = () => { const m = get('mem') || { id: 'mem', k: 'mem', title: '', at: 0, info: '' }; m.goal = Math.max(0, amount($('goal').value.replace(/[€\s]/g, '')) || 0); put(m); draw(); };
    $('cS').onchange = () => { const c = get(custId, 'cust'); if (c) { setStage(c, $('cS').value || 'neu'); draw(); } };
    $('cV').onchange = () => { const c = get(custId, 'cust'), n = amount($('cV').value.replace(/[€\s]/g, '')); if (c) { c.value = Math.max(0, n || 0); $('cV').value = c.value || ''; put(c); draw(); } };
    $('cTk').onsubmit = e => { e.preventDefault(); const t = when($('cTn').value); if (!t.title) return; add(t, custId); $('cTn').value = ''; draw(); custTasks(); };
  });
  const custTasks = () => { const l = all('task').filter(t => !t.done && t.cust === custId); $('cTl').textContent = l.map(t => `${t.title}${t.due ? ` (${nice(t.due)})` : ''}`).join('\n'); };
  const fill = c => { opts($('cS'), Object.entries(STAGE).map(([k, v]) => [k, v[0]]), c.stage || 'neu'); $('cV').value = c.value ? c.value.toLocaleString('de-DE') : ''; custTasks(); };
  function brief() { const l = all('task').filter(t => !t.done && t.due && t.due <= today()).sort((a, b) => a.due.localeCompare(b.due)), f = funnel(all('cust')); return [l.length ? `**${l.length === 1 ? 'Eine Aufgabe ist' : l.length + ' Aufgaben sind'} dran**\n\n${l.slice(0, 8).map(t => `- ${t.title.replace(/[*_\[\]`<>#|]/g, '')}${t.due < today() ? ' (überfällig)' : ''}`).join('\n')}` : 'Heute ist keine Aufgabe fällig.', f.open && `Offene Angebote und Gespräche: ${eur(f.openSum)} bei ${f.open} Kunden.`].filter(Boolean).join('\n\n'); }
  return { today: brief, list, head, report, chat: chat1, add, setStage, fill };
})();
