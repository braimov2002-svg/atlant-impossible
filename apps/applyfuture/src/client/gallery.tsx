// Every building block on one page, for looking at them while developing
// (`npm run ui`, then /gallery.html). Not part of the built app.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Lang } from '../shared/names';
import { stations, type LineInput } from '../shared/status';
import { emptyProfile } from '../shared/profile';
import { findAll } from '../shared/find';
import { NOW, PEOPLE } from '../../test/people';
import { Ctx, type Theme } from './context';
import { Chat } from './ui/chat';
import { useCatalog } from './matches';
import { useSay } from './say';
import { Checks, GroupLetter, Origin, Steps, Verdict } from './ui/checks';
import { DocState, Guide } from './ui/docs';
import { MomentField, NumberField } from './ui/fields';
import { Floats, Menu, Sheet, confirm, toast } from './ui/float';
import { History, Letters } from './ui/history';
import { Avatar, Banner, Btn, Choice, DateField, Empty, Estimate, Facts, Flag, IconBtn, Input, Meter, Page, Password, Row, Rows, SearchBox, Section, Select, Skeleton, StatusMark, Switch, Tabs, Tag, TextArea, Tick } from './ui/kit';
import { Route } from './ui/line';
import { Langs, Shell } from './ui/shell';
import { Tile } from './ui/tile';
import FactsGallery from './staff/data/facts/gallery';
import { FoundList, FoundRow } from './study/row';
import { UploadSheet, type UploadWhat } from './ui/upload';
import './styles.css';

const line = (over: Partial<LineInput>) =>
  stations({ status: 'preparing', sender: 'us', dates: { draft: '2026-12-01 09:00:00', submitted: '2026-12-10 09:00:00' }, originals: true, interview: 'yes', close_on: '2027-01-15', close_sure: true, check_due: '2026-12-12', send_due: '2026-12-28', expected: '2027-02-20', interview_at: null, ...over });
const SLUGS = ['sejong', 'woosong', 'yonsei', 'inha', 'gachon', 'latvia', 'debrecen', 'masaryk', 'passau', 'tum', 'asu', 'webster', 'coventry', 'snu', 'kyungpook', 'pusan', 'ajou', 'incheon', 'vistula', 'sapienza', 'greenwich', 'ucw', 'gisma', 'constructor'];

/** The seven people of the module's description and the demo's institutions: the first programme of each group. */
function Groups() {
  const { data } = useCatalog();
  const say = useSay();
  const [who, setWho] = useState(Object.keys(PEOPLE)[0]);
  if (!data) return <Skeleton />;
  const all = findAll(data, who ? PEOPLE[who] : emptyProfile(), NOW);
  const first = (['a', 'b', 'c', 'no'] as const).flatMap((g) => all.find((x) => x.group === g) ?? []);
  return (
    <>
      <Select label="Who" value={who} onChange={setWho} empty="Somebody who has told nothing" options={Object.keys(PEOPLE).map((k) => ({ value: k, label: k }))} />
      <p className="cluster g20">{(['a', 'b', 'c', 'no'] as const).map((g) => <span key={g} className="cluster g8"><GroupLetter group={g} />{all.filter((x) => x.group === g).length}</span>)}</p>
      <FoundList label="In a list">{first.map((x) => <FoundRow key={x.group} f={x} plain={!who} end={<IconBtn icon="star" label="Save" onClick={() => {}} />} />)}</FoundList>
      <FoundList label="On the page of its institution">{first.map((x) => <FoundRow key={x.group} f={x} plain={!who} inside />)}</FoundList>
      <div className="cols">
        {first.map((x) => (
          <div key={x.group} className="stack g16">
            <Verdict j={x} big />
            <b>{x.university.name}, {say.f.text(x.program.name)}</b>
            <p>{say.fits(x).join(', ')}</p>
            <Steps j={x} u={x.university} apply={<Btn size="s">Apply</Btn>} />
            <Checks j={x} u={x.university} unsure={who ? PEOPLE[who].extra.unsure : []} blank={!who} />
            <Origin proof={x.program.fees[0]?.proof} sources={x.university.sources} />
          </div>
        ))}
      </div>
    </>
  );
}

