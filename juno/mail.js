// The person's own mailbox. The app password stays on this device and goes to Juno's server only for the moment of reading or sending.
const MAILBOX = { outlook: ['Outlook, Hotmail, Microsoft 365', 'Du meldest dich direkt bei Microsoft an, ohne App-Passwort. Etwa einmal am Tag fragt Microsoft neu nach.'], gmail: ['Gmail', 'Google-Konto → Sicherheit → Bestätigung in zwei Schritten einschalten, dann „App-Passwörter“ öffnen.'], icloud: ['iCloud', 'account.apple.com → Anmeldung und Sicherheit → „App-spezifische Passwörter“. Lesen geht direkt, zum Senden öffnet sich deine Mail-App.'], gmx: ['GMX', 'In den GMX-Einstellungen „POP3/IMAP“ erlauben. Mit Zwei-Faktor brauchst du ein App-Passwort.'], webde: ['WEB.DE', 'In den WEB.DE-Einstellungen „POP3/IMAP“ erlauben. Mit Zwei-Faktor brauchst du ein App-Passwort.'], ionos: ['IONOS', 'Das Passwort deines E-Mail-Postfachs.'], strato: ['STRATO', 'Das Passwort deines E-Mail-Postfachs.'], tonline: ['T-Online', 'Das „Passwort für E-Mail-Programme“ aus dem Telekom-Kundencenter.'] };
const RECEIPT = 'Guten Tag,\n\nvielen Dank für Ihre Anfrage. Sie ist bei uns eingegangen und in Bearbeitung. Wir melden uns so bald wie möglich.\n\nViele Grüße';
// <logic5> pure, checked by test.mjs
const due = (mails, rule, me) => { // which new mails get the confirmation the person ordered: real requests, once per sender, never robots
  const out = [], done = new Set(rule.done || []); let left = rule.left;
  for (const m of [...mails].sort((a, b) => a.uid - b.uid)) { const f = m.from.toLowerCase(); if (left < 1) break; if (m.uid < rule.from || m.auto || !f || f === me.toLowerCase() || done.has(f) || !rule.all && !/anfrage|angebot|preis|kost|auftrag|bestell|termin|interess|buch|brauche|hätte gern/i.test(m.subject + ' ' + m.text)) continue; done.add(f); left--; out.push(m); }
  return out;
};
const nextN = q => { const m = /(?:nächsten?|kommenden)\s+(\d{1,2}|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)\s+(?:\S+\s+)?(?:angebote?|preisangebote?|anfragen?|aufträge|mails?|e-?mails?|kunden)/i.exec(q); return m && /nimm|annehm|bestätig|antwort|beantwort|sag/i.test(q) ? Math.min(50, Number(m[1]) || ['zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'].indexOf(m[1].toLowerCase()) + 2) : 0; };
const askInbox = q => /\b(neue|ungelesene|letzte[n]?|meine)\s+(e-?)?(mails?|post)\b|posteingang|postfach|(schau|guck|check|prüf|zeig)\S*\s.*\b(e-?)?mails?\b/i.test(q) && !/schreib|beantwort|entwurf/i.test(q);
const byName = (mails, q) => { const s = ' ' + q.toLowerCase().replace(/[^\p{L}\d@.]+/gu, ' ') + ' '; return mails.find(m => !m.auto && [m.name, ...m.name.split(/\s+/), m.from].some(n => n.length > 2 && s.includes(' ' + n.toLowerCase() + ' '))); };
const findIn = q => { const m = /^(?:juno,? )?(?:bitte )?(?:such|find|zeig)\w*\s+(?:mir |mal |bitte |nach |die |alle |meine |eine |der )*(?:e-?)?mails?\s+(?:von|vom|über|mit|zu|nach|wegen|an)\s+(?:der |dem |den |firma |frau |herrn? )*(.{2,60}?)[?.!]*$/i.exec(q); return m ? m[1].trim() : ''; };
const holiday = q => { // "ich bin bis 5.1. im Urlaub" or "traust du dir zu, im Urlaub meine Mails zu checken?"
  if (!/urlaub|verreis|ferien|abwesen|im ausland/i.test(q) || !/\bmails?\b|e-?mails?|nachrichten|postfach|\bbis\b|vertret|übernimm|kümmer/i.test(q) || /schreib|tabelle|plan\b|angebot/i.test(q)) return null;
  const m = /\bbis\s+(?:zum\s+|einschließlich\s+)?(.{3,25})/i.exec(q), t = m && when('bis ' + m[1].replace(/\s+(im|in|bin|weg|und|kannst|check).*$/i, '')); return { until: t?.due || '', ask: /traust|trau|kannst|könntest|schaffst|\?/i.test(q) && !t?.due };
};
// </logic5>
const JunoMail = (() => {
  const box = () => { try { return JSON.parse(local.get('mail') || 'null'); } catch { return null; } }, rule = () => { try { return JSON.parse(local.get('mailRule') || 'null'); } catch { return null; } };
  const setRule = r => { if (r) local.set('mailRule', JSON.stringify(r)); else try { localStorage.removeItem('juno.mailRule'); } catch {} };
  let mails = [], next = 0, busyNow = null, error = '', open = 0;
  const call = (body, b = box()) => b.provider === 'outlook' ? Outlook.call(body) : window.JUNO_AI({ provider: b.provider, user: b.user, pass: b.pass, ...body }, undefined, 'juno-mail');
  const why = e => e?.code === 'again' ? 'Melde dich in den Einstellungen neu bei Microsoft an.' : e?.code === 'login' ? 'Adresse oder App-Passwort stimmt nicht.' : e?.status === 404 ? 'Der Mail-Anschluss ist noch nicht freigeschaltet.' : 'Das Postfach ist gerade nicht erreichbar.';
  const load = () => busyNow ||= (async () => { // one reader at a time, also across open windows
    const b = box(); if (!b) return;
    try {
      const r = await call({ action: 'read', since: next }); if (box()?.user !== b.user) return;
      mails = [...r.mails.filter(m => !mails.some(x => x.uid === m.uid)), ...mails].sort((a, c) => c.uid - a.uid).slice(0, 40); next = r.next || next; error = '';
      if (r.canSend !== b.canSend) local.set('mail', JSON.stringify({ ...b, canSend: r.canSend }));
      const act = async () => {
        const u = rule(); if (u?.until && iso(new Date()) > u.until) { setRule(null); return toast('Dein Urlaubs-Modus ist zu Ende. Frag Juno: Was war im Urlaub los?'); } if (!u?.left || !r.canSend) return;
        for (const m of due(mails, u, b.user)) {
          const n = rule(); if (!n?.left) return; setRule({ ...n, left: n.left - 1, done: [...(n.done || []), m.from.toLowerCase()] }); // counted first, so a crash can never send twice
          await call({ action: 'send', to: m.from, subject: 'Re: ' + m.subject.replace(/^(re|aw):\s*/i, ''), text: n.text, reply: m.id, auto: true }); m.done = true; toast(`Beantwortet: ${m.name || m.from}`);
        }
      };
      await (navigator.locks ? navigator.locks.request('juno-mail', act) : act());
    } catch (e) { error = why(e); }
  })().finally(() => { busyNow = null; if (view === 'mail') draw(); paint(); });
  const tick = () => { if (!document.hidden && box()) load(); };
  const send = async m => { const f = get(m.datei, 'file'); let file; if (f) { const data = await niceXlsx(f), url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(new Blob([data])); }); file = { name: f.title + '.xlsx', data: url.split(',')[1] }; } await call({ action: 'send', to: m.an.trim(), subject: m.betreff, text: m.text, file }); };
  const start = q => { startChat(); $('q').value = q; size(); };
  function list() {
    const L = $('mailList'), b = box(); $('mailOn').hidden = !!b; $('mailTop').hidden = !b; if (!b) return L.replaceChildren();
    const u = rule(); $('mailInfo').textContent = error || (busyNow ? 'Schaut nach neuen Mails …' : `${b.user}${u?.until ? ` · Urlaub bis ${de(u.until)}` : u?.left ? ` · die nächsten ${u.left} Anfragen werden bestätigt` : ''}`);
    L.replaceChildren(mails.length ? card(mails.map(m => { const r = line({ title: m.name || m.from }, `${m.done ? 'Beantwortet · ' : ''}${m.subject || 'Ohne Betreff'} · ${day(m.at)}`, 'mail', () => show1(m.uid)); if (!m.seen) r.classList.add('newM'); return r; })) : el('p', 'none', busyNow ? '' : 'Keine Mails aus den letzten 7 Tagen.'));
  }
  function show1(uid) {
    const m = mails.find(x => x.uid === uid); if (!m) return; open = uid; $('msT').textContent = m.subject || 'Ohne Betreff'; $('msF').textContent = `${m.name ? m.name + ', ' : ''}${m.from}`; $('msB').textContent = m.text || '(kein Text)';
    $('msA').replaceChildren(...m.files.map(f => { const b = el('button', 'pill wide', `${f.name} in Juno öffnen`); b.onclick = async () => {
      try { const r = await readFile(new File([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], f.name)), ids = (Array.isArray(r) ? r : []).map(x => { const { cut, ...t } = x.t, d = JSON.stringify(t); if (d.length > 380000) throw 'Die Tabelle ist zu groß für Juno.'; return put({ id: newId(), k: 'file', type: 'table', title: x.title, cust: '', at: 0, data: d, prev: '' }).id; }); if (!ids.length) throw 'In der Datei ist keine Tabelle.'; close($('ms')); draw(); openFile(ids[0]); } catch (e) { toast(typeof e === 'string' ? e : 'Die Datei lässt sich nicht lesen.'); }
    }; return b; })); $('ms').showModal();
  }
  function order(n) { // the person releases a number of confirmations, with the exact text in view
    const b = box(); if (!b?.canSend) return toast(b ? 'Von iCloud kann Juno nicht selbst senden. Nimm dafür ein anderes Postfach.' : 'Verbinde zuerst dein Postfach in den Einstellungen.'); const text = $('mRt').value.trim() || RECEIPT;
    ask(`Nächste ${n} Anfragen bestätigen?`, `Juno schickt dann ohne weitere Nachfrage an jeden Absender einmal diesen Text:\n\n${text}\n\nDas ist nur eine Eingangsbestätigung, kein Auftrag wird angenommen. Es klappt, solange Juno offen ist.`, async () => { await busyNow; await load(); if (error) return toast(error); setRule({ left: n, from: next, text, done: [] }); local.set('mailText', text); paint(); draw(); }, 'Einschalten');
  }
  const de = d => new Date(d + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }), clean = s => String(s).replace(/[*_\[\]`<>#|]/g, '');
  function away(until) { // every real sender gets one notice until that day
    const b = box(); if (!b?.canSend) return toast(b ? 'Von iCloud kann Juno nicht selbst senden. Stell die Abwesenheit bei iCloud ein.' : 'Verbinde zuerst dein Postfach in den Einstellungen.');
    const text = `Guten Tag,\n\nvielen Dank für Ihre Nachricht. Ich bin bis einschließlich ${de(until)} nicht erreichbar und melde mich danach bei Ihnen.\n\nViele Grüße`;
    ask(`Urlaub bis ${de(until)}?`, `Juno schickt dann ohne weitere Nachfrage an jeden Absender einmal:\n\n${text}\n\nWerbung und automatische Mails bekommen nichts. Es klappt nur, solange Juno offen ist.`, async () => { await busyNow; await load(); if (error) return toast(error); setRule({ left: 300, all: true, until, from: next, text, done: [] }); local.set('mailAway', String(next)); paint(); draw(); toast('Urlaubs-Modus ist an.'); }, 'Einschalten');
  }
  async function find(q) { const b = box(), r = await call({ action: 'find', q }); if (box()?.user !== b.user) return []; mails = [...mails, ...r.mails.filter(m => !mails.some(x => x.uid === m.uid))].sort((a, c) => c.uid - a.uid).slice(0, 80); return r.mails; }
  async function chat2(q) {
    const h = holiday(q), f = findIn(q), back = /was (war|ist|gab es).*(urlaub|passiert|verpasst|los)|hab ich (etwas|was) verpasst/i.test(q) && /urlaub|mail|verpasst/i.test(q); if (!h && !f && !back) return null; if (!box()) return 'Dafür muss dein Postfach verbunden sein. Das geht unter „Einstellungen“ → „E-Mails“.';
    if (h?.ask) return 'Ja, das meiste traue ich mir zu:\n\n- jedem Absender einmal schreiben, dass du weg bist\n- Werbung und automatische Mails aussortieren\n- dir danach zeigen, was wichtig war, und Antworten vorbereiten\n\nZusagen, Preise und Aufträge entscheide ich nicht, die bleiben für dich liegen. Und ich arbeite nur, solange Juno offen ist. Für die Zeit mit geschlossener App stell zusätzlich die Abwesenheitsnotiz bei deinem Mail-Anbieter ein.\n\nSag mir einfach: „Ich bin bis 5.1. im Urlaub“.';
    if (h) { if (!h.until) return 'Bis wann bist du weg? Schreib zum Beispiel: „Ich bin bis 5.1. im Urlaub“.'; if (h.until < iso(new Date())) return 'Das Datum liegt in der Vergangenheit.'; setTimeout(() => away(h.until), 300); return `Alles klar, Urlaub bis ${de(h.until)}. Prüf den Text und schalte es ein.`; }
    if (f) { let l; try { l = await find(f); } catch (e) { return why(e); } return l.length ? `Gefunden zu „${clean(f)}“:\n\n${l.slice(0, 10).map(m => `- **${clean(m.name || m.from)}**, ${day(m.at)}: ${clean(m.subject) || 'Ohne Betreff'}`).join('\n')}\n\nUnter „E-Mails“ kannst du sie öffnen.` : `Zu „${clean(f)}“ finde ich im Posteingang nichts.`; }
    await load(); if (error) return error; const since = Number(local.get('mailAway')) || 0; let l; try { l = (await call({ action: 'read', since })).mails; } catch (e) { return why(e); } mails = [...mails, ...l.filter(m => !mails.some(x => x.uid === m.uid))].sort((a, c) => c.uid - a.uid).slice(0, 80); const real = l.filter(m => !m.auto), hot = real.filter(m => /anfrage|angebot|auftrag|bestell|rechnung|mahnung|frist|dringend|wichtig|termin|kündig|beschwer/i.test(m.subject + ' ' + m.text)), rest = real.filter(m => !hot.includes(m)), li = x => x.slice(0, 10).map(m => `- ${clean(m.name || m.from)}: ${clean(m.subject) || 'Ohne Betreff'}`).join('\n');
    return [`${real.length} ${real.length === 1 ? 'Mail' : 'Mails'} von Menschen, ${l.length - real.length} Werbung oder automatisch.`, hot.length && `**Wichtig, zuerst ansehen**\n\n${li(hot)}`, rest.length && `**Sonst noch**\n\n${li(rest)}`, 'Ich sehe dabei nur die neuesten 15 Mails, schau bei mehr auch selbst ins Postfach.'].filter(Boolean).join('\n\n');
  }
  function paint() {
    const b = box(), u = rule(); if (!$('mBox')) return; $('mBox').hidden = !!b; $('mBoxOn').hidden = !b; if (b) { $('mWho').textContent = b.user; $('mState').textContent = error || `${MAILBOX[b.provider]?.[0]} verbunden`; } $('mRe').hidden = b?.provider !== 'outlook' || !error; $('mRn').textContent = u?.until ? `Urlaub bis ${de(u.until)}` : u?.left ? `Noch ${u.left}` : 'Aus'; $('mRoff').hidden = !u?.left;
  }
  addEventListener('DOMContentLoaded', () => {
    const P = $('mP'); P.append(...Object.entries(MAILBOX).filter(([k]) => k !== 'outlook' || MS_ID || window.JUNO_MS_ID).map(([k, v]) => { const o = el('option', '', v[0]); o.value = k; return o; })); P.value = 'gmail'; const tip = () => { const ms = P.value === 'outlook'; $('mTip').textContent = MAILBOX[P.value][1]; $('mU').hidden = $('mW').hidden = $('mHint').hidden = ms; $('mU').required = $('mW').required = !ms; $('mGo').textContent = ms ? 'Mit Microsoft anmelden' : 'Verbinden'; }; P.onchange = tip; tip(); $('mRt').value = local.get('mailText') || RECEIPT;
    $('mForm').onsubmit = async e => {
      e.preventDefault(); if (P.value === 'outlook') return Outlook.login(); const b = { provider: P.value, user: $('mU').value.trim(), pass: P.value === 'gmail' || P.value === 'icloud' ? $('mW').value.replace(/\s/g, '') : $('mW').value }; $('mGo').disabled = true; $('mMsg').textContent = 'Verbindet …';
      try { const r = await call({ action: 'read', since: 0 }, b); local.set('mail', JSON.stringify({ ...b, canSend: r.canSend })); mails = r.mails; next = r.next; error = ''; $('mW').value = ''; $('mMsg').textContent = ''; toast('Dein Postfach ist verbunden.'); } catch (x) { $('mMsg').textContent = why(x); } $('mGo').disabled = false; paint(); draw();
    };
    $('mOff').onclick = () => ask('Postfach trennen?', 'Juno vergisst Adresse und App-Passwort auf diesem Gerät. Deine Mails bleiben im Postfach.', () => { for (const k of ['mail', 'mailRule']) try { localStorage.removeItem('juno.' + k); } catch {} mails = []; next = 0; error = ''; paint(); draw(); }, 'Trennen');
    $('mRe').onclick = () => Outlook.login();
    $('mR5').onclick = () => order(5); $('mRoff').onclick = () => { setRule(null); paint(); draw(); };
    $('mailCon').onclick = () => { go('more'); setting('mail'); }; $('mailNew').onclick = () => { load(); list(); };
    $('msR').onclick = () => { const m = mails.find(x => x.uid === open); close($('ms')); start(`Beantworte diese E-Mail von ${m.from}: ${m.subject}\n\n${m.text.slice(0, 5500)}`); send_(); };
    $('msO').onclick = () => { const m = mails.find(x => x.uid === open), n = m.name || m.from; close($('ms')); if (!all('cust').some(c => c.title === n)) put({ id: newId(), k: 'cust', title: n.slice(0, 80), at: 0, info: m.from }); start(`Angebot für ${n}: `); $('q').focus(); };
    Outlook.returned().then(ok => { if (ok) { go('more'); setting('mail'); } paint(); tick(); }); setInterval(tick, 18e4); document.addEventListener('visibilitychange', tick);
  });
  const send_ = () => window.send();
  return { chat: chat2, away, box, list, load, send, order, get mails() { return mails; }, get error() { return error; } };
})();
