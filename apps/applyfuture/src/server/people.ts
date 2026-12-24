// Small things about people that several routes must do the same way.
import type { Person } from '../shared/profile';
import { fold } from '../shared/search';
import { randomToken } from './crypto';
import { first } from './db';

/** What users.find holds: name, address and phone digits in one spelling. Search with fold(query) too. */
export const findText = (name: string, email: string, phone = '') => `${fold(name)} ${email.toLowerCase()} ${phone.replace(/\D/g, '')}`.trim();

const title = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
/** "Malika Karimova" from the passport's KARIMOVA / MALIKA; '' until both are filled in. */
export const nameFrom = (p: Person) => (p.given && p.surname ? `${title(p.given)} ${title(p.surname)}` : '');

const inboxName = (name: string) =>
  `${fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'talaba'}-${randomToken(3).slice(0, 5)}`;
/** The name part of a student's own mail address, one that nobody has yet: "malika-karimova-7f3a9". Among many of one name two would meet. */
export async function freeInbox(db: D1Database, name: string): Promise<string> {
  const inbox = inboxName(name);
  return (await first(db, 'SELECT 1 FROM users WHERE inbox = ?', inbox)) ? freeInbox(db, name) : inbox;
}
