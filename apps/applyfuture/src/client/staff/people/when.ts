import { tashkentToday } from '../../../shared/dates';

/** The server writes '2026-12-22 14:28:05' in UTC. */
const date = (at: string) => new Date(`${at.replace(' ', 'T')}Z`);
/** On which day it was in Tashkent: '2026-12-22'. */
export const dayOf = (at: string) => tashkentToday(date(at));
/** The hour there: '19:28'. */
export const hourOf = (at: string) => date(at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });
