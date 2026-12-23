// Sending mail: through Resend or Cloudflare with a domain of one's own, or through a Gmail
// account without one. With none of them the app works and says honestly that mail is off.
import { uzText, type Lang } from '../shared/names';
import type { Bindings } from './db';
import { sendGmail } from './gmail';

export interface Mail {
  to: string;
  subject: string;
  /** Paragraphs of plain text. */
  lines: string[];
  /** A button under the text. */
  button?: { label: string; url: string };
  lang: Lang;
}

/** The domain comes first: its mails are not counted, and they do not look like somebody's private ones. */
export const mailVia = (env: Bindings): 'resend' | 'cloudflare' | 'gmail' | '' =>
  env.MAIL_FROM && env.RESEND_API_KEY ? 'resend' : env.MAIL_FROM && env.EMAIL ? 'cloudflare' : env.GMAIL_USER?.trim() && env.GMAIL_PASSWORD?.trim() ? 'gmail' : '';
export const mailOn = (env: Bindings) => mailVia(env) !== '';
/** Who our mails come from, 'ApplyFuture <xabar@domen.uz>'; '' while mail is off. */
export const mailFrom = (env: Bindings) => {
  const via = mailVia(env);
  return via === 'gmail' ? `ApplyFuture <${env.GMAIL_USER!.trim()}>` : via && env.MAIL_FROM!;
};
export const mailAddress = (env: Bindings) => mailFrom(env).match(/[^\s<]+@[^\s>]+/)?.[0] ?? '';

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const FOOT: Record<Lang, string> = {
  uz: uzText("Bu xat avtomatik yuborildi. Bildirishnomalarni ilovadagi sozlamalardan o'chirish mumkin."),
  ru: 'Это автоматическое письмо. Отключить уведомления можно в настройках приложения.',
  en: 'This message was sent automatically. You can turn notifications off in the app settings.',
};

/** Simple tables and inline styles: the only thing every mail program shows alike. The colours are those of the app (styles.css). */
export function mailHtml(m: Mail) {
  const lines = m.lines.filter(Boolean);
  const p = (s: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#0f172a">${esc(s).replace(/\n/g, '<br>')}</p>`;
  const button = m.button
    ? `<p style="margin:24px 0 8px"><a href="${esc(m.button.url)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-size:16px;line-height:20px;font-weight:600;padding:14px 24px;border-radius:12px">${esc(m.button.label)}</a></p>`
    : '';
  // The hidden words are what a phone shows under the subject: the news, not the subject once more.
  return `<!doctype html><html lang="${m.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:#f8fafc;font-family:Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${esc(lines[0] ?? '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px">
<tr><td style="padding:24px 28px 22px"><p style="margin:0 0 22px;font-size:17px;font-weight:700;color:#1d4ed8">ApplyFuture</p>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#0f172a">${esc(m.subject)}</h1>
${lines.map(p).join('\n')}
${button}</td></tr></table>
<p style="max-width:560px;margin:16px auto 0;font-size:13px;line-height:1.45;color:#475569">${esc(FOOT[m.lang])}</p>
</td></tr></table></body></html>`;
}

const mailText = (m: Mail) => [...m.lines.filter(Boolean), ...(m.button ? [`${m.button.label}: ${m.button.url}`] : []), '—', FOOT[m.lang]].join('\n\n');

/** The mail service does not know us (any more): a wrong or changed password, a key that was removed. */
export const REFUSED = /gmail 53[45]|resend 40[13]/;
/** It takes no more mails today, or this month, whoever they are for. */
const NONE_TODAY = /gmail 550 5\.4\.5|(?:dai|month)ly[\w ]*(?:limit|quota)/i;
/** The same, or it is too busy for us just now. */
export const FULL = new RegExp(`resend 429|${NONE_TODAY.source}`, 'i');

/** Throws when the mail service refuses. Does nothing useful without one: check mailOn first. */
export async function sendMail(env: Bindings, m: Mail): Promise<void> {
  const via = mailVia(env);
  // A line break in a subject could add headers of its own.
  const subject = m.subject.replace(/[\r\n]+/g, ' ').slice(0, 200);
  const msg = { from: mailFrom(env), to: m.to, subject, html: mailHtml({ ...m, subject }), text: mailText(m) };
  if (via === 'resend') {
    for (let go = 1; ; go++) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...msg, to: [m.to] }),
      });
      if (res.ok) break;
      const why = `resend ${res.status}: ${(await res.text()).slice(0, 200)}`;
      // They take only a few a second.
      if (res.status !== 429 || NONE_TODAY.test(why) || go === 3) throw new Error(why);
      const wait = Number(res.headers.get('retry-after') ?? 1);
      await new Promise((ok) => setTimeout(ok, Math.min(Math.max(wait, 0.1), 3) * 1000));
    }
  } else if (via === 'cloudflare') {
    await (env.EMAIL as unknown as { send(o: typeof msg): Promise<unknown> }).send(msg);
  } else if (via === 'gmail') {
    // Google shows the password in groups of four letters, and so it is copied.
    await sendGmail(env.GMAIL_USER!.trim(), env.GMAIL_PASSWORD!.replace(/\s/g, ''), msg);
  } else {
    throw new Error('mail is off');
  }
}