function Parts() {
  const [n, setN] = useState<number | null>(4.6);
  const [year, setYear] = useState<number | null>(null);
  const [at, setAt] = useState('2027-01-14 04:30:00');
  const [up, setUp] = useState<UploadWhat | null>(null);
  return (
    <>
      <Section title="Can I get in?"><Groups /></Section>
      <Section title="Raqam va vaqt">
        <div className="cols"><NumberField label="Baho" value={n} onChange={setN} hint={String(n)} /><NumberField label="Yil" whole value={year} onChange={setYear} hint={String(year)} /><div className="whole"><MomentField label="Suhbat" value={at} onChange={setAt} hint={at || '–'} /></div></div>
      </Section>
      <Section title="Hujjatlar">
        <div className="cluster g20">{(['verified', 'uploaded', 'missing', 'rejected', 'expired', 'optional', 'staff'] as const).map((s) => <DocState key={s} state={s} />)}<DocState state="missing" later /></div>
        <div className="cluster" style={{ marginTop: 12 }}><Btn kind="soft" onClick={() => setUp({ type: 'passport' })}>Pasport</Btn><Btn kind="soft" onClick={() => setUp({ type: 'school_diploma', part: 'translation', langs: ['en', 'ko'], note: { uz: 'Tarjima notarius tasdig‘i bilan bo‘lsin.' } })}>Tarjima</Btn><Btn kind="soft" onClick={() => setUp({ type: 'photo' })}>Foto</Btn></div>
        <Guide type="passport" />
      </Section>
      <Section title="Tarix va xatlar">
        <div className="cols">
          <History events={[
            { id: 1, at: '2026-12-01 09:00:00', kind: 'status', status: 'submitted', unusual: false, doc: null, note: '', public: true, by: { id: 4, name: 'Malika Karimova' } },
            { id: 2, at: '2026-12-03 09:00:00', kind: 'status', status: 'fix', unusual: false, doc: 'passport', note: 'Rasm xira, pastki qatorni o‘qib bo‘lmayapti.', public: true, by: { id: 2, name: 'Nodira Aliyeva' } },
            { id: 3, at: '2026-12-04 10:00:00', kind: 'edit', status: null, unusual: false, doc: null, note: 'app_number,tracking', public: false, by: { id: 2, name: 'Nodira Aliyeva' } },
            { id: 4, at: '2026-12-05 10:00:00', kind: 'note', status: null, unusual: false, doc: null, note: 'Universitetga qo‘ng‘iroq qildim, javob dushanba kuni.', public: false, by: { id: 2, name: 'Nodira Aliyeva' } },
            { id: 5, at: '2026-12-20 10:00:00', kind: 'letter', status: null, unusual: false, doc: null, note: 'Admission result', public: true, by: null },
            { id: 6, at: '2026-12-21 10:00:00', kind: 'status', status: 'accepted', unusual: true, doc: null, note: '', public: true, by: { id: 2, name: 'Nodira Aliyeva' } },
          ]} />
          <Letters letters={[{ id: 1, application_id: 1, from: 'admission@sejong.example', subject: 'Admission result', body: 'Dear applicant,\n\nWe are pleased to inform you …', source: 'mail', suggested: 'accepted', handled: false, files: [], created_at: '2026-12-20 10:00:00' }]} foot={() => <Btn>Ko‘rib chiqdim</Btn>} />
        </div>
      </Section>
      <Section title="Suhbat"><Chat empty={<p className="muted">Savolingizni yozing.</p>} /></Section>
      {up && <UploadSheet what={up} onClose={() => setUp(null)} />}
    </>
  );
}
/** The catalog comes from the demo's server; the other answers are made up here. */
const said = [
  { id: 1, staff: true, author: 'Dilnoza', body: 'Assalomu alaykum! Pasportingizning muddati 2027-yil mayda tugaydi. Koreya uchun yangisini olish kerak bo‘ladi.', application_id: null, created_at: '2026-12-21 05:10:00', read: true },
  { id: 2, staff: false, author: 'Malika Karimova', body: 'Rahmat, ertaga topshiraman.', application_id: null, created_at: '2026-12-21 05:12:00', read: true },
  { id: 3, staff: true, author: 'Dilnoza', body: 'Navbatga shu yerda yozilasiz: https://my.gov.uz', application_id: 4, created_at: '2026-12-22 04:00:00', read: false },
];
const real = window.fetch.bind(window);
window.fetch = async (url, init) => {
  const path = String(url);
  if (path.startsWith('/api/catalog') || path.startsWith('/api/data')) return real(url, init);
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  await new Promise((r) => setTimeout(r, 300));
  if (path.includes('/messages') && init?.method === 'POST') return answer({ error: 'too_many' }, 429);
  if (path.includes('/messages')) return answer({ student: { id: 1, name: 'Malika Karimova' }, messages: path.includes('after=') ? [] : said });
  return answer({ error: 'not_found' }, 404);
};

