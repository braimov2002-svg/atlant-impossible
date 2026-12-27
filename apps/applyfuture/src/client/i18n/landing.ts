import { dict } from './index';

/** The first page for visitors. What it says around the large field is in way.ts. */
export const landing = dict({
  title: ['Qayerga topshira olasiz?', 'Куда вы можете подать заявку?', 'Where can you apply?'],
  lead: [
    "Qaysi universitetlarga hozir topshirish mumkinligini va qolganlariga qanday yetishni ko'rsatamiz.",
    'Покажем, в какие университеты можно подать заявку сейчас и как прийти к остальным.',
    'We show which universities you can apply to now, and how to get to the others.',
  ],

  // --- a certificate, asked in place
  no_cert: ["Hali yo'q", 'Пока нет', 'None yet'],
  other_cert: ['Boshqasi', 'Другой', 'Another one'],
  which_cert: ['Qaysi sertifikat?', 'Какой сертификат?', 'Which certificate?'],
  score: ['{test} natijangiz', 'Ваш результат {test}', 'Your {test} score'],
  test_day: ['Imtihon kuni', 'Дата экзамена', 'Test date'],
  holds: [
    "Natija {n}\u00a0yil amal qiladi. Kunini yozmasangiz, hali kuchda ekanini bilib bo'lmaydi.",
    'Результат действует {n}\u00a0{n:год|года|лет}. Без даты не понять, действует ли он ещё.',
    'A result is valid for {n}\u00a0{n:year|years}. Without the test date we cannot tell whether yours still is.',
  ],
  ended: ["Muddati {day} kuni tugagan, shuning uchun hisobga olinmaydi.", 'Срок истёк {day}, поэтому он не учитывается.', 'It expired on {day}, so it does not count.'],

  // --- how it works
  how: ['Bu qanday ishlaydi', 'Как это работает', 'How it works'],
  how_answer: ['Siz yozasiz', 'Вы рассказываете', 'You tell us'],
  how_answer_text: [
    "Nima o'qiganingizni va qaysi sertifikatlaringiz borligini o'z so'zingiz bilan yozasiz yoki hujjat qo'shasiz. Aniqroq natija uchun savollarga javob berasiz. «Bilmayman» ham javob: undan hech qaysi dastur yo'qolmaydi.",
    'Своими словами пишете, что окончили и какие есть сертификаты, или добавляете документ. Для более точного результата отвечаете на вопросы. «Не знаю» — тоже ответ: из-за него ни одна программа не пропадёт.',
    'You write in your own words what you have finished and which certificates you have, or add a document. For a more exact result you answer questions. “I don’t know” is an answer too, and it rules nothing out.',
  ],
  how_compare: ['Biz solishtiramiz', 'Мы сравниваем', 'We compare'],
  how_compare_text: [
    "Har bir dasturning rasmiy talablari javoblaringiz bilan birma-bir solishtiriladi: til, baho, hujjatlar, pul, muddat. Harf shundan kelib chiqadi.",
    'Официальные требования каждой программы сравниваются с вашими ответами по одному: язык, оценки, документы, деньги, сроки. Из этого и складывается буква.',
    'We check the official requirements of each programme against your answers, one by one: language, marks, documents, money, dates. That decides its letter.',
  ],
  how_a: ['Barcha majburiy talablar bajarilgan.', 'Все обязательные требования выполнены.', 'Every mandatory requirement is met.'],
  how_b: ["Biri boshqa yo'l bilan bajariladi: suhbat, universitetning o'z imtihoni yoki til kursi.", 'Одно из них выполняется другим путём: через собеседование, экзамен университета или языковой курс.', "One of them is met another way: through an interview, the university's own test or a language course."],
  how_c: ["Biror narsa yetishmaydi yoki hali noma'lum.", 'Чего-то не хватает, или что-то пока неизвестно.', 'Something is missing, or not known yet.'],
  how_next: ["Keyingi qadamni ko'rasiz", 'Вы видите следующий шаг', 'You see the next step'],
  how_next_text: [
    "Qaysi ball yetishmaydi, qaysi hujjatni olish, universitetdan nimani so'rash kerak va qaysi kungacha. Hech kim quruq «yo'q» bilan qolmaydi.",
    'Какого балла не хватает, какой документ получить, о чём спросить университет и до какого дня. Просто «нет» не услышит никто.',
    'Which score is missing, which document to get, what to ask the university, and by which day. Nobody is left with a plain “no”.',
  ],

  // --- where the data comes from
  trust: ["Ma'lumot qayerdan olinadi", 'Откуда данные', 'Where the data comes from'],
  trust_lead: [
    "Har bir ma'lumot yonida rasmiy sahifa havolasi va u bilan solishtirilgan kun turadi. Uni hali odam tekshirmagan bo'lsa, «avtomatik tekshirilgan» deb yozilgan.",
    'Рядом с каждым фактом стоят ссылка на официальную страницу и день сверки. Если человек его ещё не проверял, там написано «проверено автоматически».',
    'Every fact comes with its official page and the day it was compared with it. Where no person has checked it yet, it says “checked automatically”.',
  ],
  trust_unknown: ["Sahifada yozilmagan narsani o'zimizdan qo'shmaymiz: «aniqlanmagan» deb yozamiz.", 'Чего на странице нет, мы не додумываем, а пишем «не определено».', 'What the page does not say, we do not guess: it reads “not determined”.'],
  trust_old: ["Olti oydan oshgan ma'lumot eskirgan hisoblanadi. Unga bog'liq dastur A guruhiga kirmaydi.", 'Данные старше полугода считаются устаревшими, и программа, которая от них зависит, не получит букву A.', 'A fact older than six months counts as outdated, and a programme that depends on it cannot be an A.'],
  trust_wrong: ["Xato topsangiz, dastur sahifasidan xabar bering: rasmiy sahifani yana ochib ko'ramiz.", 'Заметили ошибку? Сообщите со страницы программы: мы снова откроем официальную страницу.', "Found a mistake? Report it on the programme's page, and we will check the official page again."],
  example: ["Ro'yxatimizdan bir misol", 'Пример из нашего списка', 'One example from our list'],
  tuition: ["O'qish narxi", 'Стоимость обучения', 'Tuition'],
  fee: ["Ariza to'lovi", 'Сбор за заявку', 'Application fee'],

  // --- countries
  lands: ['Davlatlar', 'Страны', 'Countries'],
  covered: ["Rasmiy ro'yxatdagi {n}\u00a0ta o'quv yurtidan {m}\u00a0tasi kiritilgan", 'Здесь уже {m} из {n} {n:учебного заведения|учебных заведений|учебных заведений} официального списка', '{m} of the {n} institutions on the official list {m:is|are} here so far'],
  entered: ["Hozircha {m}\u00a0ta o'quv yurti", 'Пока {m}\u00a0{m:учебное заведение|учебных заведения|учебных заведений}', '{m}\u00a0{m:institution|institutions} so far'],
  first_here: ['Birinchi universitetlar rasmiy sahifalari bilan solishtirilmoqda', 'Сверяем первые университеты с их официальными страницами', 'The first universities are being checked against their official pages'],
  lands_soon: ['Tez orada', 'Скоро', 'Coming soon'],
  soon_text: [
    "Bu davlatlar birin-ketin ochiladi. Hisobingiz bo'lsa, kerakli davlat ochilganda xabar beramiz.",
    'Эти страны открываются одна за другой. Если у вас есть аккаунт, мы сообщим, когда откроется нужная.',
    'These open one after another. With an account you can ask us to tell you when yours does.',
  ],

  // --- how an application travels, and who acts
  way: ["Ariza topshirsangiz nima bo'ladi", 'Что происходит с заявкой', 'What happens when you apply'],
  way_papers: ['Siz hujjatlarni tayyorlaysiz', 'Вы готовите документы', 'You prepare the documents'],
  way_papers_text: [
    "Dasturni tanlasangiz, unga kerakli hujjatlar ro'yxat bo'lib chiqadi. Har birini bir marta yuklaysiz, u hamma arizaga yaraydi.",
    'Выберите программу, и появится список нужных документов. Каждый загружаете один раз, он подойдёт для всех заявок.',
    'Choose a programme and you get the list of documents it asks for. You upload each one once, for all your applications.',
  ],
  way_check: ['Biz tekshiramiz', 'Мы проверяем', 'We check them'],
  way_check_text: ["Xodimimiz har bir hujjatni ko'radi. Xatosi bo'lsa, nimani tuzatishni yozadi.", 'Наш сотрудник смотрит каждый документ и пишет, что исправить, если что-то не так.', 'Our staff look at every document. If something is wrong, they tell you what to fix.'],
  way_submit: ["Arizani o'zingiz topshirasiz", 'Вы сами подаёте заявку', 'You submit the application yourself'],
  way_submit_text: [
    "Universitet qanday so'rasa, shunday: saytida, email orqali yoki pochta bilan. Qadamlar, ma'lumotlaringiz va hujjatlaringizni bitta sahifaga yig'ib beramiz. Hamkor universitetlarga arizani biz topshiramiz.",
    'Так, как просит университет: на его сайте, по электронной почте или обычной почтой. Шаги, ваши данные и документы мы собираем на одной странице. В университеты-партнёры заявку передаём мы.',
    'The way the university asks for it: on its own site, by email or by post. We put the steps, your details and your documents on one page for you. To our partner universities we hand it over.',
  ],
  way_review: ["Universitet ko'rib chiqadi", 'Университет рассматривает заявку', 'The university reviews it'],
  way_review_text: ["Ba'zilari suhbatga ham chaqiradi. Uning kuni ilovaga yozilgach, bir kun oldin eslatamiz.", 'Некоторые приглашают на собеседование. Когда его день записан в приложении, мы напоминаем накануне.', 'Some also invite you to an interview. Once its day is in the app, we remind you the day before.'],
  way_answer: ['Universitet javob beradi', 'Университет отвечает', 'The university answers'],
  way_answer_text: [
    "Arizani kim topshirgan bo'lsa, javob o'shanga keladi. O'zingizga kelganini ilovada belgilaysiz, hamkorlarimiz javobini biz yozib qo'yamiz.",
    'Ответ приходит тому, кто подал заявку. Свой вы отмечаете в приложении, ответы наших партнёров записываем мы.',
    'The answer goes to whoever submitted the application. You mark yours in the app, and we write down what our partners say.',
  ],
  way_place: ["Siz o'rinni tasdiqlaysiz", 'Вы подтверждаете место', 'You confirm your place'],
  way_place_text: ["Qabul qilinsangiz, o'rinni ma'lum kungacha tasdiqlash kerak. Ilova shu kunni ko'rsatadi va eslatadi.", 'Если вас приняли, место нужно подтвердить до определённого дня. Приложение покажет этот день и напомнит о нём.', 'If you are admitted, the place has to be confirmed by a certain day. The app shows that day and reminds you of it.'],

  // --- the app
  app: ['Telefonda ham, kompyuterda ham', 'На телефоне и на компьютере', 'On your phone and your computer'],
  app_text: [
    "Ilovani Android, iPhone, Windows va Mac qurilmalariga o'rnatsa bo'ladi, hisob hammasida bitta: telefonda boshlaganingizni kompyuterda davom ettirasiz. Hech narsa o'rnatmay, brauzerda ishlatsangiz ham bo'ladi.",
    'Приложение можно установить на Android, iPhone, Windows и Mac, аккаунт везде один: начинаете на телефоне, продолжаете на компьютере. Можно и ничего не устанавливать, а работать в браузере.',
    'You can install the app on Android, iPhone, Windows and Mac, with one account for all of them: start on the phone, go on at the computer. Or install nothing and stay in the browser.',
  ],

  begin: ['Savollardan boshlash', 'Начать с вопросов', 'Start with the questions'],

  // --- honest questions
  asks: ["Savolingiz bo'lsa", 'Если есть вопросы', 'Questions you may have'],
  ask_none: ["Sertifikatim yo'q. Shunda ham topshira olamanmi?", 'У меня нет сертификата. Можно ли всё равно подать заявку?', 'I have no certificate. Can I still apply?'],
  ask_none_text: [
    "Tilni suhbatda yoki o'z imtihonida tekshiradigan, yoki avval til kursiga oladigan universitetlar bor: bunday dasturlar B harfi bilan chiqadi. Tilni noldan boshlaganlar uchun til kurslari bor. Qolganlarida qaysi sertifikat va necha ball kerakligi yozilgan.",
    'Есть университеты, которые проверяют язык на собеседовании или на своём экзамене либо сначала берут на языковой курс: такие программы стоят под буквой B. Кто начинает язык с нуля, может начать с языкового курса. У остальных написано, какой сертификат и какой балл нужны.',
    'Some universities interview you, give you a test of their own, or take you into a language course first: their programmes are marked B. If you are starting from zero, a language course is a way to begin. The others say which certificate they want, and which score.',
  ],
  ask_cost: ['Bu pullikmi?', 'Это платно?', 'Does it cost anything?'],
  ask_cost_text: [
    "Qayerga topshira olishingizni bilish bepul, hisob ham kerak emas. Ariza bo'yicha xizmatimiz narxi siz bilan alohida kelishiladi: to'lashdan oldin uni yozma so'rang. Ilova orqali pul to'lanmaydi. Universitetning ariza to'lovi, o'qish, tarjima, viza va yo'l alohida xarajat.",
    'Узнать, куда вы можете подать заявку, можно бесплатно и без аккаунта. Цена нашей работы над заявкой согласуется с вами отдельно: попросите её письменно, прежде чем платить. Через приложение деньги не платят. Сбор университета за заявку, обучение, переводы, виза и дорога оплачиваются отдельно.',
    "Finding out where you can apply is free and needs no account. The price of our work on an application is agreed with you separately: ask for it in writing before you pay. No money is paid through the app. The university's application fee, tuition, translations, visa and travel are costs of their own.",
  ],
  ask_sure: ['Qabul qilinishim kafolatlanadimi?', 'Поступление гарантировано?', 'Is admission guaranteed?'],
  ask_sure_text: [
    "Yo'q. Qabul haqida faqat universitetning o'zi qaror qiladi, buni hech kim va'da qila olmaydi. A harfi ham faqat bitta narsani bildiradi: e'lon qilingan majburiy talablar bajarilgan. Grant haqida uni beradigan tashkilot, viza haqida elchixona qaror qiladi.",
    'Нет. О приёме решает только сам университет, и обещать его никто не может. Буква A тоже значит лишь одно: опубликованные обязательные требования выполнены. О гранте решает тот, кто его даёт, о визе — посольство.',
    'No. Only the university decides who gets in, and nobody can promise you a place. An A means just one thing: the mandatory requirements it has published are met. A grant is decided by whoever gives it, a visa by the embassy.',
  ],
  ask_who: ["Hujjatlarimni kim ko'radi?", 'Кто увидит мои документы?', 'Who sees my documents?'],
  ask_who_text: [
    "Xodimlarimiz va siz tanlagan universitet. Boshqa talabalar ko'rmaydi. Fayllar shifrlab saqlanadi, xodim faylingizni ochsa, kim va qachon ochgani jurnalga yoziladi.",
    'Наши сотрудники и выбранный вами университет. Другие студенты их не увидят. Файлы хранятся в зашифрованном виде, а когда сотрудник открывает файл, в журнал записывается, кто и когда это сделал.',
    'Our staff and the university you choose. Other students never do. Files are stored encrypted, and when one of our staff opens a file, a log records who did it and when.',
  ],
  ask_who_more: ["Shaxsiy ma'lumotlar haqida batafsil", 'Подробнее о персональных данных', 'More about your personal data'],
  ask_missing: ["Universitetim ro'yxatda bo'lmasa-chi?", 'А если моего университета нет в списке?', 'What if my university is not on the list?'],
  ask_missing_text: ["Ro'yxatdan o'tib, nomini bizga yozib yuboring. Xodimimiz tekshirib, javobini ilovada yozadi.", 'Зарегистрируйтесь и пришлите нам его название. Сотрудник проверит и ответит в приложении.', 'Create an account and send us its name. Our staff will look into it and answer in the app.'],
  ask_missing_more: ["Universitet so'rash", 'Спросить об университете', 'Ask for a university'],
  ask_answer: ['Universitet javobini qanday bilaman?', 'Как я узнаю ответ университета?', 'How will I hear from the university?'],
  ask_answer_text: [
    "Arizani o'zingiz topshirgan bo'lsangiz, universitet javobni o'zingizga beradi, ko'pincha email orqali. Uni ilovada belgilaysiz, ilova esa keyingi muddatlarni eslatadi. Hamkor universitetlar bizga javob beradi, bu haqda ilovada darhol bildirishnoma chiqadi.",
    'Если заявку подавали вы сами, университет ответит вам, чаще всего по электронной почте. Вы отмечаете ответ в приложении, а оно напоминает о следующих сроках. Университеты-партнёры отвечают нам, и в приложении сразу появляется уведомление.',
    'If you submitted the application yourself, the university answers you, mostly by email. You mark the answer in the app, and it reminds you of the dates that follow. Our partner universities answer us, and a notification in the app tells you at once.',
  ],
  ask_answer_push: ["Qurilmangizda bildirishnomalarni yoqsangiz, ular ilova yopiq bo'lsa ham keladi.", 'Включите уведомления на устройстве, и они будут приходить, даже когда приложение закрыто.', 'Turn notifications on for your device, and they reach you even when the app is closed.'],
  ask_answer_mail: ['Emailingizni tasdiqlasangiz, u yerga ham yozamiz.', 'Подтвердите почту, и мы напишем и туда.', 'Once you confirm your email, we write there too.'],
});
