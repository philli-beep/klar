// node juno/test.mjs : checks the pure helpers in local.js
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('local.js', import.meta.url), 'utf8');
const { intent, sum, topic, page } = new Function(src.slice(src.indexOf('// <logic2>'), src.indexOf('// </logic2>')) + '; return { intent, sum, topic, page };')();
for (const [q, k] of [['Mach mir eine Webseite für meinen Friseur', 'web'], ['bau mir ein kleines Spiel', 'web'], ['Mach eine Tabelle für Einkauf', 'table'], ['Mach einen Spielplan', 'table'], ['Schreib ein Angebot für eine Webseite', 'text'], ['Was ist eine Webseite?', 'chat'], ['Erzähl mir einen Witz', 'chat'], ['Übersetze ins Englische: Guten Morgen', 'chat']]) assert.equal(intent(q), k, q);
for (const [q, k] of [['Was ist 12 mal 38?', '12*38'], ['15% von 230', '15/100*230'], ['1.200 * 3', '1200*3'], ['100 plus 19 %', '100*(1+19/100)'], ['3,5 x 2 =', '3.5*2'], ['wie viel ist (4+6)/2', '(4+6)/2'], ['24.12.-26.12.', null], ['0170-123456', null], ['Was ist 5?', null], ['Was ist Berlin', null]]) assert.equal(sum(q), k, q);
for (const [q, k] of [['Wer hat das Telefon erfunden?', 'Telefon erfunden'], ['Erklär mir einfach: Photosynthese', 'Photosynthese'], ['Wie hoch ist der Eiffelturm?', 'hoch Eiffelturm'], ['Wer bist du?', ''], ['Was soll ich heute kochen?', ''], ['Schreib mir ein Gedicht', '']]) assert.equal(topic(q), k, q);
assert.equal(page('```html\n<!DOCTYPE html><html><body>x</body></html>\n```'), '<!DOCTYPE html><html><body>x</body></html>');
assert.equal(page('<!DOCTYPE html><html><script>let a ='), '');

