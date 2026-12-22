// How to get the app on this device; the other devices stand below it as rows that open.
import qrcode from 'qrcode-generator';
import { useState, type ReactNode } from 'react';
import { useApp, useFmt, useT } from '../context';
import { useAction } from '../data';
import { desktop, NEWEST, outdated } from '../desktop';
import { phone as app, site } from '../phone';
import { renewable } from '../phone-app';
import { installing } from '../i18n/install';
import { inApp, install, useOffer } from '../install';
import type { IconName } from '../ui/icons';
import { Btn, CopyBtn, Fold, Icon, Page, Section } from '../ui/kit';
import { Steps } from '../ui/line';
import '../css/install.css';

type Kind = 'windows' | 'mac' | 'android' | 'iphone';
type Key = keyof typeof installing;
const KINDS: Record<Kind, { icon: IconName; row: Key }> = {
  windows: { icon: 'windows-logo', row: 'row_windows' },
  mac: { icon: 'apple-logo', row: 'row_mac' },
  android: { icon: 'android-logo', row: 'row_android' },
  iphone: { icon: 'device-mobile', row: 'row_iphone' },
};
/** Put there by .github/workflows/applyfuture-setup.yml; the sizes are those of version 1.0.0, in megabytes. */
const RELEASE = 'https://github.com/braimov2002-svg/atlant-impossible/releases/download/applyfuture-setup/';
const FILES = {
  windows: { file: 'ApplyFuture-Windows-Setup.exe', system: 'Windows', from: 'Windows 10', mb: 115 },
  mac: { file: 'ApplyFuture-Mac.dmg', system: 'macOS', from: 'macOS 12', mb: 220 },
  android: { file: 'ApplyFuture-Android.apk', system: 'Android', from: 'Android 8', mb: 3 },
};
const isProgram = (kind?: Kind): kind is 'windows' | 'mac' => kind === 'windows' || kind === 'mac';

// --- which device this is ------------------------------------------------

function thisDevice(): Kind | undefined {
  const ua = navigator.userAgent;
  // An iPad calls itself a Mac, an Android tablet a Linux computer: the touch screen gives them away.
  const touch = navigator.maxTouchPoints > 1;
  if (/android/i.test(ua) || (touch && /x11; linux/i.test(ua))) return 'android';
  if (/iphone|ipad/i.test(ua) || (touch && /macintosh/i.test(ua))) return 'iphone';
  return /windows/i.test(ua) ? 'windows' : /macintosh/i.test(ua) ? 'mac' : undefined;
}
/** Inside Telegram, Instagram and the like there is a small browser that cannot install. */
const insideAnother = () => /; wv\)|telegram|instagram|fba[nv]/i.test(navigator.userAgent);
const inSafari = () => /version\/[\d.]+ (mobile\/\w+ )?safari/i.test(navigator.userAgent);

// --- the steps -----------------------------------------------------------

/** What stands on the person's own screen, word for word: in Russian and in English. */
type Said = [ru: string, en: string];
interface Step {
  title: Key;
  text?: Key;
  /** What to press, in this order. */
  press?: Said[];
  /** What stands on that button: a picture beside its words, or a file. */
  sign?: ReactNode;
  /** The icon of the app stands here. */
  icon?: boolean;
}
const share = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 9.5H5.5V21h13V9.5H16M12 15V2.8M8 6.6l4-4 4 4" /></svg>;

const PROGRAM: Record<'windows' | 'mac', Step[]> = {
  windows: [
    { title: 'get_file', text: 'get_file_text', press: [['Сохранить', 'Keep']] },
    { title: 'open_file', text: 'open_file_text', sign: FILES.windows.file },
    { title: 'blue', text: 'blue_text', press: [['Подробнее', 'More info'], ['Выполнить в любом случае', 'Run anyway']] },
    { title: 'starts', text: 'starts_text', icon: true },
  ],
  mac: [
    { title: 'get_open', text: 'open_file_text', sign: FILES.mac.file },
    { title: 'drag', text: outdated() ? 'replace_text' : 'drag_text', press: [['Программы', 'Applications']] },
    { title: 'try', text: 'try_text', press: [['Готово', 'Done']] },
    { title: 'allow_mac', text: 'allow_mac_text', press: [['Системные настройки', 'System Settings'], ['Конфиденциальность и безопасность', 'Privacy & Security'], ['Все равно открыть', 'Open Anyway']] },
    { title: 'opens', text: 'opens_text', icon: true },
  ],
};
const MENU: Step[] = [
  { title: 'menu', text: 'menu_where', sign: <Icon name="dots-three-vertical" /> },
  { title: 'add', text: 'add_text', press: [['Добавить на главный экран', 'Add to Home screen']] },
  { title: 'agree', press: [['Установить', 'Install']] },
  { title: 'icon', icon: true },
];
const APK: Step[] = [
  { title: 'get_file', text: 'file_text', press: [['Все равно скачать', 'Download anyway']] },
  { title: 'allow', text: 'allow_text', press: [['Настройки', 'Settings'], ['Разрешить установку из этого источника', 'Allow from this source']] },
  { title: 'finish', text: 'finish_text', press: [['Установить', 'Install']] },
  { title: 'icon', icon: true },
];
const SAFARI: Step[] = [
  { title: 'share', text: 'share_text', press: [['Поделиться', 'Share']], sign: share },
  { title: 'add', text: 'add_ios_text', press: [['На экран «Домой»', 'Add to Home Screen']] },
  { title: 'agree', press: [['Добавить', 'Add']] },
  { title: 'icon', text: 'push', icon: true },
];

