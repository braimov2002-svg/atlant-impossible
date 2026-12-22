// Mail through an ordinary Gmail account: the way for an agency without a domain of its own. Google wants an
// "app password" for it, never the password of the account itself, and takes up to 500 mails a day.
import { connect } from 'cloudflare:sockets';
import { toBase64 } from './crypto';

const enc = new TextEncoder();
const base64 = (s: string) => toBase64(enc.encode(s));

/** A header takes plain letters only. Others go into "encoded words", each with whole letters and in lines of at most 76 signs. */
function header(s: string) {
  if (/^[ -~]*$/.test(s)) return s;
  const words = [''];
  for (const letter of s) {
    if (enc.encode(words.at(-1) + letter).length > 39) words.push('');
    words[words.length - 1] += letter;
  }
  return words.map((w) => `=?UTF-8?B?${base64(w)}?=`).join('\r\n ');
}
const part = (type: string, s: string) =>
  `--part\r\nContent-Type: text/${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64(s).replace(/.{76}/g, '$&\r\n')}\r\n`;

interface Message { from: string; to: string; subject: string; text: string; html: string }
const written = (m: Message) =>
  [
    `From: ${m.from}`, `To: <${m.to}>`, `Subject: ${header(m.subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    'Auto-Submitted: auto-generated', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary=part', '',
    `${part('plain', m.text)}${part('html', m.html)}--part--`,
  ].join('\r\n');

/** Throws with Google's own words when it refuses, and when it has not answered within `patience`. */
export async function sendGmail(user: string, password: string, m: Message, patience = 20_000): Promise<void> {
  if (!/^[!-;=?-~]+$/.test(m.to)) throw new Error('gmail: only plain letters in an address');
  const socket = connect({ hostname: 'smtp.gmail.com', port: 465 }, { secureTransport: 'on', allowHalfOpen: false });
  const [reader, writer, dec] = [socket.readable.getReader(), socket.writable.getWriter(), new TextDecoder()];
  let heard = '';
  /** An answer may have several lines, "250-SIZE", "250-8BITMIME": the last one has a space, "250 OK". */
  const answer = async (code: string) => {
    for (;;) {
      const end = /^\d{3}(?: .*)?\r\n/m.exec(heard);
      if (end) {
        heard = heard.slice(end.index + end[0].length);
        if (end[0].startsWith(code)) return;
        throw new Error(`gmail ${end[0].trim()}`);
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('gmail: the connection was closed');
      heard += dec.decode(value, { stream: true });
    }
  };
  const say = async (line: string, code: string) => {
    await writer.write(enc.encode(`${line}\r\n`));
    await answer(code);
  };
  const talk = async () => {
    await answer('220');
    await say('EHLO atlant-apply', '250');
    await say(`AUTH PLAIN ${base64(`\0${user}\0${password}`)}`, '235');
    await say(`MAIL FROM:<${user}>`, '250');
    await say(`RCPT TO:<${m.to}>`, '250');
    await say('DATA', '354');
    // No line of ours begins with a dot, which would end the mail there.
    await say(`${written(m)}\r\n.`, '250');
  };
  let late: ReturnType<typeof setTimeout>;
  try {
    await Promise.race([talk(), new Promise((_, no) => (late = setTimeout(no, patience, new Error('gmail: no answer'))))]);
    // It has the mail: whatever happens to the goodbye, it must not be sent again.
    await writer.write(enc.encode('QUIT\r\n')).catch(() => {});
  } finally {
    clearTimeout(late!);
    await socket.close().catch(() => {});
  }
}
