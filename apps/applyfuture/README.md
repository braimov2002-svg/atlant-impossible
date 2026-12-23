# ApplyFuture

**Apply once. Shape your future.** Bitta profil. Butun kelajaging.

Talaba o‘zi haqida bir marta yozadi, hujjatlarini bir marta yuklaydi, o‘ziga mos universitet va dasturni
topadi, arizasini tayyorlaydi va javobgacha kuzatadi. Bitta hisob Windows, iPhone, Android va brauzerda ishlaydi.
Tillari: ingliz (asosiy), o‘zbek, rus.

**Sayt: https://applyfuture.braimov2002.workers.dev**

Hozir tayyor bo‘lgan bo‘lim: **Study** (til kursi, tayyorlov, bakalavr, magistratura, doktorantura). Global, Research,
Skills va Career keyingi bosqichlarda qo‘shiladi, ungacha menyuda ko‘rinmaydi.

## Kim nima qiladi

| Kim | Nima qila oladi |
| --- | --- |
| **Talaba** | Anketani to‘ldiradi va har bir dastur bo‘yicha javob oladi: **A** hozir topshirish mumkin, **B** shart bilan mumkin, **C** bir qadam qoldi. Nega mosligi, nima yetishmasligi va keyingi qadam yoziladi. Hujjatlarini yuklaydi, ariza tayyorlaydi |
| **Xodim** | Hujjatlarni tekshiradi, talabaga yozadi, hamkor universitetga arizani topshiradi. **Katalog**da har bir ma'lumotni rasmiy sahifa bilan solishtirib tasdiqlaydi |
| **Administrator** | Xodim qila oladigan hamma narsa, bundan tashqari: davlat ochish, universitetni e'lon qilish, xodimlar, ofis sozlamalari |

**Arizani universitetga kim yuboradi?** Buni universitetning o‘zi hal qiladi:

- *Tashqi portal* (hozircha hamma universitet): talaba arizani universitetning o‘z saytida **o‘zi** topshiradi. Ilova unga
  tekshirilgan hujjatlar paketini va qadamma-qadam yo‘riqnomani beradi, talaba esa topshirganini va universitet nima
  deganini shu yerda o‘zi belgilaydi. Adashib «topshirdim» deb belgilasa, undan keyin hech narsa o‘zgarmagan bo‘lsa, o‘zi
  qaytarib oladi. Universitet saytining paroli hech qachon so‘ralmaydi.
- *Hamkor* (shartnoma bo‘lsa): paketni universitetga bizning xodim topshiradi.

Ilova hech kimga qabulni kafolatlamaydi va foiz yozmaydi. «Hozir topshirish mumkin» degani e'lon qilingan talablar
bajarilganini bildiradi, qarorni universitet chiqaradi.

## Windows kompyuterda sinab ko‘rish

Bu nusxa faqat sizning kompyuteringizda ishlaydi, ichida o‘ylab topilgan odamlar va **DEMO** belgili universitetlar bor.
Internetdagi saytga tegmaydi, uni bemalol buzib ko‘rsangiz bo‘ladi.

1. [nodejs.org/en/download](https://nodejs.org/en/download) sahifasidan Node.js’ning **LTS** deb yozilgan versiyasini (24 yoki undan
   yangisini) **Windows Installer (.msi)** tugmasi bilan yuklab oling va oching. Litsenziyaga rozilik belgisini qo‘ying, qolgan
   hamma savolga **Next**, oxirida **Install** desangiz bo‘ladi.
