// The two legal texts. They say what this app really does: whoever changes how data is kept,
// who sees it or what is erased, changes these words too, and CONSENT_VERSION in shared/types.ts.
//
// An empty line begins a new paragraph; lines with "- " make a list, and the words of such
// a line up to a colon are set in bold. {org} is our name as the settings have it.
import { dict } from './index';

export const legal = dict({
  since: ['{day}dan amal qiladi', 'Действует с {day}', 'In force since {day}'],
  short: ['Qisqasi', 'Коротко', 'In short'],
  contents: ['Mundarija', 'Содержание', 'Contents'],
  ask: ["Biz bilan bog'lanish", 'Как с нами связаться', 'How to reach us'],
  ask_none: ["Savol bo'lsa, xodimimizga murojaat qiling.", 'Если есть вопросы, обратитесь к нашему сотруднику.', 'If you have a question, ask our staff.'],
  ask_here: ['Ilovada xabar yozish', 'Написать в приложении', 'Write to us in the app'],
  changes: ["Matn o'zgarsa", 'Если текст изменится', 'If this text changes'],
  changes_text: [
    "Yangi matn kuchga kirsa, ilovaga keyingi kirganingizda uni ko'rsatamiz va roziligingizni qayta so'raymiz.",
    'Когда вступит в силу новый текст, мы покажем его при следующем входе в приложение и снова попросим согласия.',
    'When a new text comes into force, we show it the next time you open the app and ask for your consent again.',
  ],

  // --- personal data -----------------------------------------------------

  p_title: ["Shaxsiy ma'lumotlaringiz", 'Ваши персональные данные', 'Your personal data'],
  p_answer: ["Ularni xodimlarimiz va siz tanlagan universitetlar ko'radi", 'Их видят наши сотрудники и выбранные вами университеты', 'Seen by our staff and the universities you choose'],

  p_who: ['Kim javob beradi', 'Кто отвечает за данные', 'Who is responsible'],
  p_who_text: [
    "Ma'lumotlaringiz uchun {org} javob beradi. Savol, iltimos yoki shikoyat bo'lsa, to'g'ridan-to'g'ri bizga murojaat qiling.",
    'За ваши данные отвечает {org}. С вопросом, просьбой или жалобой обращайтесь прямо к нам.',
    '{org} is responsible for your data. If you have a question, a request or a complaint, come straight to us.',
  ],

  p_what: ['Nimalarni saqlaymiz', 'Что мы храним', 'What we keep'],
  p_what_short: ["Faqat ariza uchun kerak narsani so'raymiz", 'Мы спрашиваем только то, что нужно для заявки', 'We only ask for what an application needs'],
  p_what_text: [
    `O'zingiz yozgan yoki yuklagan narsalar, universitetlar javobi va xodimlarimizning izohlari:

- Hisob: ism, email, ilova tili, oxirgi marta kirgan vaqtingiz va bildirishnoma yoqilgan qurilmalaringiz. Parolning o'zi emas, faqat undan olingan kod saqlanadi, bu koddan parolni tiklab bo'lmaydi.
- Profil: o'qish maqsadi va byudjeti, ta'lim, til bilimi va sertifikatlari, fuqarolik, pasport ma'lumotlari, telefon, Telegram, manzil, bank hisobida ko'rsata oladigan pulingiz, ish tajribangiz, ota-onangizning ismi, ishi, telefoni va fuqaroligi siznikidek yoki boshqa ekani.
- Hujjatlar: pasport, attestat, sertifikat va ariza uchun kerak boshqa fayllar. Ba'zi universitetlar tibbiy ma'lumotnoma yoki sudlanmaganlik haqida ma'lumotnomani ham so'raydi.
- So'rovlar: qabuli ochilganda xabar berishimizni so'ragan davlatlaringiz, ro'yxatga qo'shishni so'ragan universitetlaringiz va ma'lumotlarimizdagi xatolar haqida yozganlaringiz.
- Arizalar: saqlab qo'ygan universitetlaringiz, ariza qayerga va qachon topshirilgani, hozir qaysi bosqichda ekani va universitet bergan raqami. Universitet saytidagi hisobingizning parolini so'ramaymiz va saqlamaymiz.
- Izohlar: xodimlarimiz arizangiz ustida ishlaganda yozib boradi. Ba'zilarini faqat xodimlarimiz ko'radi.
- Yozishmalar: biz bilan yozishmangiz va universitetlardan kelgan xatlar.
- Ulanish: internet manzilingizdan (IP) olingan kod. U orqali haddan ko'p urinishlarni to'xtatamiz, masalan begonalar parolingizni terib topa olmaydi. Kod ko'pi bilan ikki kun turadi.

Ota-onangiz haqidagi ma'lumotni ularning roziligi bilan kiriting.`,
    `То, что вы сами написали или загрузили, ответы университетов и комментарии наших сотрудников:

- Аккаунт: имя, почта, язык приложения, время последнего входа и устройства, на которых включены уведомления. Сам пароль мы не храним, только полученный из него код, по которому пароль не восстановить.
- Профиль: цель учёбы и бюджет, образование, знание языков и сертификаты, гражданство, паспортные данные, телефон, Telegram, адрес, сумма, которую вы можете показать на счёте, опыт работы, имена, работа и телефоны родителей и то, такое же ли у них гражданство, как у вас.
- Документы: паспорт, аттестат, сертификат и другие файлы, нужные для заявки. Некоторые университеты просят и медицинскую справку или справку о несудимости.
- Просьбы: страны, об открытии которых вы просили сообщить, университеты, которые вы просили добавить, и то, что вы написали об ошибках в наших данных.
- Заявки: университеты, которые вы сохранили, куда и когда подана заявка, на каком она сейчас этапе и какой номер ей дал университет. Пароль от вашего аккаунта на сайте университета мы не спрашиваем и не храним.
- Комментарии: их пишут наши сотрудники, пока ведут вашу заявку. Некоторые видят только они.
- Переписка: ваши сообщения с нами и письма университетов.
- Подключение: код, полученный из вашего интернет-адреса (IP). С его помощью мы останавливаем слишком частые попытки, например подбор пароля. Он хранится не дольше двух дней.

Данные о родителях указывайте с их согласия.`,
    `What you type or upload yourself, what universities reply and what our staff note down:

- Account: your name, email, language, the time you last used the app and the devices with notifications switched on. We never store the password itself, only a code made from it that cannot be turned back into the password.
- Profile: your goal and budget, education, languages and certificates, citizenship, passport details, phone, Telegram, address, the money you can show in a bank account, your work experience, the names, jobs and phones of your parents, and whether they have the same citizenship as you.
- Documents: passport, school certificate, language certificate and other files an application needs. Some universities also ask for a medical or police clearance certificate.
- Requests: the countries you asked us to tell you about, the universities you asked us to add, and what you wrote about mistakes in our data.
- Applications: the universities you saved, where and when an application was submitted, how far it has got, and the number the university gave it. We never ask for the password of your account on a university's site, and we do not keep it.
- Notes: our staff write them while they work on your application. Some of them only our staff can see.
- Messages: your conversation with us and letters from universities.
- Connection: a code made from your internet address (IP). It lets us stop too many attempts, such as somebody guessing your password, and is deleted within two days.

Enter details about your parents with their consent.`,
  ],

  p_why: ['Nima uchun kerak', 'Зачем они нужны', 'What it is for'],
  p_why_short: ["Ma'lumotlaringizni sotmaymiz, reklama uchun ishlatmaymiz", 'Не продаём данные и не используем их для рекламы', 'We do not sell your data or use it for advertising'],
  p_why_text: [
    `- Qaysi universitet talablariga mos kelishingizni ko'rsatish uchun.
- Hujjatlaringizni tekshirish, arizani tayyorlash va hamkor universitetlarga topshirish uchun.
- Muddatlar, yetishmayotgan hujjatlar va javoblar haqida sizga xabar berish uchun.

Ma'lumotlaringizni sotmaymiz va reklama uchun ishlatmaymiz. Ilovada reklama ham, sizni kuzatadigan dasturlar ham yo'q.`,
    `- Чтобы показать, требованиям каких университетов вы соответствуете.
- Чтобы проверить документы, подготовить заявку и передать её университетам-партнёрам.
- Чтобы сообщать вам о сроках, недостающих документах и ответах.

Мы не продаём ваши данные и не используем их для рекламы. В приложении нет ни рекламы, ни программ слежения.`,
    `- To show which universities' requirements you meet.
- To check your documents, get the application ready and hand it over to partner universities.
- To tell you about closing days, missing documents and answers.

We do not sell your data or use it for advertising. The app has no ads and no trackers.`,
  ],

  p_sees: ["Kim ko'radi", 'Кто их видит', 'Who sees it'],
  p_sees_text: [
    `- Xodimlarimiz: sizga biriktirilgan xodim, arizangizni yuritayotgan xodim va administrator. Yuborgan arizangizni hali hech kim olmagan bo'lsa, uni profilingiz, hujjatlaringiz va yozishmalaringiz bilan birga boshqa xodimlarimiz ham ko'ra oladi. Ro'yxatga yangi universitet qo'shishni so'rasangiz yoki ma'lumotlarimizdagi xatoni aytsangiz, buni ismingiz bilan hammasi ko'radi.
- Siz tanlagan universitetlar: hamkorlarimizga ma'lumot va hujjatlaringizni ariza bilan birga biz beramiz, qolganlariga ularni o'zingiz yuborasiz. Keyin har bir universitet ular bilan o'z qoidalari va mamlakati qonunlari bo'yicha ishlaydi.
- Texnik xizmatlar: ilova Cloudflare kompaniyasining serverlarida ishlaydi. Emailga yuborilgan xatlarni Google, Cloudflare yoki Resend yetkazadi. Google orqali kirsangiz, Google bizga ismingiz, emailingiz va Google hisobingiz raqamini beradi.

Boshqa talabalar sizni ko'rmaydi. Boshqa hech kimga ma'lumot bermaymiz, qonun majbur qilgan holatlardan tashqari.`,
    `- Наши сотрудники: тот, кто закреплён за вами, тот, кто ведёт вашу заявку, и администратор. Пока отправленную заявку никто не взял, её вместе с вашим профилем, документами и перепиской могут видеть и другие наши сотрудники. Просьбу добавить университет и сообщение об ошибке в наших данных вместе с вашим именем видят все.
- Университеты, которые вы выбрали: партнёрам ваши данные и документы вместе с заявкой передаём мы, остальным вы отправляете их сами. Дальше каждый университет работает с ними по своим правилам и законам своей страны.
- Технические службы: приложение работает на серверах компании Cloudflare. Письма на почту доставляет Google, Cloudflare или Resend. Если вы входите через Google, он передаёт нам ваше имя, почту и номер аккаунта Google.

Другие студенты вас не видят. Больше никому мы данные не передаём, кроме случаев, когда этого требует закон.`,
    `- Our staff: the person assigned to you, the person handling your application and the administrator. Until somebody has taken an application you sent, our other staff can see it too, together with your profile, documents and messages. If you ask us to add a university or report a mistake in our data, all of them see it with your name.
- The universities you choose: to our partners we hand over your details and documents with the application, to the others you send them yourself. From then on each university handles them by its own rules and the laws of its country.
- Technical services: the app runs on the servers of Cloudflare. Emails are delivered by Google, Cloudflare or Resend. If you sign in with Google, it gives us your name, your email and the number of your Google account.

Other students cannot see you. We give your data to nobody else, unless the law requires it.`,
  ],

  p_safe: ['Qayerda va qanday himoyalangan', 'Где они хранятся и как защищены', 'Where it is kept and how it is protected'],
  p_safe_short: ["Fayllar va pasport ma'lumotlari shifrlangan holda turadi", 'Файлы и паспортные данные хранятся зашифрованными', 'Files and passport details are stored encrypted'],
  p_safe_text: [
    `Ma'lumotlar Cloudflare serverlarida, O'zbekistondan tashqarida saqlanadi.

- Yuklangan fayllar, pasport, tug'ilgan sana, manzil va oila haqidagi ma'lumotlar va universitet xatlarining matni shifrlangan. Shifr kaliti bazadan alohida turadi.
- Xodim profilingizni yoki hujjatingizni ochsa, kim va qachon ochgani jurnalga yoziladi. Jurnalni administrator ko'radi.
- Ilovaga kirish parolingizni hech kim, hatto xodimlarimiz ham ko'ra olmaydi.

Qolganini, masalan ism, email, telefon raqami, fuqarolik, ta'lim, byudjet, yozishmalar va izohlarni alohida shifrlamaymiz. Shuning uchun xabarlarda parol yoki karta raqamini yozmang.`,
    `Данные хранятся на серверах Cloudflare за пределами Узбекистана.

- Загруженные файлы, паспортные данные, дата рождения, адрес, сведения о семье и текст писем университетов зашифрованы. Ключ хранится отдельно от базы.
- Когда сотрудник открывает ваш профиль или документ, в журнал записывается, кто и когда это сделал. Журнал видит администратор.
- Ваш пароль от приложения не видит никто, даже наши сотрудники.

Остальное, например имя, почту, номер телефона, гражданство, образование, бюджет, переписку и комментарии, мы отдельно не шифруем. Поэтому не пишите в сообщениях пароли и номера карт.`,
    `Your data is stored on Cloudflare servers outside Uzbekistan.

- Uploaded files, passport details, date of birth, address, family details and the text of letters from universities are encrypted. The key is kept apart from the database.
- When a member of our staff opens your profile or a document, a log records who did it and when. The administrator sees the log.
- Nobody can see your password for the app, not even our staff.

The rest, such as your name, email, phone number, citizenship, education, budget, messages and notes, is not encrypted separately. So do not write passwords or card numbers in messages.`,
  ],

  p_keep: ['Qancha saqlanadi', 'Сколько они хранятся', 'How long it is kept'],
  p_keep_text: [
    `Hisobingiz bor ekan, hammasi saqlanadi: keyingi safar boshqatdan to'ldirmaysiz. Hujjatni almashtirsangiz, eskisi o'chadi. Yuborilgan arizadagi nusxa esa ariza bilan qoladi.

Hisobni o'chirsangiz, profil, fayllar, xatlar, yozishmalar va hisobning o'zi darhol o'chadi. Arizangizdan bizda faqat statistika qoladi: qaysi universitet, qachon va natijasi. Unda siz haqingizda hech narsa bo'lmaydi.

O'chirilgan ma'lumot bazaning texnik nusxalarida yana 30 kungacha qolishi mumkin. Universitetga yuborilgan hujjatlarni esa qaytarib ololmaymiz.`,
    `Пока у вас есть аккаунт, всё сохраняется: в следующий раз не придётся заполнять заново. Если вы заменяете документ, старый удаляется. Копия в уже отправленной заявке остаётся вместе с заявкой.

Если вы удалите аккаунт, профиль, файлы, письма, переписка и сам аккаунт исчезнут сразу. От заявки у нас останется только статистика: какой университет, когда и чем закончилось. О вас в ней ничего нет.

В технических копиях базы удалённые данные могут оставаться ещё до 30 дней. Документы, уже отправленные в университет, мы вернуть не можем.`,
    `While you have an account, everything is kept, so you need not fill it in again next time. When you replace a document, the old one is deleted. The copy in an application you have already sent stays with that application.

If you delete your account, your profile, files, letters, messages and the account itself are erased at once. Of an application only statistics remain: which university, when and how it ended. There is nothing about you in them.

Erased data may remain in technical copies of the database for up to 30 days. We cannot take back documents already sent to a university.`,
  ],

  p_rights: ['Sizning huquqlaringiz', 'Ваши права', 'Your rights'],
  p_rights_short: ["Istagan payt ko'rasiz, tuzatasiz yoki hammasini o'chirasiz", 'Вы можете в любой момент всё посмотреть, исправить или удалить', 'You can see, correct or erase everything at any time'],
  p_rights_text: [
    `- Ko'rish: profil, hujjatlar, arizalar va yozishmalar ilovada doim ochiq, sozlamalarda hammasini bitta fayl qilib yuklab olasiz. Faqat xodimlarimiz ko'radigan izohlarni bizdan so'raysiz.
- Tuzatish: ma'lumotlarni profil va hujjatlar sahifasida o'zingiz o'zgartirasiz.
- O'chirish: sozlamalarda butun hisobni o'chirasiz yoki bizdan shuni so'raysiz.
- Rozilikni qaytarib olish: hisobni o'chiring yoki bizga yozing, ma'lumotlaringiz bilan ishlashni to'xtatamiz. Unda arizalaringizni davom ettira olmaymiz.`,
    `- Посмотреть: профиль, документы, заявки и переписка всегда открыты вам в приложении, а в настройках всё это можно скачать одним файлом. О комментариях, которые видят только сотрудники, спросите нас.
- Исправить: данные вы меняете сами на страницах профиля и документов.
- Удалить: удалите весь аккаунт в настройках или попросите об этом нас.
- Отозвать согласие: удалите аккаунт или напишите нам, и мы прекратим работу с вашими данными. Продолжить ваши заявки мы тогда не сможем.`,
    `- See: your profile, documents, applications and messages are always open to you in the app, and in the settings you can download all of it as one file. For the notes only our staff can see, ask us.
- Correct: you change your details yourself on the profile and documents pages.
- Erase: delete the whole account in the settings, or ask us to do it.
- Withdraw consent: delete the account or write to us, and we stop working with your data. We cannot continue your applications then.`,
  ],

  p_minor: ["18 yoshga to'lmagan bo'lsangiz", 'Если вам нет 18 лет', 'If you are under 18'],
  p_minor_short: ["18 yoshga to'lmaganlar ota-onasi bilan birga rozilik beradi", 'Если вам нет 18 лет, согласие даёте вместе с родителями', 'Under 18, you agree together with a parent'],
  p_minor_text: [
    `Bu matnni ota-onangiz yoki vasiyingiz bilan birga o'qing va hisobni ularning roziligi bilan oching.

Ota-onalar farzandining ma'lumotlarini ko'rishni, tuzatishni yoki o'chirishni so'rashi mumkin. Buning uchun bizga murojaat qiling.`,
    `Прочитайте этот текст вместе с родителями или опекуном и создавайте аккаунт с их согласия.

Родители могут попросить показать, исправить или удалить данные своего ребёнка. Для этого обратитесь к нам.`,
    `Read this text together with a parent or guardian, and open the account with their consent.

Parents may ask to see, correct or erase the data of their child. Please contact us for this.`,
  ],

  p_device: ['Qurilmangizda nima qoladi', 'Что остаётся на вашем устройстве', 'What stays on your device'],
  p_device_text: [
    `- Kirganingizni eslab qoladigan kuki (cookie). Hisobdan chiqsangiz yoki 90 kun kirmasangiz, u ishlamay qoladi. Sizni kuzatish uchun kuki ishlatmaymiz.
- Hisobingizga shu qurilmadan avval kirilganini bir yil eslab turadigan kuki. U tufayli boshqalar parolingizni topishga urinsa ham, siz bu yerdan kira olasiz.
- Siz tanlagan til va ko'rinish, bildirishnoma shu qurilmada qaysi hisobga yoqilgani.
- Kirish yoki ro'yxatdan o'tish sahifasida yozgan ismingiz va emailingiz, hisobga kirguningizcha yoki sahifani yopguningizcha.
- Ilovaning o'z fayllari, tez va yomon aloqada ham ochilishi uchun. Ularda siz haqingizda hech narsa yo'q.
- Boshqa ilovadan shu yerga yuborgan faylingiz, uni hujjatlaringizga qo'shguningizcha yoki hisobdan chiqquningizcha.
- Ro'yxatdan o'tishdan oldin bergan javoblaringiz. Ular faqat shu qurilmada turadi, ro'yxatdan o'tganingizda profilingizga o'tadi.
- Ro'yxatdan o'tishdan oldin «Bu hujjatni saqlab qo'yish» deb belgilagan hujjatlaringiz. Ular faqat shu qurilmada turadi. Ro'yxatdan o'tganingizdan keyin rozi bo'lsangiz hisobingizga yuklanadi, javoblaringizni o'chirsangiz yoki hisobdan chiqsangiz o'chadi. Hisobga kirgan vaqtingiz tugab qolsa, ular faqat o'zingiz qayta kirganingizda ko'rinadi, shu qurilmada boshqa odam kirsa, o'chadi.
- Bir narsa ikki marta so'ralmasligi va ko'rsatilmasligi uchun kichik belgilar: kirishdan oldin qaysi mamlakatni so'raganingiz, qabul qilinganingiz haqidagi xabarni ko'rganingiz va arizani topshirayotganda qaysi qadamlarni bajarganingiz.

Bildirishnoma signalini qurilmangizga Google, Apple, Microsoft yoki Mozilla yetkazadi. Signalning o'zida siz haqingizda hech narsa yo'q.`,
    `- Файл cookie, благодаря которому вы остаётесь в аккаунте. Он перестаёт действовать, когда вы выходите или не заходите 90 дней. Для слежки такие файлы мы не используем.
- Файл cookie, который год помнит, что с этого устройства уже входили в ваш аккаунт. Благодаря ему вы войдёте отсюда, даже если кто-то другой подбирает ваш пароль.
- Выбранные вами язык и оформление, а также для какого аккаунта здесь включены уведомления.
- Имя и почта, которые вы набрали при входе или регистрации, пока вы не войдёте или не закроете страницу.
- Файлы самого приложения, чтобы оно открывалось быстро и при плохой связи. О вас в них ничего нет.
- Файл, который вы отправили сюда из другого приложения, пока не добавите его в документы или не выйдете из аккаунта.
- Ответы, которые вы дали до регистрации. Они хранятся только на этом устройстве, а после регистрации переходят в ваш профиль.
- Документы, которые вы до регистрации отметили «Сохранить этот документ». Они хранятся только на этом устройстве. После регистрации, если вы согласитесь, они загрузятся в аккаунт; удалятся, когда вы удалите ответы или выйдете из аккаунта. Если вход прервётся сам, их увидите только вы, когда войдёте снова; если на этом устройстве войдёт другой человек, они удалятся.
- Небольшие пометки, чтобы не спрашивать и не показывать одно и то же дважды: о какой стране вы спросили до входа, что вы уже видели новость о зачислении и какие шаги подачи заявки уже сделали.

Сигнал об уведомлении доставляет на устройство Google, Apple, Microsoft или Mozilla. В самом сигнале о вас ничего нет.`,
    `- A cookie that keeps you signed in. It stops working when you sign out or stay away for 90 days. We use no cookies to track you.
- A cookie that remembers for a year that somebody signed in to your account on this device. Thanks to it you can sign in here even while others are guessing your password.
- The language and appearance you chose, and which account has notifications switched on here.
- The name and email you typed to sign in or up, until you are in or close the page.
- The files of the app itself, so that it opens fast even on a bad connection. They say nothing about you.
- A file you sent here from another app, until you add it to your documents or sign out.
- The answers you gave before signing up. They stay on this device only, and go into your profile when you sign up.
- Documents you marked “Keep this document” before signing up. They stay on this device only. After you sign up they are uploaded to your account if you agree, and they are deleted when you delete your answers or sign out. If your session ends by itself, only you see them, once you sign in again; if somebody else signs in on this device, they are deleted.
- Small notes, so that nothing is asked or shown twice: which country you asked about before signing in, that you have seen the news of an admission, and which steps of submitting an application you have done.

The signal for a notification is delivered to your device by Google, Apple, Microsoft or Mozilla. The signal itself says nothing about you.`,
  ],

  // --- terms of use ------------------------------------------------------

  t_title: ['Foydalanish shartlari', 'Условия использования', 'Terms of use'],
  t_answer: ['Arizani biz tekshiramiz, universitet qaror qiladi', 'Заявку проверяем мы, решает университет', 'We check the application, the university decides'],

  t_who: ['Biz kimmiz', 'Кто мы', 'Who we are'],
  t_who_text: [
    "{org} chet el universitetlarini topish va ularga ariza topshirishda yordam beradi. Bu ilova shu ish uchun yaratilgan. Biz universitet ham, elchixona ham emasmiz va ularning nomidan gapirmaymiz.",
    '{org} помогает найти зарубежный университет и подать туда заявку. Приложение сделано для этой работы. Мы не университет и не посольство и не говорим от их имени.',
    '{org} helps people find universities abroad and apply to them. This app is where that work is done. We are neither a university nor an embassy, and we do not speak for them.',
  ],

  t_do: ['Biz nima qilamiz', 'Что мы делаем', 'What we do'],
  t_do_short: ['Hujjatlaringizni universitetga ketishidan oldin tekshiramiz', 'Проверяем документы до того, как они уйдут в университет', 'We check your documents before they go to the university'],
  t_do_text: [
    `- Universitetlarning rasmiy talablarini manbasi bilan ko'rsatamiz.
- Yuborgan hujjatlaringizni ko'rib chiqamiz va nimani tuzatish kerakligini aytamiz.
- Arizani o'zingiz topshiradigan universitet uchun qadamlar, ma'lumotlaringiz va hujjatlaringizni bir joyga yig'amiz, oxirgi kunni eslatamiz. Uning saytiga sizning nomingizdan kirmaymiz va u yerdagi parolingizni so'ramaymiz.
- Hamkor universitetga to'liq arizani o'zimiz topshiramiz va javobini sizga yetkazamiz.
- Arizaning holatini ilovada ko'rsatamiz. O'zingiz topshirgan arizada uni o'zingiz belgilaysiz.`,
    `- Показываем официальные требования университетов со ссылкой на источник.
- Проверяем присланные документы и говорим, что нужно исправить.
- Там, где заявку подаёте вы сами, собираем в одном месте шаги, ваши данные и документы и напоминаем о последнем дне. На сайт университета от вашего имени мы не входим и пароль от него не спрашиваем.
- Университету-партнёру сами передаём готовую заявку и сообщаем вам его ответ.
- Показываем состояние заявки в приложении. Если вы подали её сами, его отмечаете вы.`,
    `- We show the official requirements of universities with their source.
- We check the documents you send and tell you what has to be corrected.
- Where you submit the application yourself, we put the steps, your details and your documents in one place and remind you of the last day. We never sign in to the university's site for you, and we do not ask for your password there.
- To a partner university we hand over the complete application ourselves, and we pass its answer on to you.
- The app shows where your application stands. If you submitted it yourself, you mark that yourself.`,
  ],

  t_no: ["Nimani va'da qilmaymiz", 'Чего мы не обещаем', 'What we cannot promise'],
  t_no_short: ['Ilovadagi guruhlar va hisoblar kafolat emas', 'Группы и расчёты в приложении не гарантия', 'Groups and calculations in the app are not a guarantee'],
  t_no_text: [
    `- Qabul haqida universitet qaror qiladi, grant haqida esa uni beradigan tashkilot.
- Viza haqida elchixona yoki konsullik qaror qiladi.
- A, B va C guruhlari, xarajatlar va taxminiy sanalarni ilova hisoblaydi. Bu kafolat emas: A hozir ariza topshira olishingizni bildiradi, qabul qilinishingizni emas.

Universitet talablarini istagan payt o'zgartirishi mumkin. Har bir universitet sahifasida rasmiy manbaga havola bor: muhim qaror qabul qilishdan oldin uni ham oching.`,
    `- О приёме решает университет, о гранте тот, кто его даёт.
- О визе решает посольство или консульство.
- Группы A, B и C, расходы и примерные даты приложение рассчитывает. Это не гарантия: A значит, что вы можете подать заявку сейчас, а не что вас примут.

Университет может изменить требования в любой момент. На странице каждого университета есть ссылка на официальный источник: откройте и его, прежде чем принимать важное решение.`,
    `- The university decides on admission, and whoever gives a grant decides on the grant.
- The embassy or consulate decides on the visa.
- The groups A, B and C, costs and approximate dates are calculated by the app. They are not a guarantee: A means that you can apply now, not that you will be admitted.

A university can change its requirements at any time. Every university page links to the official source: open it too before you make an important decision.`,
  ],

  t_you: ['Siz nimaga javob berasiz', 'За что отвечаете вы', 'What you are responsible for'],
  t_you_short: ["Ma'lumotlaringiz to'g'ri, hujjatlaringiz haqiqiy bo'lishi shart", 'Ваши данные должны быть верными, а документы подлинными', 'Your details must be true and your documents genuine'],
  t_you_text: [
    `- Ma'lumotlaringiz to'g'ri bo'lsin. Xato tufayli ariza rad etilishi mumkin.
- Hujjatlaringiz haqiqiy bo'lsin. Soxta yoki o'zgartirilgan hujjatli ariza bilan ishlamaymiz. Universitet buni keyin bilsa ham, qabulni bekor qilishi mumkin.
- O'zingiz topshiradigan arizani oxirgi kungacha topshiring, universitet javobini esa ilovada belgilang: shunda keyingi muddatlarni eslata olamiz.
- Xabar va bildirishnomalarni vaqtida o'qing. Javobingiz kechiksa, muddat o'tib ketishi mumkin.
- Parolingizni hech kimga aytmang. Xodimlarimiz uni so'ramaydi.`,
    `- Указывайте верные данные. Из-за ошибки заявку могут отклонить.
- Присылайте подлинные документы. С заявкой, где документы поддельные или изменённые, мы не работаем. Университет может отменить приём, даже если узнает об этом позже.
- Заявку, которую подаёте сами, подайте до последнего дня и отмечайте ответы университета в приложении: тогда мы сможем напомнить о следующих сроках.
- Вовремя читайте сообщения и уведомления. Если ответить поздно, срок может пройти.
- Никому не сообщайте свой пароль. Наши сотрудники его не спрашивают.`,
    `- Give true details. A mistake can get an application rejected.
- Send genuine documents. We do not work on an application with forged or altered documents. A university can withdraw an admission even if it finds out later.
- Where you submit the application yourself, do it by the last day and mark the university's answers in the app: then we can remind you of the dates that follow.
- Read messages and notifications in time. If you answer late, the last day may pass.
- Tell nobody your password. Our staff never ask for it.`,
  ],

  t_days: ['Muddatlar', 'Сроки', 'Closing days'],
  t_days_short: ["Arizani bizga ko'rsatilgan kundan kechikmay yuboring", 'Отправляйте заявку нам не позже указанного дня', 'Send us the application by the day shown'],
  t_days_text: [
    `Universitet muddati ma'lum bo'lsa, arizani bizga qaysi kungacha yuborish kerakligi ham yoziladi. Bu kun universitet muddatidan oldinroq, chunki tekshirish va topshirishga vaqt kerak. Kechroq yuborsangiz, tekshirib ulgurmasligimiz mumkin.

Yonida «taxminan» deb yozilgan sanani universitet hali e'lon qilmagan. U o'zgarishi mumkin.`,
    `Если срок университета известен, в заявке указано и то, до какого дня её нужно отправить нам. Этот день раньше срока университета, потому что на проверку и подачу нужно время. Если отправить позже, мы можем не успеть её проверить.

Дату с пометкой «примерно» университет ещё не объявил. Она может измениться.`,
    `When the university's closing day is known, the application also shows the day by which you have to send it to us. That day is earlier, because checking and submitting take time. If you send it later, we may not have time to check it.

A date marked “around” or “about” has not been announced by the university yet. It may change.`,
  ],

  t_money: ["To'lovlar", 'Оплата', 'Payments'],
  t_money_short: ['Xizmat narxi ilovada emas, alohida kelishiladi', 'Цена услуг оговаривается отдельно, не в приложении', 'The price of our service is agreed separately, not in the app'],
  t_money_text: [
    `Ilova orqali pul to'lanmaydi. Xizmatimiz narxi, uni to'lash va qaytarish tartibi siz bilan alohida kelishiladi. To'lashdan oldin shularni yozma shaklda so'rang.

Universitetning ariza to'lovi, o'qish narxi, tarjima, viza va yo'l alohida xarajatlar. Qaysi biri bizning narxga kirishini ham oldindan so'rang.`,
    `Через приложение деньги не платят. Цена наших услуг, порядок оплаты и возврата оговариваются с вами отдельно. До оплаты попросите всё это в письменном виде.

Сбор университета за заявку, стоимость обучения, перевод, виза и дорога оплачиваются отдельно. Заранее спросите, что из этого входит в нашу цену.`,
    `No money is paid through the app. The price of our service, and how it is paid and refunded, are agreed with you separately. Ask for all of it in writing before you pay.

The university's application fee, tuition, translation, visa and travel are separate costs. Ask in advance which of them our price includes.`,
  ],

  t_account: ['Hisobingiz', 'Ваш аккаунт', 'Your account'],
  t_account_text: [
    `- Hisob bir kishi uchun, uning o'z nomiga ochiladi.
- Uni sozlamalarda istagan payt o'chirasiz. O'chirilgan hisobni tiklab bo'lmaydi, tugamagan arizalar bo'yicha ish to'xtaydi.
- Soxta hujjat yoki birovning nomiga ochilgan hisobni aniqlasak, u bo'yicha ishni to'xtatamiz va hisobni o'chirishimiz mumkin. Sababini aytamiz.`,
    `- Аккаунт создаётся для одного человека и на его имя.
- Удалить его можно в настройках в любой момент. Восстановить удалённый аккаунт нельзя, работа по незавершённым заявкам прекращается.
- Если мы обнаружим поддельные документы или аккаунт на чужое имя, мы прекратим по нему работу и можем его удалить. Причину мы объясним.`,
    `- An account is for one person and in that person's own name.
- You can delete it in the settings at any time. A deleted account cannot be restored, and work on unfinished applications stops.
- If we find forged documents or an account in somebody else's name, we stop working on it and may delete the account. We will tell you why.`,
  ],

  t_fault: ['Ilova ishlamay qolsa', 'Если приложение не работает', 'If the app does not work'],
  t_fault_text: [
    "Internet yoki tashqi xizmatlar tufayli ilova ba'zan ochilmasligi mumkin. Muddat yaqin bo'lsa, kutib o'tirmang, darhol biz bilan bog'laning.",
    'Иногда приложение может не открываться из-за интернета или внешних служб. Если срок близко, не ждите, сразу свяжитесь с нами.',
    'The app may sometimes fail to open because of the internet or outside services. If the closing day is near, do not wait: contact us at once.',
  ],

  t_dispute: ["Kelishmovchilik bo'lsa", 'Если возник спор', 'If we disagree'],
  t_dispute_text: [
    "Avval bizga yozing: ko'p narsani gaplashib hal qilsa bo'ladi. Kelisha olmasak, masala qonunda belgilangan tartibda ko'riladi.",
    'Сначала напишите нам: многое можно решить разговором. Если договориться не получится, вопрос решается в порядке, установленном законом.',
    'Write to us first: most things can be settled by talking. If we cannot agree, the matter is settled as the law provides.',
  ],
});
