import { dict } from './index';

export const home = dict({
  // the large panel: the next step of an application that is under way
  offer: ['Siz qabul qilindingiz!', 'Вы приняты!', 'You are in!'],
  offer_text: ["{uni} sizga o'rin berdi. {day}gacha javob bering.", '{uni} предлагает вам место. Ответьте до {day}.', '{uni} has offered you a place. Answer by {day}.'],
  offer_late: ['{uni}: javob berish muddati {day} edi. Darhol bizga yozing.', '{uni}: срок ответа был {day}. Срочно напишите нам.', '{uni}: your answer was due on {day}. Write to us at once.'],
  offer_text_no_day: ["{uni} sizga o'rin berdi. O'rningizni tasdiqlang.", '{uni} предлагает вам место. Подтвердите его.', '{uni} has offered you a place. Confirm it.'],
  offer_btn: ["Taklifni ko'rish", 'Посмотреть предложение', 'See the offer'],
  fix: ['Arizani tuzating', 'Исправьте заявку', 'Fix your application'],
  fix_text: ["{uni} arizasida o'zgartirish kerak bo'lgan joy bor.", 'В заявке в {uni} нужно кое-что изменить.', 'Something in the {uni} application has to change.'],
  fix_btn: ["Nimani tuzatishni ko'rish", 'Посмотреть, что исправить', 'See what to fix'],
  interview: ['Suhbatga tayyorlaning', 'Готовьтесь к собеседованию', 'Get ready for the interview'],
  interview_text: ['{uni}: {when}, Toshkent vaqti.', '{uni}: {when}, время ташкентское.', '{uni}: {when}, Tashkent time.'],
  interview_text_no_day: ['{uni}: kuni va soati hali aniqlanmagan.', '{uni}: день и время ещё не уточнены.', '{uni}: the day and time are not confirmed yet.'],
  interview_btn: ["Tafsilotlarni ko'rish", 'Подробности', 'See the details'],
  papers: ['{n}\u00a0ta hujjat qoldi', '{n:Остался|Осталось|Осталось} {n}\u00a0{n:документ|документа|документов}', '{n}\u00a0{n:document|documents} to go'],
  papers_text: ['{uni} arizasi uchun. Uni bizga {day}gacha yuboring.', 'Для заявки в {uni}. Отправьте её нам до {day}.', 'For the {uni} application. Send it to us by {day}.'],
  papers_text_about: [
    "{uni} arizasi uchun. Uni bizga taxminan {day}gacha yuboring: aniq kunni universitet hali e'lon qilmagan.",
    'Для заявки в {uni}. Отправьте её нам примерно до {day}: точный день университет ещё не объявил.',
    'For the {uni} application. Send it to us by about {day}: the university has not announced the exact day yet.',
  ],
  papers_text_no_day: ['{uni} arizasi uchun.', 'Для заявки в {uni}.', 'For the {uni} application.'],
  papers_btn: ['Hujjatlarni yuklash', 'Загрузить документы', 'Upload the documents'],
  send: ['Arizani yuboring', 'Отправьте заявку', 'Send your application'],
  send_text: ["{uni} uchun hujjatlar to'liq. Bizga {day}gacha yuborsangiz, vaqtida topshiramiz.", 'Документы для {uni} готовы. Отправьте заявку до {day}, и мы подадим её вовремя.', 'Your documents for {uni} are complete. Send the application by {day}, and we will submit it in time.'],
  send_text_about: [
    "{uni} uchun hujjatlar to'liq. Bizga taxminan {day}gacha yuboring: aniq kunni universitet hali e'lon qilmagan.",
    'Документы для {uni} готовы. Отправьте заявку примерно до {day}: точный день университет ещё не объявил.',
    'Your documents for {uni} are complete. Send the application by about {day}: the university has not announced the exact day yet.',
  ],
  send_text_no_day: ["{uni} uchun hujjatlar to'liq.", 'Документы для {uni} готовы.', 'Your documents for {uni} are complete.'],
  // Our own last day has passed, the university's has not.
  send_late: [
    '{uni}: bizga yuborish muddati {day} edi. Bugunoq yuboring: ulgurishga harakat qilamiz, lekin ulgurmasligimiz ham mumkin.',
    '{uni}: срок отправки нам был {day}. Отправьте сегодня же: мы постараемся успеть, но можем и не успеть.',
    '{uni}: it was due to us on {day}. Send it today: we will try to make it, but we may not.',
  ],
  send_btn: ['Arizani ochish', 'Открыть заявку', 'Open the application'],
  // Checked by us, and the university takes it only from the students themselves.
  submit: ["Endi arizani o'zingiz topshiring", 'Теперь подайте заявку сами', 'Now submit the application yourself'],
  submit_text: ['{uni} uchun hujjatlaringiz tekshirildi. Ariza universitetning saytida topshiriladi.', 'Документы для {uni} проверены. Заявка подаётся на сайте университета.', "Your documents for {uni} are checked. The application is submitted on the university's site."],
  submit_text_else: ['{uni} uchun hujjatlaringiz tekshirildi.', 'Документы для {uni} проверены.', 'Your documents for {uni} are checked.'],
  submit_by: ['Oxirgi kun: {day}.', 'Последний день: {day}.', 'The last day is {day}.'],
  submit_by_about: ["Oxirgi kun taxminan {day}: aniq kunni universitet hali e'lon qilmagan.", 'Последний день примерно {day}: точную дату университет ещё не объявил.', 'The last day is around {day}: the university has not announced the exact day yet.'],
  // The same sentence stands under it: the documents are complete.
  fields: ["Profilda yana {n}\u00a0ta ma'lumot kerak", 'Осталось заполнить {n}\u00a0{n:поле|поля|полей} профиля', '{n}\u00a0more {n:detail|details} needed in your profile'],
  fields_btn: ["Nima yetishmayotganini ko'rish", 'Посмотреть, чего не хватает', 'See what is missing'],
  wait: ['Hammasi joyida', 'Всё идёт по плану', 'Everything is on track'],
  wait_staff: ['{uni} arizasi bizda, u ustida ishlayapmiz. Sizdan hozir hech narsa kerak emas.', 'Заявка в {uni} у нас, мы над ней работаем. От вас сейчас ничего не нужно.', 'We are working on your {uni} application. You do not need to do anything now.'],
  wait_uni: ['{uni} javobini taxminan {day}gacha kutamiz.', 'Ответ {uni} ждём примерно до {day}.', 'We expect an answer from {uni} around {day}.'],
  wait_uni_no_day: ["{uni} arizangizni ko'rib chiqyapti.", '{uni} рассматривает вашу заявку.', '{uni} is reviewing your application.'],
  wait_btn: ["Arizani ko'rish", 'Посмотреть заявку', 'See the application'],
  won_text: [
    "{uni} sizni o'qishga qabul qildi. Keyingi qadamlar ariza sahifasida.",
    '{uni} ждёт вас на учёбу. Дальнейшие шаги на странице заявки.',
    'You have a place at {uni}. The next steps are on the page of the application.',
  ],

  // somebody new: one beginning
  begin: ['Qayerga topshira olishingizni bilib oling', 'Узнайте, куда вы можете подать заявку', 'Find out where you can apply'],
  begin_text: [
    "Nimani o'qigansiz, qaysi tillarni bilasiz, yiliga qancha to'lay olasiz: beshta qisqa bosqich. Sertifikat shart emas, «bilmayman» ham javob.",
    'Что вы окончили, какие языки знаете, сколько можете платить в год: пять коротких шагов. Сертификат не обязателен, «не знаю» тоже ответ.',
    'What you have finished, which languages you speak, what you can pay a year: five short steps. You do not need a certificate, and “I don’t know” is an answer too.',
  ],
  begin_btn: ['Savollarga javob berish', 'Ответить на вопросы', 'Answer the questions'],
  steps: ['Ish qanday boradi', 'Как всё происходит', 'How it goes'],
  step_answer: ['Savollarga javob berasiz', 'Вы отвечаете на вопросы', 'You answer the questions'],
  step_answer_text: ["Javoblar profilingizda qoladi, istalgan payt o'zgartirasiz", 'Ответы остаются в профиле, их можно изменить в любой момент', 'The answers stay in your profile, and you can change them at any time'],
  step_choose: ['Dastur tanlaysiz', 'Выбираете программу', 'You choose a programme'],
  step_choose_text: ["A, B yoki C harfi unga topshira olish-olmasligingizni ko'rsatadi", 'Буква A, B или C показывает, можете ли вы подать на неё заявку', 'The letter A, B or C shows whether you can apply to it'],
  step_docs: ['Hujjatlarni yuklaysiz', 'Загружаете документы', 'You upload your documents'],
  step_docs_text: ['Bir marta yuklaysiz, hamma arizaga yaraydi', 'Один раз: они подойдут для всех заявок', 'Once is enough for all your applications'],
  step_send: ['Arizani yuborasiz', 'Отправляете заявку', 'You send the application'],
  step_send_text: ['Xodimimiz tekshirib, universitetga topshiradi', 'Наш сотрудник проверит её и подаст в университет', 'Our staff check it and submit it to the university'],
  step_end: ["Javobni shu yerda ko'rasiz", 'Ответ увидите здесь', 'You see the answer here'],
  step_end_text: ['Har bir qadam haqida xabar keladi', 'О каждом шаге придёт уведомление', 'We let you know about every step'],

  // where one can apply; the sentences over the numbers are those of the results page
  where: ['Qayerga topshira olasiz', 'Куда подать заявку', 'Where you can apply'],
  pick: ['Birini tanlab, ariza boshlang.', 'Выберите одну из них и начните заявку.', 'Pick one of them and start an application.'],
  none: ["Hamma xohishingizga birdan mos dastur yo'q", 'Нет программы, которая отвечает всем пожеланиям сразу', 'No programme fits all your wishes at once'],
  none_text: ["Natijalarda qaysi xohish nimani yopib qo'yayotgani ko'rinadi.", 'В результатах видно, какое пожелание что закрывает.', 'The results show which wish rules out what.'],
  soon: ["{names}: tekshirilgan universitet hali yo'q", '{names}: проверенных университетов пока нет', '{names}: no checked universities yet'],
  soon_text: [
    "Boshqa davlatni ham qo'shing yoki u yer ochilganda xabar berishimizni so'rang.",
    'Добавьте ещё одну страну или попросите сообщить, когда там что-то откроется.',
    'Add another country, or ask us to tell you when something opens there.',
  ],
  settle: ["{ask}: {n}\u00a0ta dastur shunga bog'liq.", '{ask}: от этого {n:зависит|зависят|зависит} {n}\u00a0{n:программа|программы|программ}.', '{ask}: {n}\u00a0{n:programme depends|programmes depend} on it.'],
  see: ["Dasturlarni ko'rish", 'Посмотреть программы', 'See the programmes'],
  countries: ["Davlatlarni ko'rish", 'Посмотреть страны', 'See the countries'],

  // what else waits
  also: ['Yana nimalar kutyapti', 'Что ещё ждёт вас', 'Also waiting for you'],
  news: ['{n}\u00a0ta yangi xabar', '{n}\u00a0{n:новое сообщение|новых сообщения|новых сообщений}', '{n}\u00a0new {n:message|messages}'],
  news_text: ['Xodimimiz sizga yozdi', 'Вам написал наш сотрудник', 'Our staff wrote to you'],
  bad: ['{n}\u00a0ta hujjatni almashtiring', 'Замените {n}\u00a0{n:документ|документа|документов}', 'Replace {n}\u00a0{n:document|documents}'],
  bad_text: ["Qaytarilgan yoki muddati o'tgan", 'Их вернули, или у них вышел срок', 'Sent back to you or out of date'],
  lack: ['{n}\u00a0ta hujjatni yuklash kerak', 'Нужно загрузить {n}\u00a0{n:документ|документа|документов}', '{n}\u00a0{n:document|documents} to upload'],
  lack_for: ['{uni} uchun.', 'Для {uni}.', 'For {uni}.'],
  lack_first: ['Avval {uni} uchun.', 'Сначала для {uni}.', 'First for {uni}.'],
  basics: ['Hozirdan {n}\u00a0ta hujjatni tayyorlang', 'Уже сейчас подготовьте {n}\u00a0{n:документ|документа|документов}', 'Prepare {n}\u00a0{n:document|documents} now'],
  basics_text: ["Ularni deyarli hamma universitet so'raydi", 'Их просят почти все университеты', 'Nearly every university asks for them'],
  closing: ['{n}\u00a0ta mos dasturda qabul tugayapti', 'Скоро закончится приём на {n}\u00a0{n:подходящую программу|подходящие программы|подходящих программ}', 'Applications to {n}\u00a0{n:programme that suits|programmes that suit} you close soon'],
  kept: ['Saqlangan {n}\u00a0ta universitetda qabul tugayapti', 'В {n}\u00a0{n:сохранённом университете|сохранённых университетах|сохранённых университетах} скоро закончится приём', 'Applications to {n}\u00a0saved {n:university|universities} close soon'],
  nearest: ['Eng yaqini: {uni}, {left}', 'Ближе всех: {uni}, {left}', 'The nearest: {uni}, {left}'],

  // lists
  my_apps: ['Arizalaringiz', 'Ваши заявки', 'Your applications'],
  others: ['Boshqa arizalaringiz', 'Другие ваши заявки', 'Your other applications'],
  open: ['Javobingizni kutayotgan savollar', 'Вопросы, которые ждут ответа', 'Questions waiting for an answer'],

  // at the side
  help: ['Savolingiz bormi?', 'Есть вопрос?', 'Any questions?'],
  help_text: ["Shu yerda yozing, xodimimiz javob beradi.", 'Напишите здесь, наш сотрудник ответит.', 'Write here and our staff will answer.'],
  help_btn: ['Yozish', 'Написать', 'Write to us'],
});