// what skills.js does, with the app's own table code around it
const app = readFileSync(new URL('index.html', import.meta.url), 'utf8'), sheet = readFileSync(new URL('sheet.js', import.meta.url), 'utf8'), sk = readFileSync(new URL('skills.js', import.meta.url), 'utf8');
const K = new Function(app.slice(app.indexOf('const colName ='), app.indexOf('function norm(o)')) + sheet.slice(sheet.indexOf('// <logic3>'), sheet.indexOf('// </logic3>')) + sk + '; return { fonts, offer, mergeTables, overview, lesson, wants, readMail, tableText, calc, table, smalltalk, tidy };')();
const f = q => K.fonts(q);
assert.equal(f('Schreib mir Auto auf einer anderen Schrift').word, 'Auto'); assert.ok(f('Schreib mir Auto auf einer anderen Schrift').list.length > 8);
assert.deepEqual(f('schreib „Müller“ in Schreibschrift').list, [['Schreibschrift', '𝓜𝓾̈𝓵𝓵𝓮𝓻']]);
assert.deepEqual(f('Schreib Auto in kyrillischer Schrift').list, [['Kyrillisch', 'Ауто']]); assert.equal(f('Mach eine Tabelle mit fetter Schrift'), null); assert.equal(f('Schreib mir ein Gedicht'), null);
const last = o => K.calc(K.table(o.t)).at(-1)[3];
let o = K.offer('Mach ein Angebot für Müller: 3 Fenster putzen je 25€, 2,5 Stunden Arbeit à 40 €, Anfahrt 19,90€'); assert.equal(o.who, 'Müller'); assert.equal(last(o), 194.9); assert.deepEqual(o.t.rows[2].slice(0, 3), ['Anfahrt', 1, 19.9]);
o = K.offer('Preisangebot für Frau Weber: 10 Stühle je 1.200 € und Lieferung 50 €, mit 19% MwSt'); assert.equal(o.who, 'Frau Weber'); assert.equal(last(o), 14339.5); assert.equal(o.t.rows.length, 5);
assert.equal(K.offer('Angebot für Müller: 10 Stühle für 1.200 €').unclear, '10 Stühle für 1.200 €'); assert.equal(K.offer('Angebot für Müller: 3 Fenster und 2 Türen für 80€'), null); assert.equal(K.offer('Angebot für Müller: 3 Fenster je 80€, 10% Rabatt'), null); assert.equal(K.offer('Schreib ein Angebot für eine Webseite'), null);
const a = K.table({ cols: ['Kunde', 'Betrag €'], rows: [['A', 10], ['B', 20], ['Gesamt', '=SUM(B2:B3)']] }), b = K.table({ cols: ['Datum', 'kunde'], rows: [['1.2.', 'C']] });
assert.deepEqual(K.mergeTables([{ title: 'x', t: a }, { title: 'y', t: b }]).t, { cols: ['Quelle', 'Kunde', 'Betrag €', 'Datum'], rows: [['x', 'A', 10, ''], ['x', 'B', 20, ''], ['y', 'C', '', '1.2.']] });
const of2 = K.table(K.offer('Angebot für Müller: Fenster 100€ und Tür 50€ mit MwSt').t); assert.equal(K.mergeTables([{ title: 'o', t: of2 }]).t.rows.length, 2); assert.match(K.overview('o', of2), /Summe: zusammen 150,00/);
assert.match(K.overview('x', a), /2 Einträge[\s\S]*zusammen 30,00 €/);
assert.equal(K.lesson('Merk dir, dass ich freitags nicht arbeite').note, 'Ich freitags nicht arbeite'); assert.ok(K.lesson('merk dir mein Passwort ist x').secret); assert.equal(K.lesson('Was ist Lernen?'), null); assert.match(K.lesson('Ab jetzt duze alle Kunden').note, /^Ab jetzt/);
assert.ok(K.wants.merge('mach eine große Tabelle über alles')); assert.ok(K.wants.sum('fass das mal zusammen')); assert.ok(K.wants.mail('Antworte auf diese Mail: Hallo')); assert.ok(!K.wants.mail('Was ist eine E-Mail?'));
assert.deepEqual(K.readMail('Betreff: Ihr Auftrag\n\nHallo', 'an max@firma.de'), { an: 'max@firma.de', betreff: 'Ihr Auftrag', text: 'Hallo' });
// typing mistakes
const W = new Function(readFileSync(new URL('words.js', import.meta.url), 'utf8') + '; return WORDS;')();
const M = new Function(app.slice(app.indexOf('const colName ='), app.indexOf('function norm(o)')) + sheet.slice(sheet.indexOf('// <logic3>'), sheet.indexOf('// </logic3>')) + sk + '; return mend;')();
for (const [a, b] of [['mach eine tabele für kunden', 'mach eine tabelle für kunden'], ['lösh alle die bezalt sind', 'lösch alle die bezahlt sind'], ['sotier nach datum', 'sortier nach datum'], ['wie hoch ist der eifelturm', 'wie hoch ist der eiffelturm'], ['wer hat das telefohn erfunden', 'wer hat das telefon erfunden'],
  ['schreib eine mail an Herrn Czerny', 'schreib eine mail an Herrn Czerny'], ['Was ist Minecraft?', 'Was ist Minecraft?'], ['schreib an kaya@firma.de', 'schreib an kaya@firma.de'], ['mach ein angebit für Kaya: 3 Fenstr je 5€', 'mach ein angebot für Kaya: 3 Fenstr je 5€'], ['schreib „suto“ in schrift', 'schreib „suto“ in schrift']]) assert.equal(M(a, [], W), b);
