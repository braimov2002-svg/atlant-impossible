/** A long address goes on in the next line after its @, not in the middle of a word. */
export function address(mail: string) {
  const host = mail.indexOf('@') + 1;
  return host ? <span>{mail.slice(0, host)}<wbr />{mail.slice(host)}</span> : mail;
}