function How({ steps }: { steps: Step[] }) {
  const { features } = useApp();
  const t = useT(installing);
  return (
    <Steps label={t('how')} steps={steps.map(({ title, text, press, sign, icon }) => ({
      title: t(title),
      text: (
        <>
          {text && (text !== 'push' || features.push) && t(text)}
          {(press || sign) && <Press words={press} sign={sign} />}
          {icon && <AppIcon />}
        </>
      ),
    }))} />
  );
}
function Press({ words, sign }: { words?: Said[]; sign?: ReactNode }) {
  const { lang } = useApp();
  const t = useT(installing);
  if (!words) return <span className="in-press"><span className="in-key">{sign}</span></span>;
  // The likely language of the system stands first.
  const [first, second] = (navigator.languages.find((l) => /^(ru|en)/.test(l)) ?? lang).startsWith('en') ? [1, 0] : [0, 1];
  const langs = ['ru', 'en'];
  return (
    <span className="in-press">
      {words.map((said) => (
        <span key={said[1]} className="in-said">
          <span className="in-key" lang={langs[first]}>{sign}{said[first]}</span> <span>{t('or')} <span lang={langs[second]}>{said[second]}</span></span>
        </span>
      ))}
    </span>
  );
}
const AppIcon = () => <img className="in-icon" src="/icon.svg" width="56" height="56" alt="ApplyFuture" />;

// --- the page --------------------------------------------------------------

export default function Install() {
  const t = useT(installing);
  const { done } = useOffer();
  const kind = thisDevice();
  const phone = kind === 'android' || kind === 'iphone';
  const ready = done || (desktop ? !outdated() : inApp());
  return (
    <Page title={t('install')} back="/" aside={!phone && <Phone />}>
      <div className="in-page stack g32">
        <Here kind={kind} />
        {!ready && kind && <Way kind={kind} />}
        <Section title={t('others')}>
          <div className="in-folds">
            {(Object.keys(KINDS) as Kind[]).filter((k) => k !== kind).map((k) => (
              <Fold key={k} title={<span className="in-name"><Icon name={KINDS[k].icon} size={24} />{t(KINDS[k].row)}</span>}>
                <div className="stack g20"><There kind={k} phone={phone} /></div>
              </Fold>
            ))}
          </div>
        </Section>
      </div>
    </Page>
  );
}

const address = () => `${site()}/install`;
const short = () => new URL(address()).host + '/install';

