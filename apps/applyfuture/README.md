# ApplyFuture

O‘zbekistonlik abituriyent va talabalar Koreya, Yevropa va Amerika universitetlariga hujjat
topshiradigan ilova. Telefonda (Android, iPhone), kompyuterda (Windows, macOS) va brauzerda
ishlaydi. Tillari: o‘zbek, rus, ingliz.

**Sayt: https://applyfuture.braimov2002.workers.dev**

## Kim nima qiladi

| Kim | Nima qila oladi |
| --- | --- |
| **Talaba** | O‘zi haqida bir marta yozadi va hujjatlarini bir marta yuklaydi. Ilova qaysi universitetlarga kira olishini talablar bo‘yicha hisoblaydi. Universitet tanlaydi, yetishmayotgan hujjatlarni ko‘radi, «Yuborish»ni bosadi va arizasi qayerdaligini oxirigacha kuzatadi |
| **Xodim** | Hujjatlarni tekshiradi, arizani universitetga uning o‘z tartibida topshiradi, holatini yangilaydi, talabaga yozadi |
| **Admin** | Xodim qila oladigan hamma narsa, bundan tashqari: xodimlar, universitetlar ro‘yxati, agentlik ma'lumotlari, qoidalar, ulanishlar |

Arizaning yo‘li: **qoralama** → **yuborildi** → **tekshirilmoqda** → **universitetga topshirildi**
→ **universitet ko‘rib chiqyapti** → **qabul qilindi** yoki **rad etildi**. Har bir o‘zgarish
haqida talabaga ilovada, telefonga bildirishnoma bilan va (pochta ulangan bo‘lsa) emailga xabar boradi.

Ilova hech kimga qabulni kafolatlamaydi. «Kira olasiz» degani e'lon qilingan talablarga mos
kelishini bildiradi, qarorni universitet chiqaradi.

## Birinchi kirish

1. Saytni oching. Hali admin bo‘lmasa, kirish sahifasida **Ilovani sozlash** havolasi turadi.
2. Sozlash kodini, ismingizni, email va parolingizni kiriting. Kod bir marta ishlaydi. U kalitlar
   faylida `SETUP_CODE` nomi bilan yozilgan.
3. **Yana → Agentlik**: nomi, telefoni, Telegrami, manzili va ish vaqti. Talabalar shularni ko‘radi.
4. **Yana → Xodimlar**: xodim qo‘shing. Ilova har biriga bir martalik havola beradi, uni xodimga o‘zingiz yuborasiz.
5. **Yana → Universitetlar**: ro‘yxat tayyor keladi. Har bir universitetni rasmiy sahifasi bilan
   solishtirib, **To‘g‘ri, tekshirdim**ni bosing. Shungacha talabaga «Xodimimiz hali tasdiqlamagan» deb ko‘rinadi.

## Talabalar kelishidan oldin: Workers Paid

Birinchi haqiqiy talabadan oldin Cloudflare’da **Workers & Pages → Plans**dan **Workers Paid**ni yoqing (oyiga 5 dollardan).
Bepul tarif bitta so‘rovga 10 ms protsessor vaqti beradi, parol bilan kirish esa taxminan 13 ms oladi. Sinab ko‘rish uchun
bu yetadi, lekin Cloudflare bunday so‘rovni to‘xtatishga haqli: unda odam 1102 xatosini ko‘radi.

Bepul tarifning kunlik chegarasi ham bor: 100 000 ta so‘rov va bazaga 100 000 ta yozuv. Tugasa, ilova «Bugungi yuklama
chegaraga yetdi» deydi va Toshkent vaqti bilan ertalab soat 5 dan keyin yana ishlaydi. Nima bo‘layotgani
**apply → Metrics → Errors by outcome**da ko‘rinadi: u yerda `Exceeded CPU limit` bo‘lsa, tarif torlik qilyapti.

## Kalitlar

`scripts/keys.mjs` yaratgan fayl (`FILE_KEY`, `SETUP_CODE`, `VAPID_…`) va Android ilovasining imzo
kaliti repozitoriyda **yo‘q**. Ularni ikki joyda, masalan fleshka va shaxsiy bulutda saqlang.

