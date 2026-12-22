// What the tests get for cloudflare:sockets: a Gmail that takes mails and keeps them.
interface Taken { user: string; from: string; to: string; raw: string }
export const gmail = {
  password: 'abcdefghijklmnop',
  taken: [] as Taken[],
  reached: [] as unknown[],
  /** Answers it gives instead of its own, by command: { 'RCPT TO': '550 5.1.1 No such user' }; '' – it says nothing. */
  says: {} as Record<string, string>,
};

const own: Record<string, string> = {
  hello: '220 smtp.gmail.com ESMTP', EHLO: '250-smtp.gmail.com at your service\r\n250-SIZE 35882577\r\n250 SMTPUTF8', 'MAIL FROM': '250 2.1.0 OK',
  'RCPT TO': '250 2.1.5 OK', DATA: '354 Go ahead', '.': '250 2.0.0 OK', QUIT: '221 2.0.0 closing connection',
};

async function serve(hear: ReadableStream<Uint8Array>, say: WritableStreamDefaultWriter<Uint8Array>) {
  const answer = (command: string, line = own[command]) => {
    const text = gmail.says[command] ?? line;
    // In pieces, as they come over the net.
    if (text) for (const piece of `${text}\r\n`.match(/[^]{1,9}/g)!) void say.write(new TextEncoder().encode(piece));
  };
  const mail: Taken = { user: '', from: '', to: '', raw: '' };
  let [text, writing] = ['', false];
  answer('hello');
  const [reader, dec] = [hear.getReader(), new TextDecoder()];
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    text += dec.decode(next.value, { stream: true });
    for (;;) {
      const end = text.indexOf(writing ? '\r\n.\r\n' : '\r\n');
      if (end < 0) break;
      const line = text.slice(0, end);
      text = text.slice(end + (writing ? 5 : 2));
      if (writing) {
        writing = false;
        if (!gmail.says['.']) gmail.taken.push({ ...mail, raw: line });
        answer('.');
      } else if (line.startsWith('AUTH PLAIN ')) {
        const [, user, password] = atob(line.slice(11)).split('\0');
        mail.user = user;
        answer('AUTH', password === gmail.password ? '235 2.7.0 Accepted' : '535-5.7.8 Username and Password not accepted. For more information, go to\r\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials');
      } else {
        const command = Object.keys(own).find((c) => line.startsWith(c))!;
        if (command === 'MAIL FROM') mail.from = line.slice(10);
        if (command === 'RCPT TO') mail.to = line.slice(8);
        writing = command === 'DATA' && !gmail.says.DATA;
        answer(command);
      }
    }
  }
}

export function connect(address: unknown, options: unknown) {
  gmail.reached.push({ address, options });
  const [there, back] = [new TransformStream<Uint8Array, Uint8Array>(), new TransformStream<Uint8Array, Uint8Array>()];
  const say = back.writable.getWriter();
  void serve(there.readable, say).catch(() => {});
  return { readable: back.readable, writable: there.writable, close: async () => void say.close().catch(() => {}) };
}