assert.equal(K.fonts(M('schreib mir suto auf eirnr anden scheft', [], W)).word, 'auto'); assert.match(M('mach das er auch flache wörter cersteht', [], W), /versteht$/);
// which mails get the confirmation the person ordered
const { due, nextN, askInbox, findIn, holiday } = new Function('const amount = 0;' + readFileSync(new URL('sales.js', import.meta.url), 'utf8').split('// </logic6>')[0] + (s => s.slice(s.indexOf('// <logic5>'), s.indexOf('// </logic5>')))(readFileSync(new URL('mail.js', import.meta.url), 'utf8')) + '; return { due, nextN, askInbox, findIn, holiday };')();
const ml = (uid, from, text, auto = false) => ({ uid, from, subject: '', text, auto }), box = [ml(4, 'a@x.de', 'Angebot bitte'), ml(9, 'a@x.de', 'Nochmal: Angebot?'), ml(5, 'news@x.de', 'Angebot der Woche', true), ml(6, 'ich@x.de', 'Angebot'), ml(7, 'b@x.de', 'Was kostet das?'), ml(8, 'c@x.de', 'Oma hat Geburtstag'), ml(1, 'alt@x.de', 'Angebot'), ml(10, 'd@x.de', 'Anfrage')];
assert.deepEqual(due(box, { left: 5, from: 4 }, 'Ich@x.de').map(m => m.uid), [4, 7, 10]); assert.deepEqual(due(box, { left: 1, from: 4 }, 'ich@x.de').map(m => m.uid), [4]); assert.equal(due(box, { left: 0, from: 1 }, 'ich@x.de').length, 0);
assert.equal(nextN('nimm die nächsten 5 Angebote an'), 5); assert.equal(nextN('bestätige die nächsten drei Anfragen'), 3); assert.equal(nextN('was mache ich die nächsten 5 Tage'), 0); assert.ok(askInbox('habe ich neue mails?')); assert.ok(!askInbox('schreib eine Mail an Max'));
// sales: figures checked by hand
const S6 = new Function(sk + readFileSync(new URL('sales.js', import.meta.url), 'utf8').split('// </logic6>')[0] + '; return { salesSum, when, newTask, stageIn, funnel };')(), MO = new Date(2026, 11, 21, 12);
for (const [q, k] of [['Einkauf 40€ Verkauf 100€ wie hoch ist die Marge', /Gewinn: 60,00 €.*60 %[\s\S]*150 %/], ['Einkaufspreis 60 €, ich will 40% Marge', /100,00 €/], ['EK 50 Euro mit 30% Aufschlag', /65,00 €/], ['20% Rabatt auf 500€', /400,00 €.*100,00 €/], ['10% Rabatt und 2% Skonto auf 1.000 €', /882,00 €/], ['von 500 auf 400 wieviel Rabatt', /20 % Rabatt/], ['5% Provision von 12.000 €', /600,00 €/], ['119 € brutto in netto', /Netto: 100,00/], ['wieviel sind 100€ netto in brutto', /Brutto: 119,00/], ['200 € plus 7% MwSt', /Brutto: 214,00/],
  ['mein Monatsziel ist 50000, geschafft habe ich 32000', /64 % geschafft.*18\.000,00 €[\s\S]*9 Werktage[\s\S]*2\.000,00/], ['Umsatz von 40.000 auf 50.000 gestiegen', /25 %/], ['20 Angebote und 5 Aufträge, wie ist die Quote', /25 %/], ['Break-even: Fixkosten 1000 €, Verkaufspreis 25 €, variable Kosten 5 €', /50 Stück/], ['Ziel 50k geschafft 60k', /Ziel erreicht: 120 %/], ['Umsatz 12.000 € bei 8 Kunden im Schnitt', /1\.500,00/]]) assert.match(S6.salesSum(q, MO) || 'NICHTS', k, q);
