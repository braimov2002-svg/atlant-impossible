// What the server refuses and the screens warn of before it does: in one place, so that both say the same.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
/** Why a password will not do. The most common ones only the server knows (server/auth.ts). */
export const passwordProblem = (v: string): 'password_short' | 'password_common' | null =>
  v.length < PASSWORD_MIN || v.length > PASSWORD_MAX ? 'password_short' : /^\d+$/.test(v) || /^(.+)\1+$/.test(v) ? 'password_common' : null;

/** One file. */
export const FILE_MAX = 10 * 1024 * 1024;
/**
 * A larger one is sent, stored and opened in pieces of this size. It can never be changed:
 * the files that are there already were cut by it.
 */
export const FILE_PART = 512 * 1024;
/** Papers one student may have, and how large all of them may be together (a guest's on their own device as well). */
export const DOCS_MAX = 80;
export const DOCS_BYTES = 40 * 1024 * 1024;
/** Certificates in one profile. */
export const CERTS_MAX = 12;
/** Answers to conditions in words a profile keeps; the oldest go first. */
export const CONDITIONS_MAX = 300;
/** Requests for a university that wait for an answer at the same time. */
export const REQUESTS_MAX = 10;

/** The phone app (its version stands in apps/applyfuture-mobile/package.json). One older than `oldest` asks to be renewed and does nothing else. */
export const PHONE_APP = { newest: '1.0.0', oldest: '1.0.0' };