2. [Loyihaning ZIP faylini](https://github.com/braimov2002-svg/atlant-impossible/archive/refs/heads/claude/happy-cori-av6vdh.zip)
   yuklab oling. Faylni sichqonchaning o‘ng tugmasi bilan bosib, **Extract All**ni (ruscha Windows’da **Извлечь все**) tanlang.
3. Ochilgan papkaga kiring. Ichida xuddi shu nomli yana bitta papka bo‘lsa, unga ham kiring: `apps` va `package.json` ko‘rinib
   turgan joy kerak. Oyna tepasidagi manzil satriga `cmd` deb yozib, **Enter** bosing: qora oyna ochiladi.
4. Shu oynaga birinchi buyruqni yozing va **Enter** bosing. U bir necha daqiqa ishlaydi va faqat birinchi safar kerak. Oxirida
   `added … packages` yozuvi chiqadi, `npm warn` yozuvlariga e'tibor bermang:

   ```bat
   npm install
   ```

5. Keyin ilovani ishga tushiring:

   ```bat
   npm run demo -w @applyfuture/app
   ```

6. Bir-ikki daqiqada `READY` yozuvi chiqadi. Shunda brauzerda **http://127.0.0.1:5173** ni oching; sayt boshqa tilda ochilsa,
   tepadagi **O‘z** ni bosing. **Kirish** tugmasi orqali quyidagi hisoblardan biriga kiring, hammasining paroli `namuna-parol`:

   | Email | Kim |
   | --- | --- |
   | `talaba@example.com` | hujjatlari tayyor talaba |
   | `sertifikatsiz@example.com` | til sertifikati yo‘q talaba |
   | `yangi@example.com` | endi ro‘yxatdan o‘tgan talaba |
   | `xodim@example.com` | xodim |
   | `admin@example.com` | administrator |

Qora oyna ochiq turguncha ilova ishlaydi. To‘xtatish uchun shu oynada **Ctrl + C** ni bosing, savol chiqsa,
`Y` deb yozib, **Enter** bosing. Keyingi safar 3-, 5- va 6-qadam yetadi. Hammasini boshidan boshlash kerak bo‘lsa:
`npm run demo -w @applyfuture/app -- --fresh`.

Biror narsa chiqmasa, qora oynadagi yozuvga qarang:

- «npm is not recognized» (ruschada «не является внутренней или внешней командой»): Node.js o‘rnatilmagan yoki qora oyna
  undan oldin ochilgan. Oynani yopib, 3-qadamdan qaytadan boshlang.
- «is already in use»: ilova boshqa oynada ishlab turibdi. O‘shandan foydalaning yoki uni to‘xtating.
- «Microsoft Visual C++ Redistributable»: Windows’ga shu dastur kerak. Uni yozuvdagi havoladan o‘rnatib, 5-qadamni takrorlang.

## Internetdagi saytga birinchi kirish

1. Saytni oching, boshqa tilda bo‘lsa, tepadagi **O‘z** ni bosing. Hali administrator bo‘lmasa, **Kirish** sahifasida
   **Ilovani sozlash** tugmasi turadi.
2. O‘rnatish kodini, ismingizni, email va parolingizni yozing. Kod bir marta ishlaydi. U kalitlar faylida `SETUP_CODE` nomi bilan turadi.
3. **Ofis sozlamalari → Aloqa**: nom, telefon, Telegram, email, manzil va ish vaqti. Talabalar shularni ko‘radi.
4. **Xodimlar → Xodim qo‘shish**: ilova har biriga bir martalik havola beradi (7 kun ishlaydi), uni xodimga o‘zingiz yuborasiz.
5. **Katalog → Janubiy Koreya**: birinchi 10 ta universitet qoralama bo‘lib turibdi, talaba ularni ko‘rmaydi. Avval
   **Ro‘yxatni ko‘rsatish**ni bosib, davlat tan olgan muassasalar ro‘yxatini (vazirlik yoki akkreditatsiya organi sahifasini) yozing.
   Keyin har bir universitetda uch ish bor:
   - **Sahifalar bo‘yicha**: rasmiy sahifani oching, undagi ma'lumotlarni solishtiring va belgilab, birdan tasdiqlang;
   - **Akkreditatsiya qo‘shish**: u qoralamada yo‘q. O‘sha ro‘yxatning havolasi tayyor turadi: sahifani oching, universitetni undan
     toping va tasdiqlang;
   - **E'lon qilish**: shundan keyin talaba uni ko‘radi. Bu tugma faqat administratorda bor. Xodimlar ishini tugatgan
     universitet **Katalog**ning birinchi sahifasida «1 ta muassasa e'lon qilishga tayyor» deb ko‘rinib turadi.

Telefonda bu bo‘limlar **Yana** tugmasi ostida.

## Universitetlar ma'lumoti

Ma'lumot ikki qadamda kiradi:

1. **Qoralama.** Uni sun'iy intellekt yoki xodim rasmiy sahifadan ko‘chiradi: har bir talab, narx va muddat yonida sahifa
   havolasi, o‘sha joydan iqtibos va o‘qilgan sana turadi. Sahifada yo‘q narsa taxmin qilinmaydi, «aniqlanmagan» bo‘lib qoladi.
2. **Tasdiq.** Odam havolani ochadi, solishtiradi va tasdiqlaydi. Faqat shundan keyin talaba ko‘radi.

Nimalarni bilish kerak:

- **Akkreditatsiyasi tasdiqlanmagan** muassasa qidiruvga chiqmaydi. Dalil rasmiy ro‘yxatdan (vazirlik yoki akkreditatsiya organi) olinadi.
- Tasdiqlangan ma'lumot **6 oydan keyin** yoki qabul mavsumi o‘tganda eskiradi: dastur A guruhidan chiqadi. Akkreditatsiya eskirsa
  yoki muddati tugasa, muassasa qidiruvdan ham chiqadi. Qayta tekshirish kerak bo‘lganlari **Katalog**ning birinchi sahifasida,
  **Hozir kutayotgan ishlar** ostida turadi.
- Yangi mavsum e'lon qilinganda hammasini qo‘lda yozish shart emas: yangi qoralama faylni universitetning **Umumiy →
  Yangiroq faylni kiritish** bo‘limidan kiriting va sahifalar bo‘yicha birdan tasdiqlang. O‘tgan
  mavsumnikini har bir sahifa ostidagi bitta tugma o‘chiradi.
- Rasmiy sahifaning manzili o‘zgarsa, sahifa yonidagi **Tahrirlash → Shu sahifaning manzili o‘zgargan**ni bosib, yangisini yozing:
  ma'lumotlar o‘chmaydi, faqat qaytadan solishtiriladi.
- Yangi davlat koddan emas, **Katalog → Davlat qo‘shish**dan qo‘shiladi. Rasmiy ro‘yxatda nechta muassasa borligi yozilsa,
  ilova «N tadan M tasi kiritilgan» deb ko‘rsatadi.
- Talabaning **Xato haqida xabar berish** tugmasi bilan yozganlari ham **Katalog**ning birinchi sahifasiga tushadi.
- **Hisobotni nusxalash** nechta universitet va dastur kiritilgani, nechtasi tasdiqlangani va nima yetishmayotganini matn qilib beradi.

Qoralama fayllar `catalog/drafts/<davlat>/<nomi>.json` da, qoidalari [catalog/FORMAT.md](catalog/FORMAT.md) da. Bazaga
`npm run catalog:import` yoki **Katalog → davlat nomi → Fayldan kiritish** olib kiradi; odam tasdiqlagan yoki yozgan narsa o‘zgarmaydi.
`catalog/leads` ichidagi 64 ta eski yozuv tasdiqlanmagan, ilova ularni o‘qimaydi.

## Talabalar kelishidan oldin: Workers Paid

Birinchi haqiqiy talabadan oldin Cloudflare’ning [Workers plans](https://dash.cloudflare.com/?to=/:account/workers/plans) sahifasida
**Workers Paid**ni yoqing (oyiga 5 dollardan). Keyin saytni bir marta qayta chiqaring (GitHub’da **Actions → ApplyFuture deploy →
Run workflow** yoki dasturchi `npm run deploy` bilan): yangi chegara faqat to‘lovdan keyin chiqarilgan versiyaga amal qiladi.

Bepul tarif bitta so‘rovga 10 ms protsessor vaqti beradi, parol bilan kirish esa taxminan 13 ms oladi. Sinab ko‘rish uchun
bu yetadi, lekin Cloudflare bunday so‘rovni to‘xtatishga haqli: unda odam 1102 xatosini ko‘radi.

Bepul tarifning kunlik chegarasi ham bor: 100 000 ta so‘rov va bazaga 100 000 ta yozuv. Tugasa, ilova «Bugungi yuklama
chegaraga yetdi» deydi va Toshkent vaqti bilan ertalab soat 5 dan keyin yana ishlaydi. Nima bo‘layotgani
**applyfuture → Metrics → Errors by outcome**da ko‘rinadi: u yerda `Exceeded CPU limit` bo‘lsa, tarif torlik qilyapti.

## Kalitlar

Kalitlar fayli (`FILE_KEY`, `SETUP_CODE`, `VAPID_…`) va Android ilovasining imzo kaliti repozitoriyda **yo‘q**. Ularni ikki
joyda, masalan fleshka va shaxsiy bulutda saqlang.

- `FILE_KEY` yo‘qolsa, talabalarning hujjatlarini hech kim, hatto siz ham ocha olmaysiz. Uni hech qachon almashtirmang.
- Android imzo kaliti yo‘qolsa, ilovaning yangi versiyasi telefonlardagi eskisining ustiga o‘rnatilmaydi.
- Serverdagi kalitlar Cloudflare’da **Workers & Pages → applyfuture → Settings → Variables and Secrets** ichida turadi. Yangisini
  **Add** bilan qo‘shing, turi **Secret** bo‘lsin, oxirida **Deploy**ni bosing: **Text** turidagisi sayt yangilanganda o‘chib ketadi.
  Dasturchi email va Google kalitlarini ham shu yerga yozishi mumkin (`GMAIL_USER`, `GMAIL_PASSWORD` yoki `MAIL_FROM`,
  `RESEND_API_KEY`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`): bu yerdagisi ilovada yozilganidan ustun turadi.

## Keyin ulasa bo‘ladigan narsalar

Bularsiz ham ilova ishlaydi. Email va Google bilan kirish ilovaning o‘zida ulanadi: **Ofis sozlamalari → Ulanishlar**.
Ilova har birini avval sinab ko‘radi, ishlasagina saqlaydi.

**Google bilan kirish**

1. [console.cloud.google.com](https://console.cloud.google.com) da loyiha oching, **Google Auth Platform** bo‘limida
   ilova nomi va emailingizni kiriting, turi **External**.
2. **Clients → Create client → Web application**. **Authorized redirect URIs**ga
   `https://applyfuture.braimov2002.workers.dev/api/auth/google/callback` ni yozing.
3. Chiqqan **Client ID** va **Client secret**ni darrov ilovadagi **Ulanishlar → Google bilan kirish**ga qo‘ying: ikkinchisi keyin
   to‘liq ko‘rinmaydi.
4. Google’da **Audience → Publish app**, keyin **Confirm**ni bosing. Bosilmasa, faqat o‘zingiz qo‘shgan sinovchilar kira oladi.

**Email xabarlar, oddiy Gmail bilan** (domen kerak emas, kuniga 500 tagacha xat)

1. Ilova uchun alohida Gmail oching: talabalar xatlarni shu manzildan oladi va javobini shunga yozadi.
2. Shu Gmail’da [ikki bosqichli tekshiruv](https://myaccount.google.com/signinoptions/twosv)ni yoqing.
3. [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) sahifasida nomiga `ApplyFuture` deb yozib,
   ilova paroli yarating. Google 16 ta harf ko‘rsatadi. Bu Gmail’ning o‘z paroli emas, uni hech kimga bermang.
4. Ilovada **Ulanishlar → Email → Oddiy Gmail**ni tanlab, Gmail manzili va shu 16 harfni yozing. O‘zingizga sinov xati keladi.

Gmail’ning paroli almashsa, Google ilova parollarini ham o‘chiradi. Ilova buni administratorga aytadi: yangisini yaratib, qayta ulang.

**Email xabarlar, o‘z domeningiz bilan** (Resend kuniga 100 tagacha xatni bepul yuboradi)

1. [resend.com](https://resend.com) da domeningizni qo‘shing va u ko‘rsatgan DNS yozuvlarini domeningizga kiriting.
2. U yerda API kalit yarating, ilovada **Ulanishlar → Email → O‘z domeningiz**ni tanlab, kalitni jo‘natuvchi manzil (masalan
   `xabar@domeningiz.uz`) bilan birga yozing.

Pochta ulanmaguncha parolni unutgan talabaga administrator uning sahifasidan yangi parol havolasini beradi:
**Talabalar → talabaning ismi → Boshqa amallar → Yangi parol uchun havola**.

**Ekranga bildirishnoma** (brauzerda; telefon ilovalariga keyingi versiyada qo‘shiladi)

Kalitlar faylidagi `VAPID_PUBLIC` va `VAPID_PRIVATE`ni Cloudflare’dagi **Variables and Secrets**ga qo‘ying. Shundan keyin har kim uni
o‘z qurilmasida, **Sozlamalar**dan yoqadi.

**Universitet xatlari ilovaga o‘zi tushishi** (domen Cloudflare’da bo‘lishi kerak)

Cloudflare’da **Compute → Email Service → Email Routing**ni ochib, domenni qo‘shing. **Routing Rules** ichida **Catch-all** xatlarni
`applyfuture` Worker’iga yo‘naltiring, keyin **Variables and Secrets**ga `INBOX_DOMAIN` nomi bilan domenni yozing. Shunda har bir
talabaning o‘z manzili bo‘ladi, unga kelgan javob arizasiga o‘zi ulanadi va xodimga ko‘rinadi.

**Hujjatlar uchun katta joy (R2)**

Hozir hujjatlar shifrlangan holda bazada turadi, chegarasi 500 MB: taxminan 30–45 talaba.
Qancha joy band bo‘lgani **Ulanishlar**da ko‘rinadi. Joy tugab ish to‘xtab qolmasligi uchun ilova uning bir qismini saqlab turadi:

- 360 MB dan oshsa, faqat xodim biriktirilgan yoki arizasini xodim olgan talaba hujjat yuklay oladi;
- 420 MB dan oshsa, hech kim hujjat yuklay olmaydi, qolgan hamma narsa ishlayveradi;
- 460 MB dan oshsa, yangi hisob ochilmaydi, xodim biriktirilmagan talaba esa yozilganini faqat o‘qiy oladi.

Ko‘paysa, Cloudflare’da **R2**ni yoqing (karta so‘raydi, 10 GB gacha bepul), `applyfuture-files` nomli bucket oching va
`wrangler.jsonc`ga qo‘shing:

```jsonc
"r2_buckets": [{ "binding": "FILES", "bucket_name": "applyfuture-files" }]
```

Yangi hujjatlar R2’ga tushadi, eskilari joyida ochilaveradi.

## Boshqa qismlar

- `apps/applyfuture-desktop`: Windows va macOS dasturi.
- `apps/applyfuture-mobile`: iPhone va Android ilovasi, o‘zining [qo‘llanmasi](../applyfuture-mobile/README.md) bilan.
- O‘rnatish fayllari `applyfuture-setup` relizida, saytdagi `/install` sahifasi o‘shalarga olib boradi.
- Loyihaning arxitekturasi, jadvallari va qoidalari: `docs/applyfuture/reja.html`.

## Dasturchi uchun

```bash
npm install
npm run demo -w @applyfuture/app                              # hammasi shu kompyuterda, o‘ylab topilgan odamlar bilan
npx vitest run apps/applyfuture                               # server va qoidalar testlari
node apps/applyfuture/test/browser/run.mjs --web 5173         # demo `-- --fresh --many` bilan ishlab turganda: brauzerda odamdek bosib chiqadi
npm run catalog:check -w @applyfuture/app                     # qoralama fayllar to‘g‘rimi
```

- `src/shared`: server va ekranlar birga ishlatadigan qoidalar (saralash, holatlar, hujjatlar ro‘yxati).
- `src/server`: Hono API, Cloudflare Worker, ma'lumotlar D1 (SQLite) bazasida. Har 10 daqiqada ishlaydigan qism `daily.ts` da.
- `src/client`: React ekranlari. Matnlar `i18n`, umumiy qismlar `ui` ichida; hammasi bir sahifada: `gallery.html`.
- `migrations`: bazaning tuzilishi. Internetga chiqqan fayl o‘zgartirilmaydi, yangi o‘zgarish yangi raqamli fayl bo‘ladi.

Yangi joyga birinchi marta chiqarish (`apps/applyfuture` ichida):

```bash
npx wrangler d1 create applyfuture --jurisdiction eu          # chiqqan database_id ni wrangler.jsonc ga yozing
node scripts/keys.mjs /xavfsiz/joy/applyfuture-keys.json
npm run deploy                                                # yoki deploy:embedded, fayl yuklash ishlamaydigan tarmoqda
npx wrangler secret bulk /xavfsiz/joy/applyfuture-keys.json
npm run catalog:import                                        # CLOUDFLARE_ACCOUNT_ID va CLOUDFLARE_API_TOKEN kerak
```

Sayt ochilgach GitHub’da **Actions → ApplyFuture setup files → Run workflow**ni bosing: Windows, macOS va Android
fayllari relizga sayt ishlab turgandagina qo‘yiladi, ungacha `/install`dagi havolalar bo‘sh bo‘ladi.

Keyin `main` tarmog‘ida `apps/applyfuture` o‘zgarsa, sayt testlardan o‘tgach o‘zi yangilanadi («ApplyFuture deploy», GitHub’da
`CLOUDFLARE_API_TOKEN` va `CLOUDFLARE_ACCOUNT_ID` sirlari bo‘lsa). Repozitoriy ochiq: unga
kalit, odamlarning ismi va kompaniya ma'lumotlari qo‘yilmaydi.
