import qrcode from 'qrcode-generator';
import { useContext, useEffect, useMemo, useState } from 'react';
import type { Lang } from '../../shared/types';
import type { Tr } from '../i18n';
import { Ctx, Icon, LangSwitch, Logo, PageHead } from '../ui';

/** Where the computer installers live: the «dizel-setup» release of the repository. */
export const SETUP_FILES = 'https://github.com/braimov2002-svg/atlant-impossible/releases/download/dizel-setup';

// Chrome on Android offers installing once; keep its offer from the moment the app starts.
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let offer: InstallPrompt | null = null;
const waiting = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    waiting.forEach((f) => f());
  });
}

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const isIos = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
const isAndroid = /android/i.test(ua);
const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;

/** The site's address as a QR code, drawn here: no outside service sees it. */
function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }, [text]);
  return <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** «Телефонга ўрнатиш»: one button on Android, three steps on iPhone, a QR code and installers on a computer. */
export function InstallPage({ standalone }: { standalone?: { t: Tr; lang: Lang; setLang: (l: Lang) => void } }) {
  const ctx = useContext(Ctx);
  const t = standalone?.t ?? ctx.t;
  const [canPrompt, setCanPrompt] = useState(!!offer);
  const [done, setDone] = useState(() => installed());
  useEffect(() => {
    const f = () => setCanPrompt(true);
    waiting.add(f);
    return () => void waiting.delete(f);
  }, []);
  const ask = async () => {
    if (!offer) return;
    await offer.prompt();
    const choice = await offer.userChoice;
    offer = null;
    setCanPrompt(false);
    if (choice.outcome === 'accepted') setDone(true);
  };

  const android = (
    <div className="card install-card" key="android">
      <h3><Icon name="phone" /> {t('install_android')}</h3>
      {done ? <p className="ok">{t('install_done')}</p> : canPrompt ? (
        <button className="btn primary big-btn" onClick={ask}><Icon name="download" /> {t('install_android_btn')}</button>
      ) : (
        <p>{t('install_android_manual')}</p>
      )}
    </div>
  );
  const iphone = (
    <div className="card install-card" key="iphone">
      <h3><Icon name="phone" /> {t('install_iphone')}</h3>
      <ol className="steps-list">
        <li><span className="step-ico"><Icon name="globe" /></span>{t('install_iphone_1')}</li>
        <li><span className="step-ico"><Icon name="share" /></span>{t('install_iphone_2')}</li>
        <li><span className="step-ico"><Icon name="plus" /></span>{t('install_iphone_3')}</li>
      </ol>
    </div>
  );
  const pc = (
    <div className="card install-card" key="pc">
      <h3><Icon name="download" /> {t('install_pc')}</h3>
      <div className="row">
        <a className="btn" href={`${SETUP_FILES}/YMM-Windows-Setup.exe`}><Icon name="download" size={18} /> Windows</a>
        <a className="btn" href={`${SETUP_FILES}/YMM-mac.dmg`}><Icon name="download" size={18} /> macOS</a>
      </div>
      <p className="muted" style={{ marginTop: 10 }}>{t('install_pc_hint')}</p>
    </div>
  );
  const qr = (
    <div className="card install-card qr-card" key="qr">
      <Qr text={window.location.origin + '/'} />
      <div>
        <b>{t('install_qr')}</b>
        <p className="muted">{window.location.host}</p>
      </div>
    </div>
  );
  // What fits the device comes first; the rest stays below for showing to others.
  const order = isIos ? [iphone, android, qr, pc] : isAndroid ? [android, iphone, qr, pc] : [qr, pc, android, iphone];

  const body = (
    <>
      <PageHeadless title={t('install')} sub={t('install_sub')} back={standalone ? '/' : '/menu'} backLabel={t('back')} />
      <div className="install-grid">{order}</div>
    </>
  );
  if (!standalone) return body;
  return (
    <div className="plain-page">
      <div className="plain-top">
        <Logo height={36} />
        <LangSwitch lang={standalone.lang} setLang={standalone.setLang} />
      </div>
      <div className="main">{body}</div>
    </div>
  );
}

/** PageHead without the app context (the page also opens before signing in). */
function PageHeadless({ title, sub, back, backLabel }: { title: string; sub: string; back: string; backLabel: string }) {
  const ctx = useContext(Ctx);
  if (ctx) return <PageHead title={title} sub={sub} back={back} />;
  return (
    <header className="page-head">
      <a className="back" href={`#${back}`}><Icon name="back" size={18} /> {backLabel}</a>
      <div className="page-title"><div><h1>{title}</h1><p className="muted">{sub}</p></div></div>
    </header>
  );
}
