# Xorijiy universitetlarga hujjat topshirish platformasi — dizayn

Sana: 2026-12-20. Ishchi nom: **Atlant Apply** *(mening qarorim; nom keyin o'zgartiriladi)*.

> **Bu birinchi reja, tarix uchun turibdi.** 2026-12-22 dan beri ilova **ApplyFuture**: amaldagi reja
> `docs/applyfuture/reja.html`, universitet topish moduli `2026-12-22-find-module-design.md`. Eng muhim farq:
> universitetning o'z saytida arizani endi talaba **o'zi** topshiradi va holatni o'zi belgilaydi; xodim faqat hamkor
> universitetga topshiradi. Talaba nomiga hisob ochilmaydi, universitet saytining paroli so'ralmaydi va saqlanmaydi.

## Nima uchun

O'zbekistonlik talaba Koreya, Yevropa va Amerika universitetlariga hujjat
topshirmoqchi bo'lsa, har bir universitetning o'z sayti, o'z formasi, o'z
hujjat ro'yxati va muddati bor. Talaba qayerga kira olishini, nima yetishmayotganini
va arizasi qaysi holatda ekanini bitta joyda ko'rmaydi.

Platforma talabaga **bitta profil** beradi: hujjatlarini bir marta yuklaydi,
o'ziga mos universitetlarni ko'radi, bittasini tanlab **«Yuborish»**ni bosadi,
keyin ariza holatini (tayyorlanmoqda, yuborildi, ko'rib chiqilmoqda, natija)
dasturda va emailda kuzatadi.

## Tadqiqot xulosasi (2026-12-19, internet bo'yicha)

Bu cheklovlar dizaynni belgilaydi:

1. **Hech bir qabul tizimida tashqi dastur ariza yuboradigan ochiq API yo'q**:
   UCAS, Common App, uni-assist, Studielink, Universitaly, Study in Korea,
   JinhakApply, UWAY. Common App va boshqalar talabadan «arizani o'zim to'ldirdim»
   deb tasdiqlashni talab qiladi; robot bilan to'ldirish qoidalarni buzadi.
2. Katta platformalar (ApplyBoard, Edvoy, Leverage Edu, Cialfo) **agentlik**
   sifatida ishlaydi: talaba bitta profil to'ldiradi, platforma xodimlari arizani
   universitet portaliga kiritadi, universitet bilan shartnoma bo'yicha komissiya oladi.
   UCAS agentlarga rasmiy «centre» sifatida ariza topshirishga ruxsat beradi.
3. **«100% kiradi» degan ma'lumot hech qayerda yo'q.** Faqat minimal talablar
   (IELTS, TOPIK, GPA) va umumiy foizlar ochiq. AQShda kafolat va'dasi aldov
   reklamasi hisoblanadi.
4. Koreya universitetlarining aksariyati onlayn formadan keyin **apostilli asl
   hujjatlarni pochta orqali** talab qiladi. O'zbek hujjatlari: apostil (my.gov.uz
   yoki Davlat xizmatlari markazi orqali), notarial tarjima.
5. Natija har universitetning o'z sahifasida, talaba paroli bilan chiqadi.
   Avtomatik kuzatishning halol yo'li — universitetdan keladigan **email xatlari**.
6. Koreya 2026 yilda agentliklarga standart shartnoma va ro'yxatdan o'tishni
   joriy qilmoqda; o'zbek talabalar vizasi bo'yicha nazorat kuchli.

## Tanlangan yo'l: agentlik + dastur (A varianti)

Foydalanuvchi 2026-12-20 da tasdiqlagan.

| Yo'l | Nima beradi | Nega tanlanmadi |
| --- | --- | --- |
| **A. Agentlik + dastur** ✅ | Talaba uchun «bitta tugma». Dastur hammasini tayyorlaydi, xodim universitet portaliga kiritadi. Pul universitet komissiyasidan. | — |
| B. Faqat dastur, talaba o'zi bosadi | Xodim kerak emas, tez ishga tushadi | «O'zi yuboradi» tajribasi yo'q; foydalanuvchi aynan shuni xohlagan |
| C. Robot portallarni o'zi to'ldiradi | To'liq avtomat ko'rinadi | Portallar qoidalarini buzadi, hisoblar bloklanadi, har portal o'zgarsa buziladi |

## Maqsadlar

- Talaba **Google hisobi** bilan kiradi.
- Profil: shaxsiy ma'lumot, ta'lim (maktab/kollej/universitet, baholar),
  til sertifikatlari (IELTS, TOEFL, TOPIK, Duolingo), byudjet, xohlagan davlat
  va yo'nalish.
- Hujjat ombori: pasport, attestat/diplom, baholar varaqasi, apostil, tarjimalar,
  sertifikatlar, bank ma'lumotnomasi, foto, motivatsion xat. Har bir hujjatning
  holati: yuklangan / xodim tekshirdi / rad etildi (sababi bilan).
- **Universitetlar ro'yxati**: qidiruv va filtr (davlat, yo'nalish, daraja, narx,
  til). Talaba o'zi universitet nomini yozib qidira oladi.
