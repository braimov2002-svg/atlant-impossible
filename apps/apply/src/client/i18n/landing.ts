import { dict } from './index';

/** The first page for visitors. */
export const landing = dict({
  title: ['Qaysi universitetlarga kira olasiz?', 'Куда вы можете поступить?', 'Which universities can you get into?'],

  // --- three questions
  q_level: ["Qaysi darajada o'qimoqchisiz?", 'На каком уровне хотите учиться?', 'Which level do you want to study at?'],
  q_mark: ["Attestatingizdagi o'rtacha baho", 'Средний балл аттестата', 'Average mark at school, out of 5'],
  q_mark_uni: ["Diplomingizdagi o'rtacha baho", 'Средний балл диплома', "Average mark for your bachelor's, out of 5"],
  still: ["Hali o'qiyapman, {year}-yilda tugataman", 'Ещё учусь, окончу в {year} году', 'Still studying, finishing in {year}'],
  q_cert: ['Til sertifikatingiz', 'Языковой сертификат', 'Your language certificate'],
  no_cert: ["Hali yo'q", 'Пока нет', 'None yet'],
  other: ['Boshqa', 'Другой', 'Another one'],
  other_which: ['Sertifikat va ballni yozish', 'Указать сертификат и балл', 'Add the certificate and score'],
  free: ["Ro'yxatdan o'tish shart emas, javoblar faqat shu qurilmada saqlanadi.", 'Регистрация не нужна, ответы хранятся только на этом устройстве.', 'No account needed, and your answers stay on this device.'],
  forget: ["Javoblarni o'chirish", 'Удалить ответы', 'Delete the answers'],

  // --- the wall
  wall: ['{k}\u00a0ta davlatda {n}\u00a0ta universitet', '{n} {n:университет|университета|университетов} в\u00a0{k} {k:стране|странах|странах}', '{n} {n:university|universities} in {k} {k:country|countries}'],
  wall_text: ['Har bir koshin bitta universitet. Javob bersangiz, sizga moslari rangga kiradi.', 'Каждая плитка — университет. Ответьте, и подходящие вам станут цветными.', 'Each tile is a university. Answer, and the ones that fit you get their colours.'],
  coming: ["Universitetlar ro'yxati yuklanmoqda", 'Загружаем список университетов', 'Loading the universities'],
  fits: ['{total}\u00a0ta universitetdan {n}\u00a0tasi sizga mos', 'Вам {n:подходит|подходят|подходят} {n}\u00a0из\u00a0{total} {total:университета|университетов|университетов}', '{n}\u00a0of\u00a0{total} universities {n:fits|fit} you'],
  go_on: ['Qolgan savollarga ham javob bering', 'Ответьте и на остальные вопросы', 'Answer the other questions too'],
  none: ['Hozircha sizga mos universitet topilmadi', 'Пока нет университета, который вам подходит', 'No university fits you yet'],
  left: ["Yana {n}\u00a0tasi qolgan {k:javobingizga} bog'liq.", 'Ещё\u00a0{n} {n:зависит|зависят|зависят} от {k:последнего ответа|остальных ответов|остальных ответов}.', '{n}\u00a0more {n:depends|depend} on the {k:last answer|other answers}.'],
  closed: ['Ulardan {n}\u00a0tasida qabul hozir yopiq.', 'В\u00a0{n}\u00a0из\u00a0них приём сейчас закрыт.', '{n}\u00a0of\u00a0them {n:is|are} closed for now.'],
  closed_all: ['Qabul hozir yopiq.', 'Приём сейчас закрыт.', 'Admissions are closed for now.'],
  by_cert: ["Yana {n}\u00a0tasi til sertifikatingizga bog'liq.", 'Ещё\u00a0{n} {n:зависит|зависят|зависят} от вашего сертификата.', '{n}\u00a0more {n:depends|depend} on your certificate.'],
  by_more: ["Yana {n}\u00a0tasi haqida aytish uchun ma'lumotingiz yetishmaydi.", 'По {n}\u00a0{n:университету|университетам|университетам} не хватает ваших данных.', 'For {n}\u00a0more we need your details.'],
  unlock: ["{test} bo'lsa, yana {n}\u00a0tasi mos keladi.", 'С\u00a0{test} {n:подойдёт|подойдут|подойдут} ещё\u00a0{n}.', 'With {test}, {n}\u00a0more would fit.'],
  skip: ["Koshinlardan keyingi qismga o'tish", 'Пропустить плитки', 'Skip the tiles'],

  // --- the best of them
  best: ['Sizga eng {n:moslari}', 'Больше всего вам {n:подходит|подходят|подходят}', 'Your best {n:match|matches}'],
  closest: ['Talablari sizga eng yaqinlari', 'Ближе всего к вам по требованиям', 'Your closest matches'],
  go: ["Ro'yxatdan o'tib, davom etish", 'Зарегистрироваться и продолжить', 'Create an account and continue'],

  // --- how an application travels, and who acts
  way: ["Arizaning yo'li", 'Путь заявки', 'How an application travels'],
  way_papers: ['Siz hujjatlarni tayyorlaysiz', 'Вы готовите документы', 'You prepare the documents'],
  way_papers_text: [
    "Universitetni tanlasangiz, qaysi hujjatlar kerakligi ro'yxat bo'lib chiqadi. Har birini bir marta yuklaysiz, u hamma arizaga yaraydi.",
    'Выберите университет, и появится список нужных документов. Каждый загружаете один раз, он подойдёт для всех заявок.',
    'Choose a university and you get the list of papers it wants. You upload each one once, for all your applications.',
  ],
  way_check: ['Biz tekshiramiz', 'Мы проверяем', 'We check them'],
  way_check_text: ["Xodimimiz har bir hujjatni ko'radi. Xatosi bo'lsa, nimani tuzatishni yozadi.", 'Наш сотрудник смотрит каждый документ и пишет, что исправить, если что-то не так.', 'Our staff look at every paper. If something is wrong, they tell you what to fix.'],
  way_send: ['Biz universitetga topshiramiz', 'Мы подаём заявку в университет', 'We submit your application'],
  way_send_text: ["Universitetning o'zi qanday so'rasa, shunday: saytida, email orqali yoki pochta bilan.", 'Так, как просит сам университет: на его сайте, по электронной почте или обычной почтой.', 'The way the university itself asks for it: on its website, by email or by post.'],
  way_review: ["Universitet ko'rib chiqadi", 'Университет рассматривает заявку', 'The university reviews it'],
  way_review_text: ["Ba'zilari suhbatga ham chaqiradi. Vaqti ilovada turadi, bir kun oldin eslatamiz.", 'Некоторые приглашают на собеседование. Время видно в приложении, за день мы напомним.', 'Some also invite you to an interview. The app shows when, and we remind you the day before.'],
  way_answer: ['Universitet javob beradi', 'Университет отвечает', 'The university answers'],
  way_answer_text: ["Javobini ilovada ko'rasiz.", 'Ответ вы увидите в приложении.', 'You see the answer in the app.'],
  way_place: ["Siz o'rinni tasdiqlaysiz", 'Вы подтверждаете место', 'You confirm your place'],
  way_place_text: ["Qabul qilinsangiz, taklifga qaysi kungacha javob berish kerakligi ko'rinib turadi.", 'Если вас приняли, видно, до какого дня нужно ответить на предложение.', 'If you are accepted, you see by which day to answer the offer.'],

  // --- what is in the catalog
  where: ["Qaysi davlatlarda o'qish mumkin", 'В каких странах можно учиться', 'Where you can study'],
  has: ['{n} ta universitet', '{n} {n:университет|университета|университетов}', '{n} {n:university|universities}'],
  from: ['{x} dan', 'от {x}', 'from {x}'],
  free_too: ['Bepuli ham bor', 'Есть и бесплатно', 'Some are free'],
  free_only: ["O'qish bepul", 'Обучение бесплатное', 'No tuition'],
  no_price: ['Narxi aniqlanmagan', 'Цена не уточнена', 'Price not confirmed yet'],
  where_note: [
    "Bakalavrda bir yillik o'qishning eng past narxi, dollarda, {day} kursi bo'yicha.",
    'Самая низкая цена года обучения на бакалавриате, в долларах по курсу на {day}.',
    "The lowest tuition for a year of a bachelor's, in dollars at the rate of {day}.",
  ],

  // --- honest questions
  asks: ["Savolingiz bo'lsa", 'Если есть вопросы', 'Questions you may have'],
  ask_sure: ['Qabul qilinishim kafolatlanadimi?', 'Поступление гарантировано?', 'Is admission guaranteed?'],
  ask_sure_text: [
    "Yo'q. Qabul haqida faqat universitetning o'zi qaror qiladi, buni hech kim va'da qila olmaydi. Biz universitet e'lon qilgan talablarni siz aytgan ma'lumotlar bilan solishtiramiz. Grant haqida uni beradigan tashkilot, viza haqida elchixona qaror qiladi.",
    'Нет. О приёме решает только сам университет, и обещать его никто не может. Мы сравниваем опубликованные требования с тем, что вы о себе рассказали. О гранте решает тот, кто его даёт, о визе решает посольство.',
    'No. Only the university decides who gets in, and nobody can promise it. We compare the requirements it has published with what you tell us. A grant is decided by whoever gives it, a visa by the embassy.',
  ],
  ask_who: ["Hujjatlarimni kim ko'radi?", 'Кто увидит мои документы?', 'Who sees my papers?'],
  ask_who_text: [
    "Xodimlarimiz va siz tanlagan universitet. Boshqa talabalar ko'rmaydi. Fayllar shifrlab saqlanadi, xodim faylingizni ochsa, kim va qachon ochgani jurnalga yoziladi.",
    'Наши сотрудники и выбранный вами университет. Другие студенты их не увидят. Файлы хранятся в зашифрованном виде, а когда сотрудник открывает файл, в журнал записывается, кто и когда это сделал.',
    'Our staff and the university you choose. Other students never do. Files are stored encrypted, and when one of our staff opens a file, a log records who did it and when.',
  ],
  ask_who_more: ["Shaxsiy ma'lumotlar haqida batafsil", 'Подробнее о персональных данных', 'More about your personal data'],
  ask_missing: ["Universitetim ro'yxatda bo'lmasa-chi?", 'А если моего университета нет в списке?', 'What if my university is not in the list?'],
  ask_missing_text: ["Ro'yxatdan o'tib, nomini bizga yozib yuboring. Xodimimiz tekshirib, javobini ilovada yozadi.", 'Зарегистрируйтесь и пришлите нам его название. Сотрудник проверит и ответит в приложении.', 'Create an account and send us its name. Our staff will look into it and answer in the app.'],
  ask_missing_more: ["Universitet so'rash", 'Спросить об университете', 'Ask for a university'],
  ask_answer: ['Universitet javobini qanday bilaman?', 'Как я узнаю ответ университета?', "How do I learn the university's answer?"],
  ask_answer_text: ["Arizangizdagi har bir o'zgarish haqida ilovada bildirishnoma chiqadi, javob haqida ham.", 'О каждом изменении в заявке в приложении появляется уведомление, об ответе тоже.', 'Every change in your application brings a notification in the app, and so does the answer.'],
  ask_answer_push: ["Qurilmangizda bildirishnomalarni yoqsangiz, ilova yopiq bo'lsa ham ko'rasiz.", 'Включите уведомления на устройстве, и вы увидите его, даже когда приложение закрыто.', 'Turn notifications on for your device and you see it even when the app is closed.'],
  ask_answer_mail: ['Emailingizni tasdiqlasangiz, u yerga ham yozamiz.', 'Подтвердите почту, и мы напишем и туда.', 'Once you confirm your email, we write there too.'],
  ask_where: ['Qaysi qurilmalarda ishlaydi?', 'На каких устройствах это работает?', 'What does it run on?'],
  ask_where_text: [
    "Telefon va kompyuter brauzerida. Android, iPhone, Windows va macOS qurilmalariga o'rnatsa ham bo'ladi. Hisobingiz hamma joyda bitta: telefonda boshlaganingizni kompyuterda davom ettirasiz.",
    'В браузере телефона и компьютера. Можно и установить: на Android, iPhone, Windows и macOS. Аккаунт везде один: начинаете на телефоне, продолжаете на компьютере.',
    'In the browser of a phone or a computer. You can also install it on Android, iPhone, Windows and macOS. Your account is the same everywhere: start on the phone, go on at the computer.',
  ],

  // --- the app
  app: ['Telefon va kompyuteringiz uchun ilova', 'Приложение для телефона и компьютера', 'The app for your phone and computer'],
  app_text: ["Shu sahifalarning o'zi, lekin alohida belgi bilan ochiladi va bildirishnomalarni ko'rsatadi.", 'Те же страницы, но открываются со своего значка и показывают уведомления.', 'The same pages, opened from an icon of their own, with notifications.'],
});
