// Things Juno does by fixed rules, so that figures are right and no model has to be loaded.
// <logic4> pure helpers, checked by test.mjs (uses calc, isF, show, euro from the app and low, isTotal from sheet.js)
const abc = (up, lo, dig, holes = {}) => c => { const n = c.charCodeAt(0); if (holes[c]) return holes[c]; if (n > 64 && n < 91) return String.fromCodePoint(up + n - 65); if (n > 96 && n < 123) return String.fromCodePoint(lo + n - 97); if (dig && n > 47 && n < 58) return String.fromCodePoint(dig + n - 48); return c; };
const letters = s => { const m = {}; for (const p of s.split(' ')) { const [a, b] = p.split('='); m[a] = b; } return m; };
const FLIP = letters('a=ɐ b=q c=ɔ d=p e=ǝ f=ɟ g=ƃ h=ɥ i=ᴉ j=ɾ k=ʞ l=l m=ɯ n=u o=o p=d q=b r=ɹ s=s t=ʇ u=n v=ʌ w=ʍ x=x y=ʎ z=z !=¡ ?=¿');
const spell = (map, up) => s => { let out = ''; for (let i = 0; i < s.length;) { let n = 3; while (n > 1 && !map[s.slice(i, i + n).toLowerCase()]) n--; const k = s.slice(i, i + n), v = map[k.toLowerCase()]; out += v == null ? k : up && k[0] !== k[0].toLowerCase() ? v[0].toUpperCase() + v.slice(1) : v; i += n; } return out; };
const each = f => s => [...s.normalize('NFD')].map(f).join('').normalize('NFC');
const FONTS = [
  ['Schreibschrift', /schreibschrift|geschwungen|handschrift|kursive? schreib/, each(abc(0x1D4D0, 0x1D4EA))],
  ['Fett', /\bfett/, each(abc(0x1D5D4, 0x1D5EE, 0x1D7EC))],
  ['Kursiv', /kursiv|schräg/, each(abc(0x1D608, 0x1D622))],
  ['Altdeutsch', /altdeutsch|fraktur|gothic|gotisch|tattoo/, each(abc(0x1D56C, 0x1D586))],
  ['Umriss', /umriss|hohl|doppel/, each(abc(0x1D538, 0x1D552, 0x1D7D8, { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }))],
  ['Schreibmaschine', /schreibmaschine|computer/, each(abc(0x1D670, 0x1D68A, 0x1D7F6))],
  ['Kreise', /kreis|blasen|bubble/, each(abc(0x24B6, 0x24D0))],
  ['Kopfstehend', /kopf|umgedreht|verkehrt/, s => [...s.toLowerCase()].reverse().map(c => FLIP[c] || c).join('')],
  ['Kyrillisch', /kyrillisch|russisch|ukrainisch|bulgarisch/, spell(letters('sch=ш tsch=ч ch=х ja=я ju=ю je=е a=а b=б c=к d=д e=е f=ф g=г h=х i=и j=й k=к l=л m=м n=н o=о p=п q=к r=р s=с t=т u=у v=в w=в x=кс y=и z=ц ä=э ö=ё ü=ю ß=с'), true)],
  ['Griechisch', /griechisch/, spell(letters('th=θ ph=φ ch=χ ps=ψ a=α b=β c=κ d=δ e=ε f=φ g=γ h=χ i=ι j=ι k=κ l=λ m=μ n=ν o=ο p=π q=κ r=ρ s=σ t=τ u=ου v=β w=β x=ξ y=υ z=ζ ä=αι ö=οι ü=υ ß=σς'), true)],
  ['Runen', /rune|wikinger/, spell(letters('th=ᚦ ng=ᛜ a=ᚨ b=ᛒ c=ᚲ d=ᛞ e=ᛖ f=ᚠ g=ᚷ h=ᚺ i=ᛁ j=ᛃ k=ᚲ l=ᛚ m=ᛗ n=ᚾ o=ᛟ p=ᛈ q=ᚲ r=ᚱ s=ᛊ t=ᛏ u=ᚢ v=ᚹ w=ᚹ x=ᚲᛊ y=ᛁ z=ᛉ ä=ᛖ ö=ᛟ ü=ᚢ ß=ᛊ'))],
];
function fonts(q) { // "schreib Auto in einer anderen Schrift" -> the word in every style, or only in the one that was named
  if (!/schrift|\bfonts?\b|buchstaben|kyrillisch|runen|\bfett\b|kursiv|kopf(stehend)?|umgedreht|altdeutsch|fraktur/i.test(q) || !/schreib|mach|zeig|gib|wie sieht|\bfonts?\b|schriften/i.test(q) || /tabelle|spalte|zeile|zelle|überschrift/i.test(q)) return null;
  let w = (/[„“"'‚‘](.+?)[“”"'‘’]/.exec(q) || /:\s*(\S.*)$/.exec(q) || [])[1];
  w ||= (/(?:schreib\w*|mach\w*|zeig\w*|gib\w*)\s+(?:(?:mir|mal|bitte|das|den|die|wort|namen?|text)\s+)*(.+?)\s+(?:(?:mal|bitte)\s+)*(?:auf|in|mit|als)\s+(?:[\wäöüß]+\s+){0,4}?(?:\S*schrift\w*|fonts?|\S*buchstaben|runen|kyrillisch|griechisch|fett|kursiv|altdeutsch|fraktur)/i.exec(q) || [])[1]; if (!w || w.length > 200) return null;
  const rest = q.replace(w, ' ').toLowerCase(), hit = FONTS.filter(f => f[1].test(rest)); return { word: w.trim(), list: (hit.length ? hit : FONTS).map(([n, , f]) => [n, f(w.trim())]) };
}
const amount = s => { const n = Number(s.replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
function offer(q) { // "Angebot für Müller: 3 Fenster je 25€, Anfahrt 40€, mit MwSt" -> a table that calculates itself; nothing when a part is unclear
  if (!/angebot|kostenvoranschlag|rechnung/i.test(q) || !/\d\s*(€|euro|eur)/i.test(q) || /rabatt|skonto|nachlass/i.test(q)) return null;
  const cut = q.indexOf(':'), head = cut > 0 ? q.slice(0, cut) : q, who = (/\bfür\s+(?:(?:den|die|meinen|meine|kunden?|kundin|herrn|frau|firma)\s+)*([A-ZÄÖÜ][\wäöüß&.-]*(?:\s+[A-ZÄÖÜ][\wäöüß&.-]*)?)/.exec(head) || [])[1] || '';
  let body = cut > 0 ? q.slice(cut + 1) : q.replace(/^.*?(?:angebot|kostenvoranschlag|rechnung)\s*(?:für\s+(?:(?:den|die|kunden?|herrn|frau|firma)\s+)*[A-ZÄÖÜ][\wäöüß&.-]*)?\s*(?:mit|über)?\s*/i, '');
  const vat = /mwst|mehrwertsteuer|umsatzsteuer/i.test(q), rate = vat ? Number((/(\d{1,2})\s*(?:%|prozent)/i.exec(q) || [])[1] || 19) : 0, rows = [];
  for (const raw of body.split(/,(?!\d)|;|\n|\s+(?:und|plus|sowie|dazu)\s+/i)) {
    const s = raw.trim().replace(/[.!]+$/, ''); if (!s || /mwst|mehrwertsteuer|umsatzsteuer/i.test(s) && !/€|euro/i.test(s)) continue;
    const m = /^(?:(\d+(?:[.,]\d+)?)\s*(?:x|mal|×|stück)?\s+)?(.*?\p{L}.*?)\s*(?:\s(?:je|à|á|a|zu|für|mal|kostet|kosten|pro \p{L}+|jeweils|=)\s*)*(\d[\d.]*(?:,\d+)?)\s*(?:€|euro|eur)(?:\s*(?:pro|je|\/)\s*\p{L}+)?(?:\s+(?:mit|inkl\.?|zzgl\.?|plus)\s.*)?$/iu.exec(s);
    const price = m && amount(m[3]), n = m && (m[1] ? amount(m[1]) : 1); if (!m || price == null || n == null || /\d\s*(€|euro)/i.test(m[2])) return null;
    if (n !== 1 && !/(^|\s)(je|jeweils|à|á|mal|pro)(\s|$)|\/\s*\p{L}/iu.test(s.slice(m[1].length))) return { unclear: s };
    const name = m[2].trim().replace(/\s+(je|à|á|zu|für|kostet|kosten|jeweils)$/i, ''); rows.push([name[0].toUpperCase() + name.slice(1), n, price]);
  }
  if (!rows.length) return null;
  const end = rows.length + 1, out = rows.map((r, i) => [...r, `=B${i + 2}*C${i + 2}`]);
  if (vat) out.push(['Zwischensumme', '', '', `=SUM(D2:D${end})`], [`MwSt ${rate} %`, '', '', `=D${end + 1}*${rate}/100`], ['Gesamt', '', '', `=D${end + 1}+D${end + 2}`]); else out.push(['Gesamt', '', '', `=SUM(D2:D${end})`]);
  return { who, vat, t: { cols: ['Position', 'Menge', 'Einzelpreis €', 'Summe €'], rows: out } };
}
const extra = (t, v, y) => isTotal(t, y) || /^(zwischensumme|gesamt|summe|total|netto|brutto|mwst|ust|umsatzsteuer|mehrwertsteuer)\b/i.test(String(v[y].find(x => x !== '') ?? '')); // sums must not be counted again
function mergeTables(list) { // every table below the other, same columns together, with the calculated values
  const cols = ['Quelle'], keys = ['']; const rows = []; let cut = 0;
  for (const { title, t } of list) {
    const v = calc(t), seen = {}, at = t.cols.map((c, i) => { let k = low(c) || 'spalte ' + i; seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) k += ' ' + seen[k]; let x = keys.indexOf(k, 1); if (x < 0) { x = cols.length; cols.push(c || 'Spalte'); keys.push(k); } return x; });
    v.forEach((r, y) => { if (extra(t, v, y) || r.every(x => x === '')) return; if (rows.length >= 3000) return cut++; const o = [title]; r.forEach((x, i) => o[at[i]] = x?.err ? '' : x); rows.push(o); });
  }
  return { t: { cols: cols.slice(0, 40), rows: rows.map(r => cols.slice(0, 40).map((_, i) => r[i] ?? '')) }, cut, lost: Math.max(0, cols.length - 40) };
}
function overview(title, t) { // a table in a few exact sentences
  const v = calc(t), ys = v.map((_, y) => y).filter(y => !extra(t, v, y) && v[y].some(x => x !== '')), out = [`**${title}**: ${ys.length} ${ys.length === 1 ? 'Eintrag' : 'Einträge'}`];
  t.cols.forEach((c, i) => {
    const x = ys.map(y => v[y][i]).filter(z => z !== '' && !z?.err), n = x.filter(z => typeof z === 'number'); if (!x.length || /(^| )(nr|id|nummer|plz|telefon|jahr)( |$)/.test(low(c))) return;
    const f = z => show(Math.round(z * 100) / 100, c) + (euro(c) ? ' €' : ''), name = c.replace(/\s*€/, '');
    if (n.length === x.length) out.push(/preis/i.test(c) || n.length === 1 ? `- ${name}: ${n.length === 1 ? f(n[0]) : `von ${f(n.reduce((a, b) => Math.min(a, b)))} bis ${f(n.reduce((a, b) => Math.max(a, b)))}, im Schnitt ${f(n.reduce((a, b) => a + b, 0) / n.length)}`}` : `- ${name}: zusammen ${f(n.reduce((a, b) => a + b, 0))}, im Schnitt ${f(n.reduce((a, b) => a + b, 0) / n.length)}, höchster Wert ${f(n.reduce((a, b) => Math.max(a, b)))}`);
    else { const m = new Map(); for (const z of x) m.set(String(z), (m.get(String(z)) || 0) + 1); if (m.size <= Math.max(3, x.length / 2)) out.push(`- ${name}: ${[...m].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, a]) => `${k} (${a}×)`).join(', ')}${m.size > 4 ? ` und ${m.size - 4} weitere` : ''}`); }
  });
  return out.join('\n');
}
function lesson(q) { // what Juno shall keep for good
  const m = /^\s*(?:bitte\s+)?(?:merk\w*(?:\s+(?:dir|es dir))?|lern\w*|denk(?:e)? (?:immer )?(?:dran|daran)|vergiss nicht)(?:\s+(?:bitte|mal))?[,: ]+(?:dass\s+)?(.{3,})$/is.exec(q), n = m ? m[1].trim() : /^\s*(ab jetzt|ab sofort|in zukunft|nächstes mal|künftig)\b.{4,}/is.test(q) ? q.trim() : '';
  return !n || /\?$/.test(n) ? null : /passwort|kennwort|\bpin\b|\biban\b|kreditkarte|\btan\b/i.test(n) ? { secret: true } : { note: n[0].toUpperCase() + n.slice(1, 500) };
}
const wants = {
  merge: q => /(zusammenf(ü|ue)hr|zusammenleg|in eine(r)? (gro(?:ß|ss)e|einzige|gemeinsame)?\s*(excel-?)?tabelle|gro(?:ß|ss)e\s+(excel-?)?tabelle (über|aus|von|mit) all|alle\s+(excel-?)?(tabellen|dateien|excel\w*)\s+(zusammen|in eine)|kombinier\w* .*tabellen)/i.test(q),
  sum: q => /fass\w*\b.*\bzusammen|zusammenfassung|überblick (über|von)|gib.*überblick/i.test(q),
  mail: q => /(beantwort|antwort|schreib|mach|formulier|erstell|verfass).{0,60}\b(e-?)?mails?\b|\b(e-?)?mail\b.{0,40}(beantwort|antwort|schreib)|^(antwort|beantworte) .{0,30}(kunde|nachricht)/i.test(q) && !/^\s*(was|wie|warum|wieso|wer|wann|wo)\b/i.test(q),
};
function readMail(out, q) { // the model's answer -> the parts of an e-mail; the address only ever comes from the person
  const s = out.replace(/```\w*/g, '').trim(), m = /^\**\s*betreff\**\s*:\**\s*(.+)$/im.exec(s);
  return { an: (/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(q) || [''])[0], betreff: (m ? m[1] : 'Ihre Anfrage').replace(/\*/g, '').trim().slice(0, 150), text: (m ? s.slice(m.index + m[0].length) : s).replace(/\*\*/g, '').trim() };
}
const plain = s => s.replace(/^#+\s*/gm, '').replace(/\*\*|__|`/g, '').replace(/^\s*[-*]\s+/gm, '- ').trim();
function tableText(t) { const v = calc(t); return v.filter(r => r.some(x => x !== '')).map(r => r.map((x, i) => x === '' || x?.err ? '' : `${/^(position|artikel|name)$/i.test(t.cols[i]) ? '' : t.cols[i].replace(/\s*€/, '') + ': '}${show(x, t.cols[i])}${euro(t.cols[i]) ? ' €' : ''}`).filter(Boolean).join(', ')).join('\n'); }
// ---- clean answers: greetings, praise for the question, good wishes and offers of more help are cut out, and so are emojis
const FILLER = /^(hallo|hi|hey|guten (tag|morgen|abend))\b[^.!?]{0,25}[.!?]*$|^(natürlich|na klar|klar|gerne?|sehr gerne?|aber gerne?|kein problem|selbstverständlich|sicher|absolut|okay|alles klar|super|verstanden)[.!,]*$|^(das ist |was für )?eine? (sehr |wirklich |echt )?(gute|tolle|interessante|spannende|berechtigte|wichtige|schöne) frage\b|^ich hoffe\b|^(lass|sag) (es )?(mich|mir) (gerne? |einfach )?(wissen|bescheid)|^(wenn|falls|sollte(st)?) du (noch )?(weitere |mehr |noch )?(fragen|hilfe|unterstützung|etwas|was|infos|informationen)\b|^(ich )?(stehe|bin) (dir )?(gerne? |jederzeit |immer )*(zur verfügung|für dich da)|^(viel (erfolg|spaß|glück|freude)|schönen tag|hab(e)? (noch )?einen schönen|einen schönen (tag|abend)|bis bald|alles gute|pass auf dich auf|liebe grüße)\b|^(gern geschehen|schön,? dass du (fragst|da bist|schreibst)|danke für deine (frage|nachricht))\b|^(kann ich (dir )?(sonst )?noch (bei )?(etwas|irgendwas|was|irgendetwas)|wie kann ich (dir )?(sonst noch |noch |heute |weiter )*(helfen|behilflich sein|weiterhelfen)|womit kann ich (dir )?(sonst noch |noch |heute )*(helfen|dienen))\b|^(zögere nicht|melde dich (gerne? )?(einfach|jederzeit))/i;
function tidy(t) {
  const out = t.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').split('\n').map(l => /^\s*([-*#|>]|\d+\.\s)|```/.test(l) ? l : (l.match(/[^.!?]+[.!?]*\s*/g) || [l]).filter(x => !FILLER.test(x.trim().replace(/^[*_]+|[*_]+$/g, ''))).join('')).join('\n');
  return out.replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
}
// ---- small talk: answered at once, short and to the point, in changing words
const TALK = [ // only while the online brain is off: a talk needs answers of its own, not an offer of help in every sentence
  [/^(hi|hallo|hallöchen|hey|heyho|moin|servus|na|guten tag|guten morgen|guten abend|grüß dich|hallo zusammen)( juno)?$/, n => [`Hallo${n}. Wie läuft dein Tag?`, `Hi${n}. Was gibt's?`, `Hallo${n}. Schön, dich zu hören.`]],
  [/^(mir )?(geht ?'?e?s )?(heute |auch |echt |richtig |ganz |sehr |wieder )*(gut|super|bestens|top|prima|klasse)( danke)?,? (und )?(wie geht ?'?e?s )?(dir|bei dir|selbst)( so| heute)?$/, () => ['Freut mich. Mir geht es auch gut. Was hast du heute gemacht?', 'Schön zu hören. Bei mir ist auch alles gut. Was war heute los bei dir?', 'Das freut mich. Mir geht es gut, danke. Erzähl, wie war dein Tag?']],
  [/^(na )?(wie geht ?'?e?s( dir)?( so| heute)?|wie läuft ?'?e?s( bei dir)?|alles (gut|klar|fit)( bei dir)?|was geht( ab)?)( juno)?$/, () => ['Gut, danke. Und dir?', 'Mir geht es gut. Wie läuft es bei dir?', 'Alles gut bei mir. Wie war dein Tag bisher?']],
  [/^(mir )?(geht ?'?e?s )?(heute |auch |echt |richtig |ganz |sehr |wieder )*(gut|super|bestens|top|prima|klasse)( danke)?$/, () => ['Freut mich. Was hast du heute gemacht?', 'Schön. Erzähl, was war heute los?', 'Das höre ich gern. Was steht heute noch an?']],
  [/^(mir )?(geht ?'?e?s )?(heute )?(nicht so gut|nicht gut|schlecht|müde|gestresst|ich bin (heute )?(müde|gestresst|kaputt|fertig|genervt|traurig))$/, () => ['Das tut mir leid. Was ist los?', 'Oh. Magst du erzählen, was passiert ist?', 'Klingt nach einem anstrengenden Tag. Was hat dich am meisten geschafft?']],
  [/^(ok(ay)? |super |top |cool |perfekt |alles klar )?(danke|dankeschön|danke schön|danke dir|vielen dank|dank dir|thx|merci)( dir| juno| sehr| vielmals)*$/, () => ['Gern.', 'Gern geschehen.', 'Immer gern.']],
  [/^(wer|was) bist du( eigentlich| denn)?|^wie hei(ß|ss)t du|^stell dich (mal )?vor/, () => ['Ich bin Juno, deine KI. Du kannst mit mir über alles reden. Besonders gut bin ich bei Mails, Tabellen, Angeboten und allem rund um den Vertrieb.']],
  [/^was kannst du( denn)?( alles| so)?( machen)?$|^wobei kannst du (mir )?helfen$|^hilfe$/, () => ['Mails lesen und beantworten, Tabellen und Angebote bauen und rechnen, Aufgaben und Kunden im Blick halten, Marge und Rabatt ausrechnen, Webseiten bauen und Fragen beantworten. Und reden kannst du mit mir auch über alles andere.']],
  [/^(tschüss|tschau|ciao|bye|bis (später|bald|morgen|dann)|gute nacht|schlaf gut|mach'?s gut)( juno)?$/, n => [`Bis bald${n}.`, `Bis dann${n}.`, `Mach's gut${n}.`]],
  [/^(du bist|das (ist|war)) (echt |richtig |so |sehr )?(super|toll|klasse|cool|krass|stark|gut|genial|der beste|die beste|spitze|mega)$|^gut gemacht$|^(sehr |richtig )?(gut|stark|nice|geil|mega|perfekt|super)$/, () => ['Danke.', 'Freut mich.', 'Danke, das höre ich gern.']],
  [/^(du bist|das (ist|war)) (echt |richtig |so |sehr )?(dumm|blöd|doof|schlecht|scheiße|mist|falsch|nutzlos)$|^du (verstehst|kannst|checkst) (mich |das |es )?(nicht|nichts|gar nichts)$|^das stimmt nicht$/, () => ['Das war mein Fehler. Sag mir kurz, was du genau wolltest, dann mache ich es richtig.']],
  [/witz/, () => ['Warum können Geister so schlecht lügen? Weil man durch sie hindurchsieht.', 'Was macht ein Pirat am Computer? Er drückt die Enter-Taste.', 'Treffen sich zwei Magnete. Sagt der eine: Was soll ich heute bloß anziehen?']],
];
function smalltalk(q, name = '', pick = l => l[Math.floor(Math.random() * l.length)]) {
  const s = q.toLowerCase().replace(/[.!?,;:]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!s || s.length > 60 || /witz/.test(s) && !/^(erzähl|sag|mach|kennst|noch)\b.{0,25}witz|^witz$/.test(s)) return null;
  const hit = TALK.find(([r]) => r.test(s)); return hit ? pick(hit[1](name ? ', ' + name : '')) : null;
}
// ---- typing mistakes: an unknown word becomes the most likely known one
const TERMS = 'mechanisch mechanische mechanischer mechanischen roboter roboterstimme jarvis witz stimme rabatt provision marge erinnere erinner aufgabe aufgaben netto brutto einkauf verkauf gewonnen verloren umsatz fixkosten verkaufsbericht pipeline fass fasse große mach mache schreib schreibe erstelle erstell sortiere sortier lösche lösch tabelle tabellen spalte spalten zeile zeilen summe angebot preisangebot kostenvoranschlag rechnung mail mails email webseite website schrift schriftart schreibschrift andere anderen übersetze übersetzen zusammen zusammenfassen zusammenfassung zusammenfügen erkläre erklär beantworte antworte merk wetter kunde kunden preis preise plan wochenplan datei dateien excel diagramm gesamt bezahlt offen auto termin euro mwst mehrwertsteuer kyrillisch griechisch'.split(' ');
const KEYS = ['1234567890ß', 'qwertzuiopü', 'asdfghjklöä', 'yxcvbnm'], SPOT = {}; KEYS.forEach((r, y) => [...r].forEach((c, x) => SPOT[c] = [x + y * .4, y]));
const near = (a, b) => { const p = SPOT[a], q = SPOT[b]; return !!p && !!q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.6; }, bare = { ä: 'a', ö: 'o', ü: 'u', ß: 's' };
function slip(a, b, max) { // how far a typed word is from a real one; a neighbouring key, swapped or doubled letters count less
  let p2 = null, p = [0]; for (let y = 1; y <= b.length; y++) p[y] = y;
  for (let x = 1; x <= a.length; x++) {
    const q = [x]; let low = x;
    for (let y = 1; y <= b.length; y++) {
      const s = a[x - 1], t = b[y - 1], c = s === t ? 0 : bare[s] === t || bare[t] === s ? .3 : near(s, t) ? .6 : 1;
      q[y] = Math.min(p[y - 1] + c, p[y] + (s === a[x - 2] || near(s, a[x - 2]) || near(s, a[x]) ? .7 : 1), q[y - 1] + (t === b[y - 2] ? .5 : .75), x > 1 && y > 1 && s === b[y - 2] && a[x - 2] === t ? p2[y - 2] + .6 : 99); low = Math.min(low, q[y]);
    }
    if (low > max) return 99; p2 = p; p = q;
  }
  return p[b.length];
}
let RANK = null;
function mend(q, extra = [], words = typeof WORDS === 'undefined' ? [] : WORDS) { // -> the sentence as it was meant; names, quotes, addresses and pasted text stay as they are
  if (q.length > 300 || !words.length) return q;
  RANK ||= new Map(words.map((w, i) => [w, i])); const own = new Set([...TERMS, ...extra.flatMap(x => String(x).toLowerCase().split(/[^a-zäöüß]+/)).filter(x => x.length > 2)]);
  const end = q.search(/:\s|\n/), head = end < 0 ? q : q.slice(0, end), tail = end < 0 ? '' : q.slice(end);
  return head.replace(/[„“"][^“”"]*[“”"]|\S*[@/\\\d]\S*|\p{L}+/gu, (w, at) => {
    const l = w.toLowerCase(); if (!/^[a-zäöüß]{3,24}$/.test(l) || RANK.has(l) || own.has(l)) return w;
    const name = w[0] !== l[0] && at > 0 && !/[.!?]\s*$/.test(head.slice(0, at)), max = l.length < 4 ? .7 : l.length < 6 ? 1.3 : l.length < 9 ? 1.9 : 2.3; let best = '', score = 99;
    const look = (c, bonus) => { if (Math.abs(c.length - l.length) > 2) return; const d = slip(l, c, max); if (d <= max && d + bonus < score) { score = d + bonus; best = c; } };
    for (const c of own) look(c, -.6);
    if (!name) words.forEach((c, i) => look(c, Math.log(i + 1) / Math.log(words.length) * .8)); // a capital letter may be a name, so it only becomes one of Juno's own words
    if (!best) return w; return w[0] !== l[0] ? best[0].toUpperCase() + best.slice(1) : best;
  }) + tail;
}
// </logic4>
