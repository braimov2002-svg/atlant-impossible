import { dict } from './index';

/** The first page for visitors. The questions it shares with the questionnaire have their words in answers.ts. */
export const landing = dict({
  title: ['Qayerga topshira olasiz?', 'Куда вы можете подать заявку?', 'Where can you apply?'],
  lead: [
    "IELTS bilan, koreys tili bilan yoki umuman sertifikatsiz: to'rtta savol chet eldagi qaysi dasturlarga hozir topshira olishingizni va qolganlari uchun nima yetishmasligini ko'rsatadi.",
    'С IELTS, с корейским или совсем без сертификата: четыре вопроса покажут, на какие программы за рубежом можно подать заявку уже сейчас и чего не хватает для остальных.',
    'With IELTS, with Korean or with no certificate at all: four questions show which programmes abroad you can apply to now, and what is missing for the rest.',
  ],

  // --- four questions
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
  q_lang: ['Qaysi chet tilini yaxshiroq bilasiz?', 'Какой иностранный язык вы знаете лучше всего?', 'Which foreign language do you know best?'],
  no_lang: ['Hech qaysisini', 'Никакой', 'None'],
  q_well: ['Uni qanchalik bilasiz?', 'Насколько хорошо?', 'How well do you know it?'],
  interview: ["Shu tilda suhbatdan o'ta olaman", 'Смогу пройти на нём собеседование', 'I could do an interview in this language'],
  interview_hint: ["Ba'zi universitetlar sertifikat o'rniga suhbat o'tkazadi.", 'Некоторые университеты вместо сертификата проводят собеседование.', 'Instead of a certificate some universities hold an interview.'],
  q_stage: ["O'qishingiz qaysi bosqichda?", 'На каком этапе ваша учёба?', 'Where are you in your studies?'],
  st_school: ["Maktabda o'qiyman", 'Учусь в школе', 'Still at school'],
  st_left: ['Maktabni tugatganman', 'Школа окончена', 'Finished school'],
  st_uni: ["Universitetda o'qiyman", 'Учусь в университете', 'At university'],
  st_bachelor: ['Bakalavr diplomim bor', 'Есть диплом бакалавра', "Have a bachelor's degree"],
  st_master: ['Magistr diplomim bor', 'Есть диплом магистра', "Have a master's degree"],
  stage_hint: ['Bu yerda litsey va kollej ham maktab hisoblanadi.', 'Лицей и колледж здесь тоже считаются школой.', 'A lyceum or a college counts as school here.'],
  mark_school: ["Maktabdagi o'rtacha bahoyingiz", 'Средний балл в школе', 'Your average mark at school'],
  mark_uni: ["Universitetdagi o'rtacha bahoyingiz", 'Средний балл в университете', 'Your average mark at university'],
  mark_hint: [
    "5 ballik tizimda, eng yaqinini tanlang. Aniq bahoni yoki boshqa tizimni keyingi savollarda yozasiz.",
    'По пятибалльной шкале, выберите ближайший. Точный балл или другую шкалу можно указать в следующих вопросах.',
    'Out of 5: choose the nearest. You can give the exact mark, or another scale, in the questions that follow.',
  ],
  free: ["Ro'yxatdan o'tish shart emas, javoblaringiz shu qurilmada saqlanadi.", 'Регистрация не нужна, ответы хранятся на этом устройстве.', 'No account needed, and your answers stay on this device.'],
  forget: ["Javoblarni o'chirish", 'Удалить ответы', 'Delete the answers'],

  // --- the three letters beside them
  board: ['Natija', 'Результат', 'Your result'],
  over: ['{k}\u00a0ta davlatda {n}\u00a0ta dastur', '{n}\u00a0{n:программа|программы|программ} в\u00a0{k}\u00a0{k:стране|странах|странах}', '{n}\u00a0{n:programme|programmes} in {k}\u00a0{k:country|countries}'],
  start: [
    "Siz haqingizda hali hech narsa ma'lum emas, shuning uchun hammasi C guruhida. Har bir javobdan keyin harflar o'zgarishi mumkin.",
    'О вас пока ничего не известно, поэтому у всех программ буква C. С каждым ответом буквы могут меняться.',
    'We know nothing about you yet, so all of them are at C. Each answer can change that.',
  ],
  unlock: ['Ulardan {n}\u00a0tasi uchun faqat {x} yetishmayapti.', 'Для {n} из них не хватает только {x}.', '{x} is all that is missing for {n} of them.'],
  unlock_new: ['Ulardan {n}\u00a0tasi uchun faqat yangi {x} yetishmayapti.', 'Для {n} из них не хватает только нового {x}.', 'A new {x} is all that is missing for {n} of them.'],
  waiting: ['{n}\u00a0ta dastur qolgan javoblaringizni kutyapti.', '{n}\u00a0{n:программа ждёт|программы ждут|программ ждут} остальных ответов.', '{n}\u00a0{n:programme is|programmes are} waiting for your other answers.'],
  settled: ["Hamma savolga javob berilgan: har bir dasturda yana nima qilish kerakligi yozilgan.", 'На все вопросы есть ответы: у каждой программы написано, что ещё сделать.', 'You have answered everything: each programme says what is left to do.'],
  not_now: ["Yana {n}\u00a0tasiga hozircha topshirib bo'lmaydi", 'Ещё на {n} подать заявку пока не получится', '{n}\u00a0more {n:is|are} not possible for now'],
  none_level: ["Ro'yxatimizda hozircha bu darajada dastur yo'q.", 'В нашем списке пока нет программ этого уровня.', 'Our list has no programmes at this level yet.'],
  none_wishes: ["Hamma xohishingizga birdan mos keladigan dastur yo'q. Natijalar sahifasida qaysi biri xalaqit berayotgani yozilgan.", 'Нет программы, которая отвечала бы сразу всем пожеланиям. На странице результатов видно, какое из них мешает.', 'No programme matches all your wishes at once. The results page shows which one stands in the way.'],
  first: ['Birinchi dasturlar tekshirilmoqda', 'Первые программы сейчас сверяются', 'The first programmes are being checked'],
  first_text: [
    "Har bir talab universitetning rasmiy sahifasi bilan solishtirilmoqda, shuning uchun hozircha ko'rsatadigan dastur yo'q. Savollarga hozir ham javob bersangiz bo'ladi: birinchi universitetlar qo'shilishi bilan harflar yonida sonlar paydo bo'ladi.",
    'Каждое требование сверяется с официальной страницей университета, поэтому показать пока нечего. Ответить можно уже сейчас: как только появятся первые университеты, рядом с буквами будут числа.',
    "Every requirement is being compared with the university's official page, so there is nothing to show yet. You can answer the questions now: the letters get their numbers as soon as the first universities are in.",
  ],
  go_all: ['Barcha savollarga javob berish', 'Ответить на все вопросы', 'Answer all the questions'],
  go_rest: ['Qolgan savollarga javob berish', 'Ответить на остальные вопросы', 'Answer the other questions'],
  go_change: ["Javoblarni o'zgartirish", 'Изменить ответы', 'Change your answers'],
  see: ["Dasturlarni ko'rish", 'Посмотреть программы', 'See the programmes'],
  nearest: ['Sizga eng yaqinlari', 'Ближе всего к вам', 'Nearest to you'],

  // --- how it works
  how: ['Bu qanday ishlaydi', 'Как это работает', 'How it works'],
  how_answer: ['Siz javob berasiz', 'Вы отвечаете', 'You answer'],
  how_answer_text: [
    "Nima o'qigansiz, qaysi tillarni bilasiz, qancha to'lay olasiz: beshta qisqa bosqich. «Bilmayman» ham javob: undan hech qaysi dastur yo'qolib qolmaydi.",
    'Что вы окончили, какие языки знаете, сколько можете платить: пять коротких шагов. «Не знаю» тоже ответ: он ничего не исключает.',
    "What you have finished, which languages you speak, what you can pay: five short steps. “I don't know” is an answer too, and it rules nothing out.",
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
