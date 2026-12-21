// Juno's mailbox: reads new mail and sends what the person (or the rule they switched on) released.
// The app password comes with every request from the person's own device. It is never stored or logged here.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ImapFlow } from "npm:imapflow@1.0.171";
import { simpleParser } from "npm:mailparser@3.7.2";
import nodemailer from "npm:nodemailer@6.10.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
// only these servers can be reached, so the function is no way into other networks. iCloud only sends over port 587, which Supabase blocks.
const HOSTS: Record<string, { imap: string; smtp?: string }> = JSON.parse(Deno.env.get("JUNO_MAIL_HOSTS") ?? "null") ?? {
  gmail: { imap: "imap.gmail.com", smtp: "smtp.gmail.com" },
  icloud: { imap: "imap.mail.me.com" },
  gmx: { imap: "imap.gmx.net", smtp: "mail.gmx.net" },
  webde: { imap: "imap.web.de", smtp: "smtp.web.de" },
  ionos: { imap: "imap.ionos.de", smtp: "smtp.ionos.de" },
  strato: { imap: "imap.strato.de", smtp: "smtp.strato.de" },
  tonline: { imap: "secureimap.t-online.de", smtp: "securesmtp.t-online.de" },
};
const split = (h: string, p: number) => { const [host, port] = h.split(":"); return { host, port: Number(port) || p }; };
const tls = { rejectUnauthorized: !Deno.env.get("JUNO_MAIL_HOSTS") };
const mailRe = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

async function signedIn(req: Request) {
  if (Deno.env.get("JUNO_MAIL_HOSTS")) return true; // local test only, that setting does not exist on the server
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
  return !error && !!data.user;
}

async function read(host: string, user: string, pass: string, since: number, find = "") {
  const c = new ImapFlow({ ...split(host, 993), secure: true, auth: { user, pass }, logger: false, tls, greetingTimeout: 12000, socketTimeout: 40000 });
  c.on("error", () => {});
  await c.connect();
  try {
    const box = await c.mailboxOpen("INBOX", { readOnly: true }); // nothing is marked as read or changed
    const out: unknown[] = []; if (!box.exists) return { mails: out, next: Number(box.uidNext) };
    const all = await c.search(find ? { or: [{ from: find }, { subject: find }, { body: find }] } : since ? { uid: `${since}:*` } : { since: new Date(Date.now() - 7 * 864e5) }, { uid: true }) || [];
    for (const uid of all.filter((u: number) => u >= since).slice(-15).reverse()) {
      const m = await c.fetchOne(String(uid), { source: { maxLength: 3_000_000 }, flags: true }, { uid: true }); if (!m || !m.source) continue;
      const p = await simpleParser(m.source, { skipImageLinks: true }), from = p.from?.value?.[0];
      const auto = /auto-(generated|replied|notified)/i.test(String(p.headers.get("auto-submitted") ?? "")) || p.headers.has("list") || p.headers.has("list-unsubscribe") || /bulk|list|junk/i.test(String(p.headers.get("precedence") ?? "")) || /no-?reply|do-?not-?reply|mailer-daemon|postmaster|newsletter|notification/i.test(from?.address ?? "");
      out.push({
        uid, from: from?.address ?? "", name: from?.name ?? "", subject: p.subject ?? "", at: p.date?.getTime() ?? 0, text: (p.text ?? "").slice(0, 6000), auto, seen: m.flags?.has("\\Seen") ?? false, id: p.messageId ?? "",
        files: p.attachments.filter((a) => /\.(xlsx|xls|xlsm|csv)$/i.test(a.filename ?? "") && a.size < 1_500_000).slice(0, 3).map((a) => ({ name: a.filename, data: a.content.toString("base64") })),
      });
    }
    return { mails: out, next: Number(box.uidNext) };
  } finally { await c.logout().catch(() => c.close()); }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!await signedIn(req)) return json({ error: "not_signed_in" }, 401);
  const raw = await req.text(); if (raw.length > 6_000_000) return json({ error: "too_long" }, 413);
  // deno-lint-ignore no-explicit-any
  let b: any; try { b = JSON.parse(raw); } catch { return json({ error: "invalid" }, 400); }
  const h = Object.hasOwn(HOSTS, b?.provider) ? HOSTS[b.provider] : null, user = String(b?.user ?? "").trim(), pass = String(b?.pass ?? "");
  if (!h || !mailRe.test(user) || !pass) return json({ error: "invalid" }, 400);
  try {
    if (b.action === "read") return json({ ...await read(h.imap, user, pass, Math.max(0, Math.floor(Number(b.since)) || 0)), canSend: !!h.smtp });
    if (b.action === "find") { const q = String(b.q ?? "").replace(/[\r\n"\\]/g, " ").trim().slice(0, 80); return q ? json({ ...await read(h.imap, user, pass, 0, q), canSend: !!h.smtp }) : json({ error: "invalid" }, 400); }
    if (b.action === "send") {
      if (!h.smtp) return json({ error: "no_smtp" }, 400);
      const to = String(b.to ?? "").trim(), text = String(b.text ?? "").slice(0, 60000), subject = String(b.subject ?? "").replace(/[\r\n]+/g, " ").slice(0, 200);
      if (!mailRe.test(to) || !text) return json({ error: "invalid" }, 400); // one recipient per mail
      const t = nodemailer.createTransport({ ...split(h.smtp, 465), secure: true, auth: { user, pass }, tls, connectionTimeout: 12000, socketTimeout: 40000 });
      const ref = /^<[^<>\s]+>$/.test(b.reply ?? "") ? b.reply : undefined;
      await t.sendMail({ from: user, to, subject, text, inReplyTo: ref, references: ref, ...(b.auto === true && { headers: { "Auto-Submitted": "auto-replied" } }),
        attachments: b.file ? [{ filename: String(b.file.name ?? "Datei.xlsx").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 100), content: String(b.file.data ?? ""), encoding: "base64" }] : [] });
      return json({ sent: true });
    }
    return json({ error: "invalid" }, 400);
  } catch (e) {
    // deno-lint-ignore no-explicit-any
    const x = e as any; return json({ error: x?.authenticationFailed || x?.code === "EAUTH" ? "login" : "server" }, 502);
  }
});