/** The page's answer: what to do on this device. */
function Here({ kind }: { kind: Kind | undefined }) {
  const { versions } = useApp();
  const t = useT(installing);
  const { offer, done } = useOffer();
  const { busy, run } = useAction();
  const file = isProgram(kind) && <Get kind={kind} />;
  const home = <Btn size="l" to="/">{t('home')}</Btn>;
  const copy = <CopyBtn text={address()} kind="main">{t('copy_link')}</CopyBtn>;
  const say = (): [title: string, text: string, button?: ReactNode] => {
    if (desktop) return outdated() ? [t('newer'), t('newer_text', { v: desktop.version, next: NEWEST }), file] : [t('here_program'), t('here_program_text', { v: desktop.version }), home];
    if (app && renewable(versions)) return [t('newer'), t('newer_text', { v: app.version, next: versions!.newest }), <Btn size="l" href={address()}>{t('newer_get')}</Btn>];
    if (inApp()) return [t('here'), t('here_text'), home];
    if (done) return [t('done'), t('done_text'), <AppIcon />];
    if (isProgram(kind)) return [t(kind), t('program_text'), file];
    if (kind === 'android' && insideAnother()) return [t('first_chrome'), t('first_chrome_text'), copy];
    if (kind === 'iphone' && !inSafari()) return [t('first_safari'), t('first_safari_text'), copy];
    if (offer) return [t(kind === 'android' ? 'android' : 'this'), t('offer_text'), <Btn size="l" busy={busy} onClick={() => void run(install)}>{t('do_install')}</Btn>];
    if (kind === 'android') return [t('from_menu'), t('from_menu_text')];
    if (kind === 'iphone') return [t('from_safari'), t('from_safari_text')];
    return [t('other'), t('other_text'), home];
  };
  const [title, text, button] = say();
  return (
    <section className="panel brand in-here" aria-live="polite">
      <h2 className="answer">{title}</h2>
      <p className="lead">{text}</p>
      {button}
    </section>
  );
}
function Get({ kind, quiet }: { kind: keyof typeof FILES; quiet?: boolean }) {
  const t = useT(installing);
  const f = useFmt();
  const { file, system, from, mb } = FILES[kind];
  return (
    <div className="stack g12">
      <p><Btn kind={quiet ? 'line' : 'main'} size={quiet ? 'm' : 'l'} icon="download-simple" href={RELEASE + file} download>{t(outdated() && !quiet ? 'newer_get' : 'download')}</Btn></p>
      <div className="stack g4 small muted">
        <p>{t('needs', { system: from, size: f.size(mb * 2 ** 20) })}</p>
        {isProgram(kind) && <p>{t('warns', { system })}</p>}
      </div>
    </div>
  );
}

/** What follows the button on this device, or takes its place. */
function Way({ kind }: { kind: Kind }) {
  const t = useT(installing);
  const { offer } = useOffer();
  const { busy, run } = useAction();
  // Chrome makes its offer when it likes, also in the middle of reading: the steps stay once they are there.
  const [steps, setSteps] = useState(!offer);
  if (!offer && !steps) setSteps(true);
  if (isProgram(kind)) {
    return (
      <Section title={t('how')}>
        <div className="in-how">
          <How steps={PROGRAM[kind]} />
          <div className="stack g32">
            <Why kind={kind} />
            {offer && <Note title={t('no_file')}><p>{t('no_file_text')}</p><p><Btn kind="line" busy={busy} onClick={() => void run(install)}>{t('from_browser')}</Btn></p></Note>}
          </div>
        </div>
      </Section>
    );
  }
  if (kind === 'iphone') return inSafari() && <Section title={t('how')}><How steps={SAFARI} /></Section>;
  if (insideAnother()) return null;
  const file = <div className="in-folds"><Fold title={t('file_way')}><div className="stack g20"><Get kind="android" quiet /><How steps={APK} /></div></Fold></div>;
  return steps ? <Section title={t('how')}><div className="stack g20"><How steps={MENU} />{file}</div></Section> : file;
}
/** Another device: its steps, and its file or the address to open on it. */
function There({ kind, phone }: { kind: Kind; phone: boolean }) {
  const t = useT(installing);
  if (isProgram(kind)) {
    return (
      <>
        {phone ? <Address /> : <Get kind={kind} quiet />}
        <div className="in-how"><How steps={PROGRAM[kind]} /><Why kind={kind} /></div>
      </>
    );
  }
  return <><Address /><How steps={kind === 'iphone' ? SAFARI : MENU} /></>;
}
function Address() {
  const t = useT(installing);
  return <p>{t('there')}<span className="in-address"><b>{short()}</b><CopyBtn text={address()} label={t('copy_link')} /></span></p>;
}
const Note = ({ title, children }: { title: string; children: ReactNode }) => <div className="stack g8"><h3 className="h3">{title}</h3>{children}</div>;
function Why({ kind }: { kind: keyof typeof FILES }) {
  const t = useT(installing);
  return <Note title={t('why')}><p className="prose">{t('why_text', { system: FILES[kind].system })}</p></Note>;
}

/** On a computer: the way to the phone. */
function Phone() {
  const t = useT(installing);
  return (
    <Section title={t('phone')}>
      <div className="in-scan">
        <Code text={address()} label={t('code', { url: short() })} />
        <p>{t('phone_text')}</p>
      </div>
    </Section>
  );
}
/** The dark squares as one path; the white margin of four squares belongs to the code. */
function Code({ text, label }: { text: string; label: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return <svg className="in-code" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} shapeRendering="crispEdges"><path d={d} /></svg>;
}
