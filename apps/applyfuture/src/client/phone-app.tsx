// What a browser does by itself and the phone app has to do: files, links from outside, «back», Google.
import { useEffect, useRef } from 'react';
import type { Lang } from '../shared/names';
import type { AuthState } from '../shared/types';
import { api, offline } from './api';
import type { Theme } from './context';
import { SHARED } from './data';
import { download } from './files';
import { translator } from './i18n';
import { errorText } from './i18n/errors';
import { phoneApp } from './i18n/phone';
import { address, phone } from './phone';
import { go, stepBack, unsaved } from './router';
import { toast } from './ui/float';
import { Btn } from './ui/kit';
import { Logo } from './ui/logo';

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/**
 * Google refuses to open inside other programs, so the phone's browser asks it. What comes back is a code
 * (applyfuture://login?code=…) that is worth nothing without the secret kept here.
 */
export async function throughGoogle(next: string, lang: Lang) {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  // In the safe, not in memory: a phone short of it closes the app while the browser lies over it.
  await phone!.set('trip', JSON.stringify({ verifier, next }));
  await phone!.browse(`${address('/auth/google/start')}?${new URLSearchParams({ desktop: challenge, lang })}`);
}

/** A link has opened the app, or brought it back to the front. */
async function arrive(url: string, lang: Lang, signedIn: () => Promise<unknown>) {
  const to = new URL(url);
  if (to.origin === phone!.site) return go(to.pathname + to.search);
  if (to.protocol !== 'applyfuture:') return;
  const trip = JSON.parse((await phone!.get('trip')) ?? 'null') as { verifier: string; next: string } | null;
  // Old news: the link of a sign-in that is over, opened again by the phone itself.
  if (!trip) return;
  const code = to.searchParams.get('code');
  if (!code) return go(`/login?${new URLSearchParams({ error: to.searchParams.get('error') ?? 'google_failed', next: trip.next })}`, { replace: true });
  try {
    const { next } = await api<{ next: string }>('POST', '/auth/phone', { code, ...trip });
    await phone!.set('trip', null);
    // Something typed was waiting for this sign-in: the page stays as it is.
    const stay = unsaved();
    await signedIn();
    if (!stay) void go(next, { replace: true, force: true });
  } catch (e) {
    if (offline(e)) toast(errorText(e, lang), { tone: 'bad' });
    else void go('/login?error=google_failed', { replace: true });
  }
}

/** Files of the server and files made here: a browser opens or saves them, the app hands them to the phone. */
async function follow(e: MouseEvent, lang: Lang) {
  const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
  const href = a?.getAttribute('href');
  if (!a || !href || e.defaultPrevented || a.ariaBusy === 'true') return;
  if (/^\/(?!api\/)/.test(href)) {
    e.preventDefault();
    // To be read beside this page, which stays as it is: the phone's browser lies over the app.
    if (a.target === '_blank') return void phone!.browse(`${phone!.site}${href}?lang=${lang}`);
    return void go(href);
  }
  if (!/^(\/api\/|blob:)/.test(href)) return;
  e.preventDefault();
  const t = translator<typeof phoneApp>(lang, phoneApp);
  a.ariaBusy = 'true';
  const slow = setTimeout(() => toast(t('opening'), { tone: 'plain' }), 700);
  try {
    const file = href.startsWith('blob:') ? await (await fetch(href)).blob() : await download(href.slice('/api'.length));
    // A day for the calendar is of no use as a file: the calendar opens it.
    const keep = a.hasAttribute('download') && !file.type.startsWith('text/calendar');
    if (await phone!.hand(file, a.download || (file instanceof File && file.name) || 'ApplyFuture', keep)) toast(t('saved'));
  } catch (err) {
    toast(err instanceof Error && err.message === 'no_reader' ? t('no_reader') : errorText(err, lang), { tone: 'bad' });
  } finally {
    clearTimeout(slow);
    a.ariaBusy = null;
  }
}

/** Left where public/sw.js leaves what an installed site is given: papers/shared.tsx asks there which papers they are. */
async function shared(files: File[]) {
  const box = await caches.open(SHARED);
  for (const old of await box.keys()) await box.delete(old);
  await Promise.all(files.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } }))));
  void go('/docs?shared=1');
}

/** `signedIn`: reads who is here now. */
export function usePhone(lang: Lang, theme: Theme, signedIn: () => Promise<unknown>) {
  const now = useRef({ lang, signedIn });
  now.current = { lang, signedIn };
  useEffect(() => void phone?.look(theme), [theme]);
  useEffect(() => {
    if (!phone) return;
    phone.ready();
    phone.onBack(stepBack);
    phone.onShared((files) => void shared(files));
    phone.onLink((url) => void arrive(url, now.current.lang, now.current.signedIn));
    const click = (e: MouseEvent) => void follow(e, now.current.lang);
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);
}

const older = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) < 0;
/** The screens inside the app do not renew themselves as those of the site do. */
export const tooOld = (v: AuthState['phone']) => !!phone && !!v && older(phone.version, v.oldest);
export const renewable = (v: AuthState['phone']) => !!phone && !!v && older(phone.version, v.newest);

/** This version no longer fits the server: nothing else can be done with it. */
export function Renew({ lang }: { lang: Lang }) {
  const t = translator<typeof phoneApp>(lang, phoneApp);
  return (
    <div className="splash still">
      <Logo size={56} />
      <h1 className="answer">{t('renew')}</h1>
      <p>{t('renew_text')}</p>
      <Btn size="l" href={`${phone!.site}/install`}>{t('renew_do')}</Btn>
    </div>
  );
}
