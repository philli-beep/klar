// Outlook, Hotmail and Microsoft 365: Microsoft allows no app passwords, so the person signs in on Microsoft's own page and this device talks to Microsoft directly.
// The app's public ID from Microsoft's app registration (type "single page application"); it is no secret. Empty = not set up yet.
const MS_ID = '';
const Outlook = (() => {
  const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0/', G = 'https://graph.microsoft.com/v1.0/me', SCOPE = 'offline_access User.Read Mail.Read Mail.Send', back = () => location.origin + location.pathname, id = () => window.JUNO_MS_ID || MS_ID;
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), rnd = () => b64(crypto.getRandomValues(new Uint8Array(32)));
  const box = () => { try { return JSON.parse(local.get('mail') || 'null'); } catch { return null; } }, forget = k => { try { localStorage.removeItem('juno.' + k); } catch {} };
  async function token(body) { const r = await fetch(LOGIN + 'token', { method: 'POST', body: new URLSearchParams({ client_id: id(), scope: SCOPE, ...body }) }), j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(j.error || 'token'), { code: r.status < 500 ? 'again' : 'server' }); return { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in - 120) * 1000 }; }
  let fresh = null;
  const key = () => { const b = box(); if (b?.at && b.exp > Date.now()) return Promise.resolve(b.at); return fresh ||= token({ grant_type: 'refresh_token', refresh_token: b?.rt || '' }).then(t => { const n = box(); if (n?.provider === 'outlook') local.set('mail', JSON.stringify({ ...n, ...t, rt: t.rt || n.rt })); return t.at; }).finally(() => { fresh = null; }); };
  async function graph(path, o = {}, at) { const r = await fetch(G + path, { ...o, headers: { Authorization: 'Bearer ' + (at || await key()), Prefer: 'outlook.body-content-type="text"', ...o.headers } }); if (!r.ok) throw Object.assign(Error('graph ' + r.status), { status: r.status, code: r.status === 401 ? 'again' : 'server' }); return r.status === 202 || r.status === 204 ? {} : r.json(); }
  async function login() { // away to Microsoft and back again, proven by a secret only this device knows
    if (!id()) return toast('Outlook ist noch nicht freigeschaltet.'); const v = rnd(), state = rnd(), c = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); local.set('ms', JSON.stringify({ v, state, t: Date.now() }));
    location.href = LOGIN + 'authorize?' + new URLSearchParams({ client_id: id(), response_type: 'code', redirect_uri: back(), response_mode: 'query', scope: SCOPE, state, code_challenge: c, code_challenge_method: 'S256', prompt: 'select_account' });
  }
  async function returned() { // true when the person just came back signed in
    const p = new URLSearchParams(location.search); if (!p.has('state') || !(p.has('code') || p.has('error'))) return false; let m; try { m = JSON.parse(local.get('ms') || 'null'); } catch {} forget('ms'); history.replaceState(null, '', back());
    if (!m || m.state !== p.get('state') || Date.now() - m.t > 9e5) return false; if (p.has('error')) { toast('Die Anmeldung bei Microsoft wurde abgebrochen.'); return false; }
    try { const t = await token({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: back(), code_verifier: m.v }), u = await graph('?$select=mail,userPrincipalName', {}, t.at); local.set('mail', JSON.stringify({ provider: 'outlook', user: u.mail || u.userPrincipalName, canSend: true, ...t })); forget('mailRule'); toast('Outlook ist verbunden.'); return true; } catch { toast('Outlook ließ sich nicht verbinden. Versuch es nochmal.'); return false; }
  }
  async function read(since, find) { // the same shape as the other mailboxes; the time of arrival takes the place of the running number
    const from = new Date(since || Date.now() - 7 * 864e5).toISOString(), r = await graph('/mailFolders/inbox/messages?' + new URLSearchParams({ $top: '15', ...(find ? { $search: `"${find.replace(/["\\]/g, ' ')}"` } : { $orderby: 'receivedDateTime desc', $filter: `receivedDateTime ge ${from}` }), $select: 'id,subject,from,receivedDateTime,isRead,hasAttachments,internetMessageId,body,internetMessageHeaders' })), mails = [];
    for (const m of r.value || []) {
      const h = Object.fromEntries((m.internetMessageHeaders || []).map(x => [x.name.toLowerCase(), x.value])), f = m.from?.emailAddress || {}, a = m.hasAttachments ? (await graph(`/messages/${encodeURIComponent(m.id)}/attachments`).catch(() => ({}))).value || [] : [];
      mails.push({ uid: Date.parse(m.receivedDateTime), from: f.address || '', name: f.name || '', subject: m.subject || '', at: Date.parse(m.receivedDateTime), text: (m.body?.content || '').slice(0, 6000), seen: !!m.isRead, id: m.internetMessageId || '',
        auto: /^auto-(generated|replied|notified)/i.test(h['auto-submitted'] || '') || 'list-unsubscribe' in h || 'list-id' in h || /bulk|list|junk/i.test(h.precedence || '') || /no-?reply|do-?not-?reply|mailer-daemon|postmaster|newsletter|notification/i.test(f.address || ''),
        files: a.filter(x => /\.(xlsx|xls|xlsm|csv)$/i.test(x.name || '') && x.contentBytes && x.size < 1.5e6).slice(0, 3).map(x => ({ name: x.name, data: x.contentBytes })) });
    }
    return { mails, next: mails.length ? Math.max(...mails.map(m => m.uid)) + 1 : since || Date.now(), canSend: true };
  }
  const send = b => graph('/sendMail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { subject: b.subject, body: { contentType: 'Text', content: b.text }, toRecipients: [{ emailAddress: { address: b.to } }], ...(b.auto && { internetMessageHeaders: [{ name: 'X-Auto-Response-Suppress', value: 'All' }] }), attachments: b.file ? [{ '@odata.type': '#microsoft.graph.fileAttachment', name: b.file.name, contentBytes: b.file.data }] : [] } }) });
  return { login, returned, call: b => b.action === 'read' ? read(b.since) : b.action === 'find' ? read(0, b.q) : send(b) };
})();