- **Tavsiya**: har bir universitet uchun «Juda mos / Mos / Qiyin» belgisi va
  sababi («IELTS talabi 6.0 — sizda 6.5 ✓», «GPA minimal 3.0 — sizda 2.8 ✗»).
  «Kira olmaydi» degan universitet ham ko'rsatiladi, nima yetishmayotgani bilan.
- **Universitet sahifasi**: talablar, kerakli hujjatlar ro'yxati (talabada
  bor/yo'q), qabul muddati va qolgan kunlar, ariza to'lovi.
- **«Yuborish»**: talaba tasdiqlaydi, ariza xodimlar navbatiga tushadi. Hujjat
  yetishmasa tugma o'rniga «Yetishmaydi: …» ro'yxati chiqadi.
- **Ariza holati** — vaqt chizig'i (har bosqich sanasi bilan):
  `Qoralama → Yuborildi → Hujjatlar pochtada → Ko'rib chiqilmoqda →
  Suhbat → Qabul qilindi / Rad etildi / Kutish ro'yxati → Taklif qabul qilindi`.
- Har holat o'zgarishida **dasturda bildirishnoma va email**.
- **Admin panel** (xodimlar uchun): arizalar navbati, hujjat tekshiruvi, ariza
  holatini yangilash, universitet katalogini boshqarish, talabaga xabar yozish.
- **Universitetdan kelgan xatlar**: har talabaning o'z yo'naltirish manzili
  (masalan `ali-7k2@inbox.<domen>`). Talaba universitet xatlarini shu manzilga
  yo'naltiradi; xat ariza tarixida ko'rinadi va xodim holatni bir bosishda yangilaydi.
- Til: o'zbek (lotin) asosiy, rus va ingliz keyingi.

## Maqsad emas (birinchi versiyada)

- Universitet portallarini robot bilan to'ldirish (C yo'l).
- Talabaning Gmail pochtasini to'g'ridan-to'g'ri o'qish. Gmail o'qish ruxsati
  Google'ning «restricted» toifasida; xavfsizlik auditi (CASA) talab qiladi.
  Keyingi bosqichda ko'rib chiqiladi.
- Platformada to'lov qabul qilish (ariza to'lovini talaba universitetga o'zi
  to'laydi yoki xodim yo'riqnoma beradi).
