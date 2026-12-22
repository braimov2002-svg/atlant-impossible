// Everything secret: the key for documents and personal details, random codes, hashes.
import { bad, type Bindings } from './db';

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const dec = new TextDecoder();

// Newer engines convert natively, which matters for megabytes; Node 22 (tests) does not have it yet.
type Native = { fromHex?: (s: string) => Bytes; fromBase64?: (s: string) => Bytes };
const native = Uint8Array as unknown as Native;
const PAIRS = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

export function toHex(bytes: Uint8Array): string {
  const own = (bytes as unknown as { toHex?: () => string }).toHex;
  if (own) return own.call(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += PAIRS[bytes[i]];
  return out;
}
export function fromHex(s: string): Bytes {
  if (native.fromHex) return native.fromHex(s);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export function toBase64(bytes: Uint8Array): string {
  const own = (bytes as unknown as { toBase64?: () => string }).toBase64;
  if (own) return own.call(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);
  return btoa(raw);
}
export function fromBase64(s: string): Bytes {
  if (native.fromBase64) return native.fromBase64(s);
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < out.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
export const toBase64Url = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromBase64Url = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'));

/** A code nobody can guess: 32 random bytes in hex. */
export const randomToken = (bytes = 32) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (s: string) => toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))));

/** Compares without telling, by the time it takes, how much was right. */
export async function same(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

// --- sealing -------------------------------------------------------------

let cached: { raw: string; key: Promise<CryptoKey> } | null = null;

/** Whether documents can be stored at all: the FILE_KEY secret is set and is a real key. */
export function canSeal(env: Bindings) {
  try {
    return !!env.FILE_KEY && fromBase64(env.FILE_KEY).length === 32;
  } catch {
    return false;
  }
}

function keyOf(env: Bindings) {
  // Without the key nothing personal is ever written in readable form.
  if (!canSeal(env)) bad('storage_off', 503);
  if (cached?.raw !== env.FILE_KEY) {
    cached = { raw: env.FILE_KEY!, key: crypto.subtle.importKey('raw', fromBase64(env.FILE_KEY!), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  return cached!.key;
}

/**
 * Encrypts; `about` says what these bytes are ('file:12:0:3'), so that a piece moved
 * to another place in the database cannot be opened there.
 */
export async function seal(env: Bindings, bytes: Bytes, about: string): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(about) }, await keyOf(env), bytes);
  const out = new Uint8Array(12 + body.byteLength);
  out.set(iv);
  out.set(new Uint8Array(body), 12);
  return out;
}

export async function open(env: Bindings, sealed: Bytes, about: string): Promise<Bytes> {
  const key = await keyOf(env);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, 12), additionalData: enc.encode(about) }, key, sealed.subarray(12)));
  } catch {
    // A wrong key or damaged data.
    return bad('storage_key', 503);
  }
}

export const sealText = async (env: Bindings, s: string, about: string) => toBase64(await seal(env, enc.encode(s), about));
export const openText = async (env: Bindings, s: string, about: string) => dec.decode(await open(env, fromBase64(s), about));
/** The sealed text, or '' when there is none. */
export const openMaybe = async (env: Bindings, s: string | null | undefined, about: string) => (s ? openText(env, s, about) : '');