- `FILE_KEY` yo‘qolsa, talabalarning hujjatlarini hech kim, hatto siz ham ocha olmaysiz. Uni hech qachon almashtirmang.
- Kalitlar Cloudflare’da **Workers & Pages → apply → Settings → Variables and Secrets** ichida turadi.
  Dasturchi email va Google kalitlarini ham shu yerga yozishi mumkin (`GMAIL_USER`, `GMAIL_PASSWORD` yoki `MAIL_FROM`,
  `RESEND_API_KEY`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`): bu yerdagisi ilovada yozilganidan ustun turadi.

## Keyin ulasa bo‘ladigan narsalar

Bularsiz ham ilova ishlaydi. Email va Google bilan kirish ilovaning o‘zida ulanadi:
**Yana → Agentlik → Ulanishlar**. Ilova har birini avval sinab ko‘radi, ishlasagina saqlaydi.

**Google bilan kirish**

1. [console.cloud.google.com](https://console.cloud.google.com) da loyiha oching, **Google Auth Platform** bo‘limida
   ilova nomi va emailingizni kiriting, turi **External**.
2. **Clients → Create client → Web application**. **Authorized redirect URIs**ga
   `https://applyfuture.braimov2002.workers.dev/api/auth/google/callback` ni yozing.
3. Chiqqan **Client ID** va **Client secret**ni ilovadagi **Ulanishlar → Google bilan kirish**ga qo‘ying.
4. Google’da **Audience → Publish app**ni bosing. Bosilmasa, faqat o‘zingiz qo‘shgan sinovchilar kira oladi.

**Email xabarlar, oddiy Gmail bilan** (domen kerak emas, kuniga 500 tagacha xat)

1. Agentlik uchun alohida Gmail oching: talabalar xatlarni shu manzildan oladi va javobini shunga yozadi.
2. Shu Gmail’da [ikki bosqichli tekshiruv](https://myaccount.google.com/signinoptions/twosv)ni yoqing.
3. [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) sahifasida nomiga `ApplyFuture` deb yozib,
   ilova paroli yarating. Google 16 ta harf ko‘rsatadi. Bu Gmail’ning o‘z paroli emas, uni hech kimga bermang.
4. Gmail manzili va shu 16 harfni ilovadagi **Ulanishlar → Email**ga yozing. O‘zingizga sinov xati keladi.

Gmail’ning paroli almashsa, Google ilova parollarini ham o‘chiradi. Ilova buni adminlarga aytadi: yangisini yaratib, qayta ulang.

**Email xabarlar, o‘z domeningiz bilan**

1. [resend.com](https://resend.com) da domeningizni qo‘shing va u ko‘rsatgan DNS yozuvlarini domeningizga kiriting.
2. U yerda API kalit yarating va uni jo‘natuvchi manzil (masalan `xabar@domeningiz.uz`) bilan **Ulanishlar → Email**ga yozing.

Pochta ulanmaguncha parolni unutgan talabaga admin uning sahifasidan yangi parol havolasini beradi.

**Universitet xatlari ilovaga o‘zi tushishi** (domen Cloudflare’da bo‘lishi kerak)

Domenda **Email Routing**ni yoqing, **Catch-all** xatlarni `apply` Worker’iga yo‘naltiring va
Cloudflare’dagi **Variables and Secrets**ga `INBOX_DOMAIN` nomi bilan domenni yozing. Shunda har bir talabaning o‘z manzili bo‘ladi, unga kelgan
javob arizasiga o‘zi ulanadi va xodimga ko‘rinadi.

**Hujjatlar uchun katta joy (R2)**

Hozir hujjatlar shifrlangan holda bazada turadi, chegarasi 500 MB: taxminan 30–45 talaba.
Qancha joy band bo‘lgani **Ulanishlar**da ko‘rinadi. Joy tugab ish to‘xtab qolmasligi uchun ilova uning bir qismini saqlab turadi:

- 360 MB dan oshsa, faqat xodim biriktirilgan yoki arizasini xodim olgan talaba hujjat yuklay oladi;
- 420 MB dan oshsa, hech kim hujjat yuklay olmaydi, qolgan hamma narsa ishlayveradi;
- 460 MB dan oshsa, yangi hisob ochilmaydi, xodim biriktirilmagan talaba esa yozilganini faqat o‘qiy oladi.

Ko‘paysa, Cloudflare’da **R2**ni yoqing (karta so‘raydi, 10 GB gacha bepul), `apply-files` nomli bucket oching va
`wrangler.jsonc`ga qo‘shing:

```jsonc
"r2_buckets": [{ "binding": "FILES", "bucket_name": "apply-files" }]
```

Yangi hujjatlar R2’ga tushadi, eskilari joyida ochilaveradi.

## Universitetlar ro‘yxati

Ma'lumot ikki qadamda kiradi:

1. **Qoralama.** `catalog/drafts/<davlat>/<nomi>.json` fayli: har bir raqam yonida rasmiy sahifa havolasi, sahifadan iqtibos va
   sana. Qoidalari [catalog/FORMAT.md](catalog/FORMAT.md) da. Eng muhimi: taxmin yozilmaydi, sahifada yo‘q narsa «aniqlanmagan» bo‘ladi.
2. **Tasdiq.** Moderator ilovada (**Catalog** bo‘limi) havolani ochib solishtiradi va tasdiqlaydi. Shundan keyingina talaba ko‘radi.

Qoralamani bazaga `npm run catalog:import` yoki ilovadagi «Import» olib kiradi; odam tasdiqlagan yoki yozgan narsa o‘zgarmaydi.
`catalog/leads` – eski, tasdiqlanmagan yozuvlar; ilova ularni o‘qimaydi.

## Boshqa qismlar

- `apps/applyfuture-desktop`: Windows va macOS dasturi.
- `apps/apply-android`: Android ilovasi.
- O‘rnatish fayllari `apply-setup` relizida, saytdagi `/install` sahifasi o‘shalarga olib boradi.

## Dasturchi uchun

```bash
npm install
npm run demo -w @applyfuture/app                          # hammasi shu kompyuterda, o‘ylab topilgan odamlar bilan
npx vitest run apps/applyfuture                              # server va qoidalar testlari
node apps/applyfuture/test/browser/run.mjs --web 5173        # demo ishlab turganda: brauzerda odamdek bosib chiqadi
npm run catalog:check -w @applyfuture/app                 # qoralama fayllar to‘g‘rimi
```

- `src/shared`: server va ekranlar birga ishlatadigan qoidalar (moslik, holatlar, hujjatlar ro‘yxati).
- `src/server`: Hono API, Cloudflare Worker, ma'lumotlar D1 (SQLite) bazasida. Har 10 daqiqada ishlaydigan qism `daily.ts` da.
- `src/client`: React ekranlari. Matnlar `i18n`, umumiy qismlar `ui` ichida; hammasi bir sahifada: `gallery.html`.

Yangi joyga birinchi marta chiqarish (`apps/applyfuture` ichida):

```bash
npx wrangler d1 create apply                           # chiqqan database_id ni wrangler.jsonc ga yozing
node scripts/keys.mjs /xavfsiz/joy/apply-keys.json
npm run deploy                                         # yoki deploy:embedded, fayl yuklash ishlamaydigan tarmoqda
npx wrangler secret bulk /xavfsiz/joy/apply-keys.json
npm run catalog:import                                 # CLOUDFLARE_ACCOUNT_ID va CLOUDFLARE_API_TOKEN kerak
```

Sayt ochilgach GitHub’da **Actions → Apply setup files → Run workflow**ni bosing: Windows, macOS va Android
fayllari relizga sayt ishlab turgandagina qo‘yiladi, ungacha `/install`dagi havolalar bo‘sh bo‘ladi.

Keyin `main` tarmog‘ida `apps/applyfuture` o‘zgarsa, sayt testlardan o‘tgach o‘zi yangilanadi («Apply deploy», GitHub’da
`CLOUDFLARE_API_TOKEN` va `CLOUDFLARE_ACCOUNT_ID` sirlari bo‘lsa). Repozitoriy ochiq: unga
kalit, odamlarning ismi va agentlik ma'lumotlari qo‘yilmaydi.