- Viza arizasi, yotoqxona, aviabilet.
- Universitetlar uchun alohida kabinet.
- Mobil do'konlarga (App Store / Google Play) chiqarish. Telefon va kompyuter
  ilovasi do'konsiz o'rnatiladi (pastda, «2026-12-22 qo'shimcha»).

## Muvaffaqiyatsizlik bo'lardi, agar

- Talabaga «100% kirasiz» deb va'da qilinsa va u kirmasa.
- Talabaning pasporti va hujjatlari begona odamga ochilib qolsa.
- Ariza muddati o'tib ketsa va talaba buni oldindan bilmasa.
- Talaba «Yuborish»ni bosgandan keyin hech narsa o'zgarmagandek ko'rinsa
  (xodim kechiksa ham, holat va kutilayotgan vaqt ko'rinishi kerak).

## Bosqichlar

1. **Koreya** (birinchi versiya): 15–30 ta universitet, o'zbek talabalari
   ko'p boradiganlar (Woosong, Sejong, Inha, Kookmin, SKKU, Hanyang, Korea Univ,
   Yonsei va boshqalar). Bakalavr, magistratura va til kursi (D-4).
2. **Yevropa**: Latviya, Litva, Vengriya, Polsha, Italiya, Germaniya, UK.
3. **Amerika**: AQSh, Kanada.

Katalog va tavsiya mantig'i boshidan barcha davlatlar uchun umumiy tuziladi;
faqat universitetlar ro'yxati bosqichma-bosqich to'ldiriladi.

## Rollar

| Rol | Nima qila oladi |
| --- | --- |
| **Talaba** | O'z profili, hujjatlari, arizalari. Boshqa hech narsa. |
| **Xodim (menejer)** | Unga biriktirilgan talabalar va arizalar: hujjat tekshirish, holat yangilash, xabar yozish. |
| **Admin** | Hamma narsa + universitet katalogi + xodimlar. |

## Tavsiya qoidasi *(mening qarorim)*

Har universitet dasturi uchun katalogda: minimal GPA (100 ballik yoki 5 ballik
shkalada, tizim o'zi aylantiradi), minimal til talabi (IELTS / TOEFL / TOPIK /
Duolingo — istalgan biri), yillik kontrakt, yashash xarajati, qabul muddati.

- **Kira olmaydi**: biror majburiy talab bajarilmagan yoki muddat o'tgan.
  Sababi ko'rsatiladi.
- **Qiyin**: talablar chegarada (masalan GPA minimaldan 5% dan kam yuqori)
  yoki byudjetdan qimmat.
- **Mos**: barcha talablar bajarilgan.
- **Juda mos**: barcha talablar ancha yuqori bajarilgan (til va GPA
  minimaldan sezilarli yuqori) va katalogda universitet «yuqori qabul foizi»
  deb belgilangan.

Ekranda doim yoziladi: «Bu baho — taxmin. Qaror universitetniki.»
Chegaralar (5% va h.k.) admin sozlamasida o'zgartiriladi.

## Xavfsizlik va shaxsiy ma'lumot

- Hujjatlar alohida yopiq omborda (Cloudflare R2), faqat qisqa muddatli
  imzolangan havola orqali ochiladi. Talaba faqat o'zinikini, xodim faqat
  biriktirilgan talabanikini ko'radi.
- Kim qaysi hujjatni qachon ochgani jurnalga yoziladi.
- Talaba roziligi: ro'yxatdan o'tishda «platforma xodimlari mening nomimdan
  universitetga ariza topshirishiga roziman» tasdig'i (sana va vaqt saqlanadi).
- Talaba hisobini va barcha hujjatlarini o'chirishni so'ray oladi.
- Pasport fotosi biometrik ma'lumot bo'lishi mumkin — ishga tushirishdan oldin
  O'zbekiston va GDPR bo'yicha yurist bilan tekshiriladi (dasturdan tashqari vazifa).

## Texnologiya *(mening qarorim, mavjud loyihalar asosida)*

Mavjud `apps/dizel` va `apps/ombor` bilan bir xil:

- **Cloudflare Workers** + **Hono** (server), **React** + **Vite** (ekran),
  **D1** (baza), **R2** (hujjat fayllari).
- Kirish: **Google OAuth** (faqat email va ism — `openid email profile`).
  Xodim va admin ham Google bilan kiradi; rolni admin beradi.
- Email yuborish: alohida Gmail akkaunti orqali (domensiz, SMTP), domen olingach
  Resend yoki Cloudflare Email Sending. Admin uni ilovaning o'zida ulaydi.
- Kiruvchi xatlar: Cloudflare Email Routing → Email Worker.
- Yangi ilova: `apps/apply`. Boshqa ilovalarga tegmaydi.

## Biznes va huquqiy (dasturdan tashqari, foydalanuvchi vazifasi)

- Agentlik sifatida ro'yxatdan o'tish (O'zbekiston; Koreya 2026 yangi tartibi).
- Universitetlar bilan agentlik shartnomalari (komissiya).
- Keyinchalik: British Council agent kursi, ICEF, AIRC (AQSh).
- Maxfiylik siyosati va foydalanish shartlari.

## Aniqlashtirilgan qarorlar *(mening qarorlarim, tekshiruvdan keyin)*

- **Bir nechta ariza**: talaba bir vaqtda bir nechta universitetga ariza
  bera oladi (Koreyada odatiy hol). Har arizaning o'z hujjat ro'yxati va
  yuborilgan paytdagi hujjatlar nusxasi (snapshot) bo'ladi.
- **Portal hisoblari va parollari**: *bekor qilingan (2026-12-23)*. Universitet
  saytidagi hisobni talaba o'zi ochadi va o'zi kiradi. Platforma unga tekshirilgan
  hujjatlar paketi va qadamma-qadam yo'riqnoma beradi, parolni esa so'ramaydi va
  saqlamaydi; avval saqlangani bazadan o'chirilgan.
- **Kiruvchi xatlar**: xat tegishli ariza tarixiga tushadi. Matnda «congratulations /
  admitted / 합격», «unfortunately / 불합격», «interview / 면접» kabi so'zlar
  bo'lsa, xodimga holatni yangilash **taklifi** chiqadi; holatni xodim tasdiqlaydi.
- **Kutilayotgan vaqt**: katalogda har universitet uchun natija e'lon qilinadigan
  sana (yoki «yuborilgandan ~N hafta»). Ichki muddatlar: hujjat tekshiruvi —
  2 ish kuni, hamkor universitetga topshirish — 3 ish kuni. Muddat o'tsa adminga
  ogohlantirish; talabaga «kutilayotgan sana» doim ko'rinadi.
- **Baholarni solishtirish**: talaba bahoni o'z shkalasida kiritadi (5 ballik,
  100 ballik, 4.0 GPA, foiz). Tizim hammasini 0–100 foizga aylantiradi
  (chiziqli: `(baho − min) / (max − min) × 100`), universitet talabi ham
  foizda saqlanadi. Formula admin sozlamasida jadval bilan almashtirilishi mumkin.
  Shubhali holatda belgi «Qiyin» bo'ladi, «Kira olmaydi» emas.
- **Asl hujjatlar pochtasi**: talaba apostilli asllarni Toshkentdagi ofisga
  olib keladi, agentlik kuryer orqali yuboradi. Arizada kuryer kompaniyasi va
  trek raqami maydoni bor.

## Quruvchiga qoldirilgan

- Ekranlar ko'rinishi, ranglar.
- Baza jadvallari tuzilishi.
- Universitet katalogini boshlang'ich to'ldirish usuli (admin formasi yoki CSV import).

## 2026-12-22 qo'shimcha: telefon va kompyuter ilovasi

Foydalanuvchi 2026-12-22 da so'radi: «mukammal ilova, app va desktop uchun».
Quyidagilar shu so'rovga javoban qabul qilingan qarorlar *(mening qarorlarim)*.

### Qurilmalar

| Qayerda | Qanday o'rnatiladi | Nima beradi |
| --- | --- | --- |
| **Android** | APK fayl yoki Chrome'dagi «O'rnatish» tugmasi | To'liq ekran, push-bildirishnoma, Telegramdan «Ulashish» orqali hujjat qo'shish, kamera bilan skaner |
| **iPhone** | Safari → Ulashish → «Bosh ekranga» | To'liq ekran, push-bildirishnoma (iOS 16.4+), kamera bilan skaner |
| **Windows / macOS** | O'rnatuvchi fayl (exe / dmg) | Alohida oyna, tizim bildirishnomasi, fayllarni sudrab tashlash |
| **Brauzer** | Hech narsa | Hammasi |

Bitta kod: hamma qurilma bitta saytni ochadi, yangilanish o'zi keladi.
Talaba ekranlari avval telefon uchun, xodim ekranlari avval kompyuter uchun chiziladi;
ikkalasi ham ikkala o'lchamda ishlaydi. Yorug' va qorong'i ko'rinish bor.

### Kirish

- **Email + parol** darhol ishlaydi. **Google bilan kirish** tugmasi foydalanuvchi
  Google Cloud'da OAuth kalit yaratib, serverga qo'ygandan keyin paydo bo'ladi.
- Google kompyuter dasturi ichidagi oynada kirishga ruxsat bermaydi, shuning uchun
  desktop dastur kirishni oddiy brauzerda ochadi va `atlantapply://` orqali qaytadi
  (bir martalik kod + maxfiy tekshiruv).
- Tasdiqlanmagan email bilan ochilgan hisobga keyin shu email egasi Google orqali kirsa,
  eski parol va sessiyalar bekor qilinadi (begona odam oldindan hisob ochib qo'ya olmaydi).
- **Birinchi admin** faqat maxfiy o'rnatish kodi bilan yaratiladi. Sayt ochiq
  turgani uchun «birinchi kirgan admin bo'ladi» qoidasi ishlatilmaydi.
- Email ulanmagan paytda parolni unutgan talabaga admin bir martalik havola beradi.

### «100%» masalasi

Talaba har universitetda **rasmiy talablarning necha foizi bajarilganini** ko'radi
(masalan «Talablar: 5 / 5»). Bu fakt, va'da emas; yonida doim «Yakuniy qaror
universitetniki» turadi. «Juda mos» belgisi faqat katalogdagi «yuqori qabul foizi»
yoki platformaning o'z natijalari (kamida 5 ta natija, 80% dan ko'pi qabul) bo'lsa chiqadi.

### Universitet muddati va bizning muddat

Xodimga vaqt kerak (2 + 3 ish kuni). Shuning uchun talabaga asosiy sana sifatida
**«Bizga … gacha yuboring»** ko'rsatiladi (universitet muddatidan 5 ish kuni oldin),
universitetning o'z muddati yonida yoziladi. Bizning sana o'tib, universitetniki
o'tmagan bo'lsa, yuborish mumkin, lekin «ulgurmasligimiz mumkin» ogohlantirishi chiqadi.

### Holatlar

`Qoralama → Tekshiruvda → Universitetga topshirildi → Asl hujjatlar pochtada →
Ko'rib chiqilmoqda → Suhbat → Qabul qilindi / Rad etildi / Kutish ro'yxati → Taklif qabul qilindi`.

Birinchi variantdagi «Yuborildi» ikkiga bo'lindi: «Tekshiruvda» (bizga keldi) va
«Universitetga topshirildi». Aks holda talaba ariza universitetga yetib bordi deb
o'ylab qoladi. Har holatda **navbat kimda** (sizda / xodimda / universitetda) va
kutilayotgan sana yoziladi. «Tuzatish kerak» va «Bekor qilindi» holatlari ham bor.

### Hujjatlar

- Har hujjatning qismlari alohida: skan, apostil, tarjima (tili bilan).
- Telefon kamerasi bilan bir necha betni suratga olib, bitta PDF qilish mumkin.
- Fayllar serverda shifrlab saqlanadi (AES-GCM). R2 ombori hali yoqilmagan, shuning
  uchun boshida bazaning o'zida turadi (bepul rejada 500 MB, taxminan 500 ta hujjat);
  R2 yoqilsa yangi fayllar o'zi o'sha yerga tushadi.
- Nomi ro'yxatda yo'q universitetni talaba yozib so'raydi; xodim katalogga qo'shsa,
  talabaga xabar boradi.

### Bildirishnoma

Uch yo'l: ilova ichida, push (telefon va brauzer), email. Email Gmail akkaunti yoki
domen ulanganda yoqiladi; push hech narsa ulamasdan ham ishlaydi. Har kuni ertalab server muddatlarni tekshiradi
va 14, 7, 3, 1 kun qolganda eslatadi; xodim kechiksa adminni ogohlantiradi.

### Katalog

Boshlang'ich to'plam rasmiy manbalardan yig'iladi: Koreya ~30, Yevropa ~30,
Amerika ~14 universitet. Har universitetda manba havolalari va tekshirilgan sana bor.
Topilmagan qiymat bo'sh qoladi va «aniqlanmagan» deb ko'rsatiladi, taxmin yozilmaydi.
Taxminiy sanalar (o'tgan yilgi jadval bo'yicha) «taxminan» belgisi bilan chiqadi.
Admin hammasini o'zgartira oladi; 90 kundan eski ma'lumot «qayta tekshiring» ro'yxatiga tushadi.