for (const q of ['Was ist eine Marge?', 'Wie hoch ist der Eiffelturm', 'Gib mir Rabatt', 'Schreib eine Mail wegen 20% Rabatt', 'Mein Ziel ist es, 3 Sprachen zu lernen']) assert.equal(S6.salesSum(q, MO), null, q);
assert.deepEqual(S6.when('Freitag Müller anrufen', MO), { due: '2026-12-25', title: 'Müller anrufen' }); assert.deepEqual(S6.when('am 3.1. Angebot nachfassen', MO), { due: '2027-01-03', title: 'Angebot nachfassen' }); assert.equal(S6.when('Montag Bericht', MO).due, '2026-12-28'); assert.equal(S6.when('in 2 Wochen anrufen', MO).due, '2027-01-04'); assert.equal(S6.when('31.2. x', MO).due, '');
assert.deepEqual(S6.newTask('Erinnere mich morgen an Müller anrufen', MO), { due: '2026-12-22', title: 'Müller anrufen' }); assert.equal(S6.newTask('Erinnerst du mich morgen?', MO), null); assert.equal(S6.newTask('Was sind Aufgaben', MO), null); assert.equal(S6.stageIn('Müller hat zugesagt'), 'gewonnen');
const fu = S6.funnel([{ stage: 'angebot', value: 1000 }, { stage: 'gewonnen', value: 500, wonAt: +MO }, { stage: 'gewonnen', value: 9, wonAt: 1 }, { stage: 'verloren', value: 7 }], MO); assert.equal(fu.likely, 500); assert.equal(fu.month, 500); assert.ok(Math.abs(fu.rate - 200 / 3) < 1e-9);
// voice
const { aloud, command, pickVoice } = new Function(readFileSync(new URL('voice.js', import.meta.url), 'utf8').split('// </logic7>')[0] + '; return { aloud, command, pickVoice };')();
assert.equal(aloud('**Neuer Preis: 1.400,00 €**\n\n- 20 %: −100,00 €\n- [Link](https://x.de)'), 'Neuer Preis: 1400 Euro. 20 Prozent: minus 100 Euro. Link'); assert.ok(aloud('Das ist ein Satz. '.repeat(90)).length < 760);
const byName = new Function(readFileSync(new URL('mail.js', import.meta.url), 'utf8').match(/const byName = .*;/)[0] + ' return byName;')();
assert.equal(byName([{ name: 'Max Berger', from: 'max@x.de' }], 'antworte Max, dass es morgen klappt')?.from, 'max@x.de'); assert.equal(byName([{ name: 'Max Berger', from: 'm@x.de' }], 'was ist das Maximum'), undefined);
assert.equal(command('Öffne meine Aufgaben').go, 'task'); assert.equal(command('geh zu E-Mails').go, 'mail'); assert.equal(command('mach dunkel').dark, true); assert.ok(command('Guten Morgen').brief); assert.equal(command('öffne eine Datei von Müller und lösche alles'), null); assert.equal(command('mach mir eine Tabelle'), null);
assert.equal(findIn('such mir alle Mails von Müller'), 'Müller'); assert.equal(findIn('finde die E-Mail über Rechnung 44?'), 'Rechnung 44'); assert.equal(findIn('Zeig mir meine Mails'), '');
assert.equal(holiday('Traust du dir zu, wenn ich im Urlaub bin, meine Mails zu checken?').ask, true); assert.match(holiday('Ich bin bis 5.1. im Urlaub').until, /-01-05$/); assert.equal(holiday('Schreib eine Mail, dass ich im Urlaub bin'), null); assert.equal(holiday('Wohin im Urlaub?'), null); assert.match(holiday('ich bin bis Freitag im Urlaub, check meine Mails').until, /^\d{4}/);
assert.deepEqual(due([ml(1, 'x@y.de', 'Hallo')], { left: 5, from: 0, all: true }, 'a@b.de').length, 1);
assert.equal(command('sprich als Mann').voice, 'm'); assert.equal(command('Mach eine weibliche Stimme').voice, 'w'); assert.equal(command('nimm eine andere Stimme').voice, 'x'); assert.equal(command('Schreib einen Text über meine Stimme und den Mann'), null);
const vo = [{ name: 'Alex', lang: 'en-US' }, { name: 'Anna', lang: 'de-DE' }, { name: 'Martin', lang: 'de-DE' }, { name: 'Rocko (Deutsch)', lang: 'de-DE', voiceURI: 'com.apple.eloquence.de-DE.Rocko' }]; assert.equal(pickVoice(vo, 'm').voice.name, 'Martin'); assert.equal(pickVoice(vo, 'w').voice.name, 'Anna'); assert.equal(pickVoice(vo.slice(0, 2), 'm').pitch, .7); assert.equal(pickVoice([], 'm').voice, null);
assert.deepEqual([pickVoice(vo, 'r').voice.name, pickVoice(vo, 'r').pitch], ['Rocko (Deutsch)', .8]); assert.deepEqual([pickVoice(vo.slice(0, 3), 'r').voice.name, pickVoice(vo.slice(0, 3), 'r').pitch, pickVoice(vo.slice(0, 3), 'r').rate], ['Martin', .5, .92]);
assert.equal(command('sprich mechanisch').voice, 'r'); assert.equal(command('mach eine Roboterstimme').voice, 'r'); assert.equal(command('rede wie Jarvis').voice, 'r'); assert.equal(command('schreib einen Text über Roboter und ihre Stimme'), null);
// small talk
const st = (q, n) => K.smalltalk(q, n, l => l[0]);
assert.equal(st('Hallo!', 'Phil'), 'Hallo, Phil. Was kann ich für dich tun?'); assert.equal(st('hey juno'), 'Hallo. Was kann ich für dich tun?'); assert.equal(st('Wie gehts dir?'), 'Gut, danke. Was brauchst du?'); assert.equal(st('danke dir'), 'Gern.'); assert.match(st('Wer bist du?'), /Juno/); assert.match(st('du bist dumm'), /mein Fehler/); assert.match(st('erzähl mir einen Witz'), /\?/);
for (const q of ['Hallo, mach mir eine Tabelle für Kunden', 'Danke, und jetzt sortier nach Datum', 'Wie geht Excel?', 'Schreib einen Witz in die Mail an Max', 'Was kannst du mir über Berlin sagen', 'gut']) assert.equal(st(q) === null || q === 'gut', true, q);
assert.equal(st('Wie geht das mit der Marge'), null); assert.equal(st('super Angebot für Müller: 3 Fenster je 5 €'), null);
// clean answers
assert.equal(K.tidy('Hallo Phil! Das ist eine gute Frage. Der Eiffelturm ist 330 Meter hoch. Ich hoffe, du hattest einen schönen Tag! 😊'), 'Der Eiffelturm ist 330 Meter hoch.');
assert.equal(K.tidy('Natürlich! Die Marge ist 60 %, das sind 1.200,50 € z. B. bei 3 Stück. Wenn du weitere Fragen hast, melde dich gerne. Viel Erfolg!'), 'Die Marge ist 60 %, das sind 1.200,50 € z. B. bei 3 Stück.');
assert.equal(K.tidy('Gerne!\n\n- Punkt eins\n- Ich hoffe, das bleibt\n\nLass mich wissen, ob das passt.'), '- Punkt eins\n- Ich hoffe, das bleibt'); assert.equal(K.tidy('Klar, das geht so: Öffne die Datei.'), 'Klar, das geht so: Öffne die Datei.'); assert.equal(K.tidy('Hallo!'), ''); assert.equal(K.tidy('Ich hoffe, das'), '');
// the mechanical voice really produces sound, of a sensible length and never too loud
const P8 = new Function(readFileSync(new URL('pico.js', import.meta.url), 'utf8').split('// </logic8>')[0] + '; return { picoEngine, picoText, metal };')();
const sayP = P8.picoEngine(await (await import('./pico/svoxpico.js')).default(), readFileSync(new URL('pico/de-DE_ta.bin', import.meta.url)), readFileSync(new URL('pico/de-DE_gl0_sg.bin', import.meta.url)));
const one = sayP(P8.picoText('Hallo, ich bin Juno.')), two = sayP(P8.picoText('Hallo, ich bin Juno. Die Marge liegt bei 42 Prozent, das Update ist da.')), ring = P8.metal(one);
assert.ok(one.length > 16000 && one.length < 16000 * 5); assert.ok(two.length > one.length * 2); assert.ok(one.some(x => Math.abs(x) > 3000)); assert.ok(ring.every(x => Math.abs(x) <= .9001)); assert.ok(ring.some(x => Math.abs(x) > .3));
assert.match(P8.picoText('Die Marge im Team <b>'), /Marsche im Tihm  b /); assert.equal(sayP(P8.picoText('Hallo, ich bin Juno.')).length, one.length);
// the build stamp must match the files, or apps that are still open would never notice a new version. Set it with: node juno/test.mjs --stamp
const here = new URL('.', import.meta.url), STAMP = /(const BUILD = ')\w*/, shell = readFileSync(new URL('index.html', here), 'utf8'), digest = createHash('sha256');
for (const f of readdirSync(here).filter(f => /\.(js|html)$/.test(f)).sort()) digest.update(f === 'index.html' ? shell.replace(STAMP, '$1') : readFileSync(new URL(f, here)));
const build = digest.digest('hex').slice(0, 10);
if (process.argv.includes('--stamp')) writeFileSync(new URL('index.html', here), shell.replace(STAMP, '$1' + build)); else assert.equal(STAMP.exec(shell)[0].slice(15), build, 'the files changed, run: node juno/test.mjs --stamp');
console.log('ok');
