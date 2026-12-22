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

/** Simple tables and inline styles: the only thing every mail program shows alike. */
export function mailHtml(m: Mail) {
  const p = (s: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:#121c4a">${esc(s).replace(/\n/g, '<br>')}</p>`;
  const button = m.button
    ? `<p style="margin:22px 0 8px"><a href="${esc(m.button.url)}" style="display:inline-block;background:#1b2e8c;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:13px 22px;border-radius:8px">${esc(m.button.label)}</a></p>`
    : '';
  return `<!doctype html><html lang="${m.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#eff6f6;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;border-top:6px solid #2db7b0">
<tr><td style="padding:26px 26px 20px"><h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#121c4a">${esc(m.subject)}</h1>
${m.lines.filter(Boolean).map(p).join('\n')}
${button}</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:13px;line-height:1.45;color:#5a6488">${esc(FOOT[m.lang])}</p>
</td></tr></table></body></html>`;
}

const mailText = (m: Mail) => [...m.lines.filter(Boolean), ...(m.button ? [`${m.button.label}: ${m.button.url}`] : []), '—', FOOT[m.lang]].join('\n\n');

/** The mail service does not know us (any more): a wrong or changed password, a key that was removed. */
export const REFUSED = /gmail 53[45]|resend 40[13]/;
/** It takes no more mails today, or this month, whoever they are for. */
export const FULL = /gmail 550 5\.4\.5|(?:dai|month)ly[\w ]*(?:limit|quota)/i;

/** Throws when the mail service refuses. Does nothing useful without one: check mailOn first. */
export async function sendMail(env: Bindings, m: Mail): Promise<void> {
  const via = mailVia(env);
  // A line break in a subject could add headers of its own.
  const subject = m.subject.replace(/[\r\n]+/g, ' ').slice(0, 200);
  const msg = { from: mailFrom(env), to: m.to, subject, html: mailHtml({ ...m, subject }), text: mailText(m) };
  if (via === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...msg, to: [m.to] }),
    });
    if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
  } else if (via === 'cloudflare') {
    await (env.EMAIL as unknown as { send(o: typeof msg): Promise<unknown> }).send(msg);
  } else if (via === 'gmail') {
    // Google shows the password in groups of four letters, and so it is copied.
    await sendGmail(env.GMAIL_USER!.trim(), env.GMAIL_PASSWORD!.replace(/\s/g, ''), msg);
  } else {
    throw new Error('mail is off');
  }
}
