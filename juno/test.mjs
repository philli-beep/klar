// node juno/test.mjs : checks the pure helpers in local.js
import { readFileSync } from 'node:fs';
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
const K = new Function(app.slice(app.indexOf('const colName ='), app.indexOf('function norm(o)')) + sheet.slice(sheet.indexOf('// <logic3>'), sheet.indexOf('// </logic3>')) + sk + '; return { fonts, offer, mergeTables, overview, lesson, wants, readMail, tableText, calc, table };')();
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
console.log('ok');