function Gallery() {
  const [text, setText] = useState('');
  const [date, setDate] = useState('2007-04-15');
  const [one, setOne] = useState<'a' | 'b' | 'c' | ''>('a');
  const [many, setMany] = useState<('kr' | 'eu' | 'us')[]>(['kr']);
  const [on, setOn] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [tab, setTab] = useState<'x' | 'y' | 'z'>('x');
  return (
    <Page title="Arizalar" actions={<Menu label="Yana" items={[{ label: 'Tahrirlash', icon: 'pencil-simple', run: () => toast('Tahrirlash') }, { label: 'O‘chirish', icon: 'trash', bad: true, run: () => {} }]} />} aside={<><div className="panel"><h2 className="h3">Hozir kimda?</h2><p>Navbat bizda. Hujjatlaringizni 24-dekabrgacha tekshiramiz.</p></div><Route line={line({})} shape="col" /></>}>
      <div className="panel brand stack">
        <p className="answer">Pasportingizni yuklang</p>
        <p className="lead">Shundan keyin 14 ta universitetga ariza yuborsa bo‘ladi.</p>
        <div className="cluster"><Btn icon="upload-simple">Yuklash</Btn><Btn kind="line">Keyinroq</Btn></div>
      </div>
      <Section title="Yo‘l" action={<a href="#x" className="link">Hammasi</a>}>
        <div className="stack g32">
          <Route line={line({})} shape="auto" />
          <Route line={line({ sender: 'student', send_due: null })} shape="auto" />
          <Route line={line({ status: 'accepted', dates: { draft: '2026-10-01 09:00:00', submitted: '2026-10-10 09:00:00', sent: '2026-10-15 09:00:00', review: '2026-10-20 09:00:00', accepted: '2026-12-20 09:00:00' }, interview: 'no', originals: false })} shape="auto" />
          <Route line={line({ status: 'fix' })} shape="mini" />
          <Route line={line({ status: 'rejected', dates: { draft: '2026-10-01 09:00:00', submitted: '2026-10-10 09:00:00', sent: '2026-10-15 09:00:00', rejected: '2026-12-20 09:00:00' } })} shape="mini" />
        </div>
      </Section>
      <Section title="Koshinlar">
        <div className="cluster g8">{SLUGS.map((s) => <Tile key={s} word={s} size={88} />)}</div>
        <div className="cluster g8" style={{ marginTop: 16 }}>{SLUGS.slice(0, 8).map((s) => <Tile key={s} word={s} size={64} plain />)}</div>
      </Section>
      <Section title="Ro‘yxat">
        <Rows>
          <Row to="/u/sejong" lead={<Tile word="sejong" size={60} />} title="Sejong University" sub={<><Flag country="KR" /> Seul, 25-maygacha</>} end={<GroupLetter group="a" />} />
          <Row to="/u/inha" lead={<Tile word="inha" size={60} />} title="Inha University" sub={<><Flag country="KR" /> Incheon</>} end={<GroupLetter group="b" />} />
          <Row lead={<Avatar name="Malika Karimova" />} title="Malika Karimova" sub="IELTS 6.5" end={<StatusMark status="fix" />} />
        </Rows>
        <Estimate />
      </Section>
      <Section title="Holatlar">
        <div className="cluster g20" style={{ marginTop: 14 }}>{(['draft', 'submitted', 'fix', 'review', 'accepted', 'rejected', 'withdrawn'] as const).map((s) => <StatusMark key={s} status={s} />)}</div>
        <div className="cluster" style={{ marginTop: 14 }}><Tag>Bakalavr</Tag><Tag tone="ok">Tasdiqlandi</Tag><Tag tone="warn">taxminan</Tag><Tag tone="bad">Rad etildi</Tag></div>
        <div style={{ marginTop: 14 }}><Meter value={72} label="Profil" /></div>
      </Section>
      <Section title="Xabarlar">
        <div className="stack g12">
          <Banner title="Internet yo‘q">Oxirgi ma’lumot ko‘rsatilyapti.</Banner>
          <Banner tone="ok" title="Hujjat tasdiqlandi" />
          <Banner tone="warn" title="Yuborishga 3 kun qoldi" action={<Btn size="s">Yuborish</Btn>}>Arizani bizga 24-dekabrgacha yuboring.</Banner>
          <Banner tone="bad" title="Rasm xira chiqqan">Yangi surat yuklang.</Banner>
        </div>
      </Section>
      <Section title="Tugmalar">
        <div className="cluster"><Btn>Yuborish</Btn><Btn kind="soft">Saqlash</Btn><Btn kind="line" icon="plus">Qo‘shish</Btn><Btn kind="quiet">Bekor qilish</Btn><Btn kind="danger" icon="trash">O‘chirish</Btn><Btn busy>Yuborilmoqda</Btn><Btn disabled>Yuborish</Btn><Btn size="s">Kichik</Btn><Btn size="l">Katta</Btn><IconBtn icon="bell" label="Bildirishnomalar" count={3} /></div>
        <div className="cluster" style={{ marginTop: 12 }}><Btn kind="soft" onClick={() => setSheet(true)}>Oyna</Btn><Btn kind="soft" onClick={() => void confirm({ title: 'Arizani o‘chirasizmi?', text: 'Uni qaytarib bo‘lmaydi.', yes: 'O‘chirish', danger: true })}>Savol</Btn><Btn kind="soft" onClick={() => toast('Saqlandi')}>Xabar</Btn></div>
      </Section>
      <Section title="Maydonlar">
        <div className="cols">
          <Input label="Familiya" value={text} onChange={setText} placeholder="KARIMOVA" hint="Pasportdagidek, lotin harflari bilan" />
          <Input label="Pasport raqami" value="AA123" onChange={() => {}} error="Ikki harf va yetti raqam bo‘ladi: AA1234567" />
          <DateField label="Tug‘ilgan sana" value={date} onChange={setDate} />
          <Select label="Baholash tizimi" value="5" onChange={() => {}} options={[{ value: '5', label: '5 ballik' }, { value: '100', label: '100 ballik' }]} />
          <Input label="Byudjet" optional unit="USD" value="4000" onChange={() => {}} inputMode="numeric" />
          <Password label="Parol" value={text} onChange={setText} />
          <div className="whole"><Choice label="Daraja" value={one} onChange={setOne} options={[{ value: 'a', label: 'Bakalavr' }, { value: 'b', label: 'Magistratura' }, { value: 'c', label: 'Til kursi' }]} /></div>
          <div className="whole"><Choice many label="Mintaqa" value={many} onChange={setMany} options={[{ value: 'kr', label: 'Koreya' }, { value: 'eu', label: 'Yevropa' }, { value: 'us', label: 'Amerika' }]} /></div>
          <div className="whole"><TextArea label="Izoh" value={text} onChange={setText} /></div>
          <Tick checked={on} onChange={setOn} hint="Istalgan payt bekor qilish mumkin">Ma’lumotlarim universitetga yuborilishiga roziman</Tick>
          <Switch checked={on} onChange={setOn} label="Pochtaga ham yuborilsin" hint="Muhim xabarlar emailga ham boradi" />
          <div className="whole"><SearchBox label="Universitet nomi" value={text} onChange={setText} /></div>
        </div>
      </Section>
      <Section title="Bo‘limlar"><Tabs label="Bo‘limlar" value={tab} onChange={setTab} tabs={[{ key: 'x', label: 'Ish', count: 4 }, { key: 'y', label: 'Universitetda', count: 12 }, { key: 'z', label: 'Yakunlangan' }]} /></Section>
      <Section title="Jadval"><Facts items={[['O‘qish narxi', '3 000 – 3 600 USD yiliga'], ['Ariza to‘lovi', '100 000 KRW'], ['Til talabi', 'IELTS 5.5 yoki TOPIK 3']]} /></Section>
      <Empty icon="paper-plane-tilt" title="Hali ariza yo‘q" action={<Btn to="/study">Universitet tanlash</Btn>}>Universitet tanlang, qolganini birga qilamiz.</Empty>
      <Skeleton />
      <Langs />
      {sheet && <Sheet title="Hujjat yuklash" onClose={() => setSheet(false)} foot={<Btn>Yuklash</Btn>}><p>Pasportning rasmli betini yuklang.</p></Sheet>}
    </Page>
  );
}

