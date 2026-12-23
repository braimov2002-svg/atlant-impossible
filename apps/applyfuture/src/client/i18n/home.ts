import { dict } from './index';

export const home = dict({
  // the large panel: the next step of an application that is under way
  offer: ['Siz qabul qilindingiz', 'Вы приняты', 'You have been admitted'],
  offer_text: ["{uni} sizga o'rin berdi. {day}gacha uni tasdiqlang yoki undan voz keching.", '{uni} предлагает вам место. До {day} подтвердите его или откажитесь.', '{uni} has offered you a place. Confirm or decline it by {day}.'],
  offer_late: ['{uni}: javob berish muddati {day} edi. Darhol bizga yozing.', '{uni}: срок ответа был {day}. Срочно напишите нам.', '{uni}: your answer was due on {day}. Write to us at once.'],
  offer_text_no_day: ["{uni} sizga o'rin berdi. Uni tasdiqlang yoki undan voz keching.", '{uni} предлагает вам место. Подтвердите его или откажитесь.', '{uni} has offered you a place. Confirm or decline it.'],
  offer_btn: ["Taklifni ko'rish", 'Посмотреть предложение', 'See the offer'],
  fix: ['Arizani tuzating', 'Исправьте заявку', 'Fix your application'],
  fix_text: ["{uni} arizasida o'zgartirish kerak bo'lgan joy bor.", 'В заявке в {uni} нужно кое-что изменить.', 'Something in the {uni} application has to change.'],
  fix_doc: ['{uni} arizasi uchun hujjatni almashtiring: {doc}.', 'Замените документ для заявки в {uni}: {doc}.', 'Replace this document for the {uni} application: {doc}.'],
  fix_btn: ["Nimani tuzatishni ko'rish", 'Посмотреть, что исправить', 'See what to fix'],
  interview: ['Suhbatga tayyorlaning', 'Готовьтесь к собеседованию', 'Get ready for the interview'],
  interview_text: ['{uni}: {when}, Toshkent vaqti.', '{uni}: {when}, время ташкентское.', '{uni}: {when}, Tashkent time.'],
  interview_text_no_day: ['{uni}: kuni va soati hali aniqlanmagan.', '{uni}: день и время ещё не определены.', '{uni}: the day and time are not determined yet.'],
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
  send_text: ["{uni} uchun hujjatlar to'liq. Bizga {day}gacha yuborsangiz, vaqtida topshiramiz.", 'Документы для {uni} готовы. Отправьте заявку до {day}, и мы передадим её вовремя.', 'Your documents for {uni} are complete. Send the application by {day}, and we will hand it over in time.'],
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
  // The same sentence stands under it: the documents are complete.
  fields: ["Profilda yana {n}\u00a0ta ma'lumot kerak", 'Осталось заполнить {n}\u00a0{n:поле|поля|полей} профиля', '{n}\u00a0more {n:detail|details} needed in your profile'],
  fields_btn: ["Nima yetishmayotganini ko'rish", 'Посмотреть, чего не хватает', 'See what is missing'],
  wait: ['Hammasi joyida', 'Всё идёт по плану', 'Everything is on track'],
  wait_staff: ['{uni} arizasi bizda, u ustida ishlayapmiz. Sizdan hozir hech narsa kerak emas.', 'Заявка в {uni} у нас, мы над ней работаем. От вас сейчас ничего не нужно.', 'We are working on your {uni} application. You do not need to do anything now.'],
  wait_uni: ['{uni} javobini taxminan {day}da kutamiz.', 'Ждём ответа от {uni} примерно {day}.', 'We expect an answer from {uni} around {day}.'],
  wait_uni_no_day: ["{uni} arizangizni ko'rib chiqyapti.", '{uni} рассматривает вашу заявку.', '{uni} is reviewing your application.'],
  wait_slow: ['Biz kechikyapmiz', 'Мы задерживаемся', 'We are running late'],
  wait_slow_text: ["{uni} arizasini {day}gacha tayyorlashimiz kerak edi, lekin cho'zildi. Sababini so'rang, javob beramiz.", 'Мы должны были подготовить заявку в {uni} до {day}, но не успели. Спросите нас о причине, мы ответим.', 'We should have finished your {uni} application by {day}, but it is taking longer. Ask us why and we will answer.'],
  waitlist_text: [
    "{uni}: o'rin bo'shasa, uni sizga taklif qilishlari mumkin. Kafolat yo'q, shuning uchun boshqa universitetlarga ham topshiring.",
    '{uni}: если освободится место, его могут предложить вам. Гарантии нет, поэтому подайте заявку и в другие университеты.',
    '{uni}: if a place becomes free, it may be offered to you. There is no guarantee, so apply to other universities too.',
  ],
  wait_btn: ["Arizani ko'rish", 'Посмотреть заявку', 'See the application'],
  won_text: [
    "{uni} sizni o'qishga qabul qildi. Keyingi qadamlar ariza sahifasida.",
    'Место в {uni} за вами. Дальнейшие шаги на странице заявки.',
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
  // What follows is in applications.ts: `how_docs` and so on.

  // where one can apply; the sentences over the numbers are those of the results page
  where: ['Qayerga topshira olasiz', 'Куда подать заявку', 'Where you can apply'],
  pick: ['Birini tanlab, ariza boshlang.', 'Выберите одну из них и начните заявку.', 'Pick one of them and start an application.'],
  none: ["Hamma xohishingizga birdan mos keladigan dastur yo'q", 'Нет программы, которая отвечала бы сразу всем пожеланиям', 'No programme matches all your wishes at once'],
  none_text: ['Natijalar sahifasida qaysi biri xalaqit berayotgani yozilgan.', 'На странице результатов видно, какое из них мешает.', 'The results page shows which one stands in the way.'],
  soon: ["{names}: tekshirilgan universitet hali yo'q", '{names}: проверенных университетов пока нет', '{names}: no checked universities yet'],
  soon_text: [
    "Boshqa davlatni ham qo'shing yoki u yer ochilganda xabar berishimizni so'rang.",
    'Добавьте ещё одну страну или попросите сообщить, когда там что-то откроется.',
    'Add another country, or ask us to tell you when something opens there.',
  ],
  settle: ["{ask}: {n}\u00a0ta dastur shunga bog'liq.", '{ask}: от этого {n:зависит|зависят|зависит} {n}\u00a0{n:программа|программы|программ}.', '{ask}: {n}\u00a0{n:programme depends|programmes depend} on it.'],
  see: ["Universitetlarni ko'rish", 'Посмотреть университеты', 'See the universities'],
  countries: ["Davlatlarni ko'rish", 'Посмотреть страны', 'See the countries'],

  // what else waits
  also: ['Yana nimalar kutyapti', 'Что ещё ждёт вас', 'Also waiting for you'],
  news: ['{n}\u00a0ta yangi xabar', '{n}\u00a0{n:новое сообщение|новых сообщения|новых сообщений}', '{n}\u00a0new {n:message|messages}'],
  news_text: ['Xodimimiz sizga yozdi', 'Вам написал наш сотрудник', 'Our staff wrote to you'],
  bad: ['{n}\u00a0ta hujjatni almashtiring', 'Замените {n}\u00a0{n:документ|документа|документов}', 'Replace {n}\u00a0{n:document|documents}'],
  bad_text: ["Qaytarilgan yoki muddati o'tgan", 'Их вернули, или у них вышел срок', 'Sent back to you or expired'],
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

/** What the large panel says of an application that the student submits themselves: under the same names, in the place of the words above. `{where}`: `at_…` in own.ts. */
export const homeOwn = dict({
  submit: ['Arizani {day}gacha topshiring', 'Подайте заявку до {day}', 'Submit your application by {day}'],
  submit_about: ['Arizani taxminan {day}gacha topshiring', 'Подайте заявку примерно до {day}', 'Submit your application by about {day}'],
  submit_today: ['Arizani bugun topshiring', 'Подайте заявку сегодня', 'Submit your application today'],
  submit_soon: ['Arizani imkon qadar tezroq topshiring', 'Подайте заявку как можно скорее', 'Submit your application as soon as you can'],
  submit_text: ["{uni} uchun hujjatlaringiz tekshirildi. Endi arizani {where} o'zingiz topshiring.", 'Документы для {uni} проверены. Теперь сами подайте заявку {where}.', 'Your documents for {uni} are checked. Now submit the application yourself {where}.'],
  submit_early: [
    "{uni} uchun hujjatlaringizni hali tekshiryapmiz, lekin vaqt oz qoldi: bizni kutmay, arizani {where} o'zingiz topshiring.",
    'Мы ещё проверяем документы для {uni}, но времени осталось мало: подайте заявку {where} сами, не дожидаясь нас.',
    'We are still checking your documents for {uni}, but there is little time left: submit the application {where} yourself, without waiting for us.',
  ],
  submit_last: [
    "{uni}: bugun oxirgi kun, tekshirib ulgurmasligimiz mumkin. Bizni kutmay, arizani {where} o'zingiz topshiring.",
    '{uni}: сегодня последний день, и проверить заявку мы можем не успеть. Подайте её {where} сами, не дожидаясь нас.',
    '{uni}: today is the last day, and we may not have time to check the application. Submit it {where} yourself, without waiting for us.',
  ],
  submit_btn: ["Qanday topshirishni ko'rish", 'Посмотреть, как подать', 'See how to submit it'],
  send: ['Arizani tekshiruvga yuboring', 'Отправьте заявку на проверку', 'Send your application for checking'],
  send_text: [
    "{uni} uchun hujjatlar to'liq. Bizga {day}gacha yuboring: avval biz tekshiramiz, keyin arizani o'zingiz topshirasiz.",
    'Документы для {uni} готовы. Отправьте заявку нам до {day}: сначала мы её проверим, потом вы подадите её сами.',
    'Your documents for {uni} are complete. Send the application to us by {day}: we check it first, then you submit it yourself.',
  ],
  send_late: [
    "{uni}: oxirgi kungacha tekshirib ulgurmasligimiz mumkin. Bugunoq yuboring yoki bizni kutmay, o'zingiz topshiring.",
    '{uni}: мы можем не успеть проверить заявку до последнего дня. Отправьте её сегодня же или подайте сами, не дожидаясь нас.',
    '{uni}: we may not have time to check the application before the last day. Send it today, or submit it yourself without waiting for us.',
  ],
  // It has been submitted, and the university wants something more.
  asked: ["Universitet yana nimadir so'radi", 'Университет просит что-то ещё', 'The university asks for something more'],
  asked_text: ["{uni} so'raganini o'zingiz yuboring, keyin buni arizada belgilang.", 'Отправьте в {uni} то, что там просят, и отметьте это в заявке.', 'Send {uni} what it asks for, then mark it in the application.'],
  asked_btn: ["Nima so'ralganini ko'rish", 'Посмотреть, что просят', 'See what it asks for'],
  interview_text_no_day: ["{uni}: universitet kun va soatni aytsa, arizaga yozib qo'ying.", '{uni}: когда университет назовёт день и время, запишите их в заявке.', '{uni}: when the university names the day and time, write them down in the application.'],
  offer_text: [
    "{uni} sizga o'rin berdi. Uni {day}gacha universitetning o'zida tasdiqlang, keyin arizada belgilang.",
    '{uni} предлагает вам место. Подтвердите его в самом университете до {day}, потом отметьте это в заявке.',
    '{uni} has offered you a place. Confirm it with the university itself by {day}, then mark it in the application.',
  ],
  offer_text_no_day: [
    "{uni} sizga o'rin berdi. Uni universitetning o'zida tasdiqlang, keyin arizada belgilang.",
    '{uni} предлагает вам место. Подтвердите его в самом университете, потом отметьте это в заявке.',
    '{uni} has offered you a place. Confirm it with the university itself, then mark it in the application.',
  ],
  offer_late: [
    "{uni} bergan o'rinni {day}gacha tasdiqlash kerak edi. Tasdiqlagan bo'lsangiz, arizada belgilang. Bo'lmasa, darhol universitetga yozing.",
    'Место в {uni} нужно было подтвердить до {day}. Если вы это сделали, отметьте в заявке. Если нет, срочно напишите в университет.',
    'The place at {uni} had to be confirmed by {day}. If you did it, mark it in the application. If not, write to the university at once.',
  ],
  wait_staff: ["{uni} arizasini tekshiryapmiz. Keyin uni o'zingiz topshirasiz, vaqti kelganda xabar beramiz.", 'Проверяем вашу заявку в {uni}. Потом вы подадите её сами, мы сообщим, когда придёт время.', 'We are checking your {uni} application. Then you submit it yourself, and we will tell you when it is time.'],
  wait_uni: ['{uni} javobi taxminan {day}da kutiladi. U sizga keladi: kelganda arizada belgilang.', 'Ответа {uni} ждут примерно {day}. Он придёт вам: когда получите, отметьте его в заявке.', 'An answer from {uni} is expected around {day}. It comes to you, so mark it in the application when it does.'],
  wait_uni_no_day: ["{uni} arizangizni ko'rib chiqyapti. Javob sizga keladi: kelganda arizada belgilang.", '{uni} рассматривает вашу заявку. Ответ придёт вам: когда получите, отметьте его в заявке.', '{uni} is reviewing your application. The answer comes to you, so mark it in the application when it does.'],
  wait_slow_text: ["{uni} arizasini {day}gacha tekshirishimiz kerak edi, lekin cho'zildi. Sababini so'rang yoki bizni kutmay, o'zingiz topshiring.", 'Мы должны были проверить заявку в {uni} до {day}, но не успели. Спросите нас о причине или подайте её сами, не дожидаясь нас.', 'We should have checked your {uni} application by {day}, but it is taking longer. Ask us why, or submit it yourself without waiting for us.'],
  wait_late: ['Emailingizni tekshiring', 'Проверьте почту', 'Check your email'],
  wait_late_text: ["{uni} javobi taxminan {day}da kutilgan edi. Hali kelmagan bo'lsa, qabul bo'limiga yozing.", 'Ответа {uni} ждали примерно {day}. Если он ещё не пришёл, напишите в приёмную комиссию.', 'The answer of {uni} was expected around {day}. If nothing has come yet, write to its admissions office.'],
});
