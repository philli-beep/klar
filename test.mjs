// node test.mjs <index.html> : checks the pure helpers between // <logic> and // </logic>
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(process.argv[2], 'utf8');
const logic = src.slice(src.indexOf('// <logic>'), src.indexOf('// </logic>'));
const { rules, phrase, fit, cleanReply, ymd } = new Function(logic + '; return { rules, phrase, fit, cleanReply, ymd };')();

const now = new Date(2026, 11, 20, 12, 0); // Sunday 20 Dec 2026, 12:00
const T = '2026-12-20', MON = '2026-12-21';
const run = (cmd, text, known = [], sel = T, at = now) => cleanReply(rules(cmd, text, known, sel, at), known);
const brief = l => l.map(i => `${i.date} ${i.time || '-'} ${i.title}`).sort();

// the two examples the app shows
assert.deepEqual(brief(run('', 'Morgen 16 Uhr Training, davor Hausaufgaben und Zimmer aufräumen').add),
  [`${MON} 14:00 Hausaufgaben`, `${MON} 15:00 Zimmer aufräumen`, `${MON} 16:00 Training`]);
assert.deepEqual(brief(run('', 'Heute für Mathe lernen, einkaufen und um 19 Uhr Essen mit der Familie').add),
  [`${T} 12:15 Für Mathe lernen`, `${T} 13:15 Einkaufen`, `${T} 19:00 Essen mit der Familie`]);

// phrases: dates, times, durations, important, and things that are not a time
assert.deepEqual(phrase('am Freitag um 9.30 Uhr Zahnarzt', T), { imp: true, date: '2026-12-25', time: '09:30', title: 'Zahnarzt' });
assert.deepEqual(phrase('übermorgen 2 Std lernen', T), { imp: false, min: 120, date: '2026-12-22', title: 'Lernen' });
assert.deepEqual(phrase('24.12. Geschenke einpacken!', T), { imp: true, date: '2026-12-24', title: 'Geschenke einpacken' });
assert.deepEqual(phrase('am 3.1 Koffer packen', T), { imp: false, date: '2027-01-03', title: 'Koffer packen' });
assert.deepEqual(phrase('5 Seiten lesen', T), { imp: false, title: '5 Seiten lesen' });
assert.equal(phrase('31.2. Unsinn', T).date, undefined);
assert.equal(phrase('25 Uhr Quatsch', T).time, undefined);

// nothing overlaps, nothing lands in the past or after 22:00
const busy = [{ id: 'a', title: 'Schule', date: T, time: '12:30', min: 120, done: false, imp: false }];
assert.deepEqual(brief(run('', 'Aufräumen', busy).add), [`${T} 14:45 Aufräumen`]);
assert.deepEqual(brief(run('', 'Aufräumen', [], T, new Date(2026, 11, 20, 21, 40)).add), [`${T} - Aufräumen`]);
assert.equal(fit([[600, 660]], 45, 590), 675);
assert.deepEqual(brief(run('', '16 Uhr Training, danach duschen und essen', [], MON).add), [`${MON} 16:00 Training`, `${MON} 17:15 Duschen`, `${MON} 18:15 Essen`]);

// buttons
const plan = [
  { id: 'x', title: 'Vokabeln', date: T, time: '', min: 0, done: false, imp: false },
  { id: 'y', title: 'Referat', date: T, time: '', min: 0, done: false, imp: true },
  { id: 'z', title: 'Frühstück', date: T, time: '09:00', min: 30, done: false, imp: false },
  { id: 'w', title: 'Kino', date: T, time: '20:00', min: 120, done: false, imp: false },
];
assert.deepEqual(brief(run('slot', '', plan).change), [`${T} 12:15 Referat`, `${T} 13:15 Vokabeln`]);
assert.deepEqual(brief(run('replan', '', plan).change), [`${T} 12:15 Referat`, `${T} 13:15 Frühstück`, `${T} 14:00 Vokabeln`]);
assert.deepEqual(brief(run('tomorrow', '', plan).change).map(s => s.slice(0, 10)), [MON, MON, MON, MON]);
assert.match(run('important', '', plan).note, /^Wichtig: Referat \(heute\)\.$/);
assert.equal(run('slot', '', plan, '2026-12-19').change.length, 0);
assert.equal(run('advise', '', plan).note, '4 Einträge offen, davon 1 wichtig.\nAm wichtigsten: „Referat“. Halt dir dafür Zeit frei.\nLos geht es um 09:00 mit „Frühstück“.\n2 Einträge ohne Uhrzeit: Tipp auf „Planen“, dann bekommen sie einen Platz.');
const clash = [{ ...plan[2], time: '19:30', min: 60 }, plan[3]];
assert.match(run('advise', '', clash).note, /„Frühstück“ \(19:30\) und „Kino“ \(20:00\) überschneiden sich/);
assert.equal(run('advise', '', []).change.length + run('advise', '', []).add.length, 0);

// moving by text, questions, nonsense
assert.deepEqual(brief(run('', 'Verschiebe das Kino auf morgen 18 Uhr', plan).change), [`${MON} 18:00 Kino`]);
assert.equal(run('', 'Verschiebe Zirkus auf morgen', plan).change.length, 0);
assert.equal(run('', 'Was steht morgen an?', plan).add.length, 0);
assert.match(run('', 'Was steht heute an?', plan).note, /^Heute:\n09:00 Frühstück\n20:00 Kino\nohne Zeit /);
assert.equal(run('', 'Was steht am Freitag an?', []).note, 'Fr., 25.12. steht nichts an.');
assert.equal(run('', 'Wann habe ich heute Zeit?', plan).note, 'Frei heute: 12:00 bis 20:00.');
assert.match(run('', 'Was ist morgen wichtig?', plan).note, /^Wichtig: Referat \(heute\)/);
assert.match(run('', 'Wie schaffe ich das heute?', plan).note, /^4 Einträge offen, davon 1 wichtig/);
assert.match(run('', 'Hallo', plan).note, /^Hallo!/);
assert.deepEqual(brief(run('', 'Wasser kaufen', []).add), [`${T} 12:15 Wasser kaufen`]); // not a question
assert.deepEqual(run('', 'und dann', plan), { add: [], change: [], remove: [], note: '' });
console.log('all checks passed');