const q = new URLSearchParams(location.search);
function Root() {
  const [lang, setLang] = useState<Lang>((q.get('lang') as Lang) ?? 'uz');
  const [theme, setTheme] = useState<Theme>('auto');
  useEffect(() => void (document.documentElement.lang = lang), [lang]);
  const slim = !window.matchMedia('(min-width: 1024px)').matches;
  const none = async () => undefined;
  return (
    <Ctx.Provider value={{
      user: { id: 1, email: 'talaba@example.com', email_verified: true, name: 'Malika Karimova', role: (q.get('role') as 'student') ?? 'student', lang, has_password: true, has_google: false, consent: true, mail_on: true },
      features: { google: true, mail: true, push: null, files: true, setup: false }, org: { name: 'ApplyFuture', phone: '', telegram: '', email: '', address: '', hours: null },
      lang, setLang, theme, setTheme, pulse: { notices: 2, newest: 2, messages: 1, queue: 4, requests: 1, stamp: '', me: 1 }, online: true, reload: none, signOut: async () => {}, versions: undefined,
    }}>
      <Shell slim={slim}>{q.has('facts') ? <FactsGallery of={q.get('facts')!} /> : q.has('parts') ? <Page title="Bo‘laklar"><Parts /></Page> : <Gallery />}</Shell>
      <Floats />
    </Ctx.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Root />);
