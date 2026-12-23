import type { Step } from '../answers/steps';
import type { Question } from '../../shared/profile';
import { dict } from './index';

/** The questionnaire, and the same questions in the profile. */
export const answers = dict({
  title: ['Javoblaringiz', 'Ваши ответы', 'Your answers'],
  lead: [
    "Beshta qisqa bosqich. Bilmaganingizni o'tkazib yuboring: javobni istalgan payt qo'shish mumkin.",
    'Пять коротких шагов. Чего не знаете, пропускайте: ответ можно добавить в любой момент.',
    'Five short steps. Skip what you do not know: you can add an answer at any time.',
  ],
  steps: ['Bosqichlar', 'Шаги', 'Steps'],
  step_n: ['{n}-bosqich, jami {all} ta', 'Шаг {n} из {all}', 'Step {n} of {all}'],
  step_done: ['javob berilgan', 'заполнен', 'answered'],
  next_step: ['Keyingisi: {name}', 'Дальше: {name}', 'Next: {name}'],
  see: ["Qayerga topshirishni ko'rish", 'Посмотреть, куда можно подать', 'See where you can apply'],
  see_short: ['Natijalar', 'Результаты', 'See results'],
  see_countries: ["Davlatlarni ko'rish", 'Посмотреть страны', 'See the countries'],
  countries_short: ['Davlatlar', 'Страны', 'Countries'],
  to_study: ['Natijalarga qaytish', 'Вернуться к результатам', 'Back to the results'],
  to_place: ['Universitetga qaytish', 'Вернуться к университету', 'Back to the university'],
  to_program: ['Dasturga qaytish', 'Вернуться к программе', 'Back to the programme'],
  to_app: ['Arizaga qaytish', 'Вернуться к заявке', 'Back to the application'],
  to_before: ['Oldingi sahifaga qaytish', 'Вернуться на прежнюю страницу', 'Back to the page before'],
  back_short: ['Qaytish', 'Вернуться', 'Go back'],

  // keeping
  by_itself: ["Javoblar o'zi saqlanadi", 'Ответы сохраняются сами', 'Answers are saved as you go'],
  by_itself_here: ["Javoblar shu qurilmada o'zi saqlanadi", 'Ответы сами сохраняются на этом устройстве', 'Answers are saved on this device as you go'],
  saved_here: ['Shu qurilmada saqlandi', 'Сохранено на этом устройстве', 'Saved on this device'],
  not_here: [
    "Brauzeringiz javoblarni saqlamayapti: sahifa yopilsa, ular yo'qoladi. Saqlab qolish uchun hisob oching.",
    'Ваш браузер не сохраняет ответы: когда страница закроется, они пропадут. Чтобы они остались, зарегистрируйтесь.',
    'Your browser is not keeping these answers: they are gone when you close the page. Create an account to keep them.',
  ],

  // the numbers beside the questions
  tally: ['Hozirgi natija', 'Результат сейчас', 'Your results so far'],
  tally_sr: ['Hozir topshirish mumkin: {a}. Shart bilan mumkin: {b}. Bir qadam qoldi: {c}.', 'Можно подавать сейчас: {a}. Можно с условием: {b}. Остался шаг: {c}.', 'You can apply now: {a}. Possible with a condition: {b}. A step away: {c}.'],
  tally_moves: ["Dasturlar soni. Har bir javob bilan o'zgaradi.", 'Число программ. Меняется с каждым ответом.', 'Numbers of programmes. They change with every answer.'],
  tally_blank: ["Hozircha {n} ta dasturning hammasi javoblaringizni kutyapti.", 'Пока все программы ({n}) ждут ваших ответов.', 'So far all {n} programmes are waiting for your answers.'],
  tally_no: ["Yana {n} tasiga hozircha topshirib bo'lmaydi.", 'Ещё на {n} подать заявку пока не получится.', '{n} more {n:is|are} not possible for now.'],
  tally_none: ["Hamma xohishingizga birdan mos keladigan dastur yo'q. Natijalar sahifasida qaysi biri xalaqit berayotgani yozilgan.", 'Нет программы, которая отвечала бы сразу всем пожеланиям. На странице результатов видно, какое из них мешает.', 'No programme matches all your wishes at once. The results page shows which one stands in the way.'],
  tally_failed: ['Natija yuklanmadi', 'Результат не загрузился', 'The numbers did not load'],
  tally_failed_text: ['Javoblaringiz joyida.', 'Ваши ответы на месте.', 'Your answers are safe.'],
  empty: ["Tekshirilgan universitet hali yo'q", 'Проверенных университетов пока нет', 'No checked universities yet'],
  empty_text: [
    "Har bir talab universitetning rasmiy sahifasi bilan solishtirilmoqda. Birinchi universitetlar qo'shilishi bilan natijangiz shu yerda chiqadi.",
    'Каждое требование сверяется с официальной страницей университета. Как только появятся первые университеты, здесь будет ваш результат.',
    'Every requirement is being compared with the official page of the university. Your results appear here with the first universities.',
  ],
  none_there: ["U yerda tekshirilgan universitet hali yo'q", 'Проверенных университетов там пока нет', 'No checked universities there yet'],
  none_there_text: [
    "Tanlaganingiz: {names}. Natijani hozir ko'rish uchun boshqa davlatni ham qo'shing. U yerdagi universitetlar tekshirilgach, shu yerda chiqadi.",
    'Вы выбрали: {names}. Чтобы увидеть результат сейчас, добавьте ещё одну страну. Когда университеты там будут проверены, они появятся здесь.',
    'You chose: {names}. Add another country to see results now. Once universities there have been checked, they appear here.',
  ],

  // answers for every question
  dunno: ['Bilmayman', 'Не знаю', "I don't know"],
  dunno_yet: ['Hali bilmayman', 'Пока не знаю', "I don't know yet"],
  any: ["Farqi yo'q", 'Неважно', "I don't mind"],
  why_n: ["Buni {n} ta dastur so'raydi.", 'Об этом {n:спрашивает|спрашивают|спрашивают} {n} {n:программа|программы|программ}.', '{n} {n:programme asks|programmes ask} for this.'],

  // 1. you and your studies
  q_citizenship: ['Qaysi davlat fuqarosisiz?', 'Какое у вас гражданство?', 'What is your citizenship?'],
  citizenship_hint: ["Qaysi qabul qoidalari sizga tegishli ekani shunga bog'liq.", 'От этого зависит, какие правила приёма на вас распространяются.', 'It decides which admission rules apply to you.'],
  other_country: ['Boshqa davlat', 'Другая страна', 'Another country'],
  which_country: ['Qaysi davlat?', 'Какая страна?', 'Which country?'],
  q_parents: ['Ota-onangizning ikkalasi ham siz bilan bir davlat fuqarosimi?', 'Оба ваших родителя граждане той же страны, что и вы?', 'Are both of your parents citizens of the same country as you?'],
  parents_why: [
    "Ayrim universitetlar chet ellik talabalar qabulida ota-onaning fuqaroligiga ham qaraydi.",
    'Некоторые университеты при приёме иностранцев смотрят и на гражданство родителей.',
    'For foreign students some universities also look at the citizenship of the parents.',
  ],
  q_birth: ["Qachon tug'ilgansiz?", 'Когда вы родились?', 'When were you born?'],
  birth_why: ["Ayrim dasturlarda yosh chegarasi bor.", 'У некоторых программ есть ограничение по возрасту.', 'Some programmes have an age limit.'],
  q_education: ["Qayerda o'qiyapsiz yoki oxirgi marta qayerda o'qigansiz?", 'Где вы учитесь или учились в последний раз?', 'Where do you study, or where did you study last?'],
  education_hint: ["O'qishni tashlab ketgan bo'lsangiz, undan oldin tugatgan joyingizni tanlang.", 'Если учёбу пришлось бросить, выберите то, что окончили до неё.', 'If you left without finishing, choose what you finished before it.'],
  k_school: ['Maktab', 'Школа', 'School'],
  k_lyceum: ['Akademik litsey', 'Академический лицей', 'Academic lyceum'],
  k_college: ['Kollej yoki texnikum', 'Колледж или техникум', 'Vocational college'],
  k_extern: ['Eksternat, uyda yoki onlayn', 'Экстернат, дома или онлайн', 'External, home or online schooling'],
  k_bachelor: ['Universitet, bakalavriat', 'Университет, бакалавриат', "University, bachelor's"],
  k_master: ['Universitet, magistratura', 'Университет, магистратура', "University, master's"],
  q_finished: ["O'qishni tugatganmisiz?", 'Вы уже окончили учёбу?', 'Have you finished there?'],
  finished: ['Ha, tugatganman', 'Да, уже есть диплом или аттестат', 'Yes, I have finished'],
  studying: ["Yo'q, hali o'qiyapman", 'Нет, ещё учусь', 'No, I am still studying'],
  q_before: ["Universitetgacha qayerda o'qigansiz?", 'Где вы учились до университета?', 'Where did you study before university?'],
  q_years: ["Maktabda jami necha yil o'qiladi yoki o'qilgan?", 'Сколько всего лет учёбы в школе?', 'How many years of school in total?'],
  years_hint: ["O'zbekistonda odatda 11 yil. Ayrim dasturlar 12 yil so'raydi.", 'В Узбекистане обычно 11 лет. Некоторые программы просят 12.', 'Usually 11 in Uzbekistan. Some programmes ask for 12.'],
  year_done: ['Qaysi yili tugatgansiz?', 'В каком году вы окончили?', 'Which year did you finish?'],
  year_will: ['Qaysi yili tugatasiz?', 'В каком году вы окончите?', 'Which year will you finish?'],
  year_any: ['Qaysi yili tugatgansiz yoki tugatasiz?', 'В каком году вы окончили или окончите?', 'Which year did you finish, or will you finish?'],
  q_grade: ["O'rtacha bahoyingiz qancha?", 'Какой у вас средний балл?', 'What is your average mark?'],
  grade_hint: ["Hujjatingizdagi tizimda yozing: o'girib o'tirish shart emas.", 'Пишите в той системе, что в вашем документе: переводить не нужно.', 'Use the scale on your own documents: there is no need to convert it.'],

  // 2. what you want
  q_level: ["Qaysi darajada o'qimoqchisiz?", 'На каком уровне хотите учиться?', 'What level do you want to study at?'],
  level_hint: [
    'Maktabdan keyin bakalavriatga, universitetdan keyin magistraturaga topshiriladi.',
    'После школы поступают в бакалавриат, после университета в магистратуру.',
    "After school you apply for a bachelor's, after university for a master's.",
  ],
  level_none: ["Ro'yxatimizda hozircha bu darajada dastur yo'q.", 'В нашем списке пока нет программ этого уровня.', 'Our list has no programmes at this level yet.'],
  q_fields: ['Qaysi sohalar sizga qiziq?', 'Какие направления вам интересны?', 'Which fields interest you?'],
  fields_hint: ['Bir nechtasini tanlash mumkin.', 'Можно выбрать несколько.', 'Choose as many as you like.'],
  more_fields: ['Boshqa sohalar', 'Другие направления', 'Other fields'],
  q_countries: ["Qaysi davlatlarda o'qimoqchisiz?", 'В каких странах хотите учиться?', 'Which countries would you like to study in?'],
  soon: ['tez orada', 'скоро', 'coming soon'],
  soon_countries: ['Tez orada ochiladigan {n} ta davlat', 'Скоро {n:откроется|откроются|откроются} ещё {n} {n:страна|страны|стран}', '{n} more {n:country|countries}, coming soon'],
  soon_hint: [
    "Tez orada ochiladigan davlatni ham tanlashingiz mumkin: universitetlari tekshirilgach, natijalaringizga qo'shiladi.",
    'Страну, которая откроется скоро, тоже можно выбрать: когда её университеты будут проверены, они появятся в ваших результатах.',
    'You can choose a country that is coming soon too: its universities join your results once they have been checked.',
  ],
  q_term: ['Qachon boshlamoqchisiz?', 'Когда хотите начать?', 'When do you want to start?'],
  more_terms: ['Keyingi muddatlar', 'Более поздние сроки', 'Later starts'],
  q_teach: ["Qaysi tilda o'qimoqchisiz?", 'На каком языке хотите учиться?', 'Which language do you want to study in?'],
  more_langs: ['Boshqa tillar', 'Другие языки', 'Other languages'],

  // 3. languages
  q_certs: ['Qanday sertifikatlaringiz bor?', 'Какие у вас есть сертификаты?', 'Which certificates do you have?'],
  certs_hint: [
    "IELTS, TOPIK, SAT yoki boshqa imtihon. Muddatini o'zimiz hisoblaymiz.",
    'IELTS, TOPIK, SAT или другой экзамен. Срок действия мы посчитаем сами.',
    'IELTS, TOPIK, SAT or another exam. We work out how long it is valid.',
  ],
  q_levels: ['Tillarni qanchalik bilasiz?', 'Насколько хорошо вы знаете языки?', 'How well do you know these languages?'],
  levels_note: [
    "Bu sizning o'z bahoyingiz. U ball yoki sertifikat o'rnini bosmaydi, faqat nimadan boshlashni ko'rsatadi.",
    'Это ваша собственная оценка. Балл или сертификат она не заменяет, а только подсказывает, с чего начать.',
    'This is your own estimate. It is never used as a score or a certificate; it only shows us where you could start.',
  ],
  lv_0: ['Umuman bilmayman', 'Совсем не знаю', 'Not at all'],
  lv_1: ["A1, ayrim so'zlar", 'A1, отдельные слова', 'A1, a few words'],
  lv_2: ['A2, oddiy gaplar', 'A2, простые фразы', 'A2, simple phrases'],
  lv_3: ['B1, kundalik mavzular', 'B1, повседневные темы', 'B1, everyday topics'],
  lv_4: ['B2, erkin suhbat', 'B2, свободная беседа', 'B2, fluent conversation'],
  lv_5: ["C1, murakkab mavzular", 'C1, сложные темы', 'C1, demanding topics'],
  lv_6: ['C2, ona tilidek', 'C2, почти как родной', 'C2, almost like a native speaker'],
  not_said: ['Aytilmagan', 'Не указано', 'Not said'],
  add_lang: ["Til qo'shish", 'Добавить язык', 'Add a language'],
  q_interview: ['Qaysi tilda suhbatga tayyorsiz?', 'На каком языке вы готовы пройти собеседование?', 'In which language are you ready for an interview?'],
  interview_hint: [
    "Ayrim universitetlar sertifikat o'rniga suhbat o'tkazadi.",
    'Некоторые университеты вместо сертификата проводят собеседование.',
    'Instead of a certificate some universities hold an interview.',
  ],
  interview_none: ['Hozircha hech qaysi tilda', 'Пока ни на каком', 'Not in any language yet'],
  q_studied: ["Oldingi o'qishingiz qaysi tilda bo'lgan?", 'На каком языке вы учились раньше?', 'Which language were your earlier studies in?'],
  studied_hint: [
    "Ingliz tilida o'qiganlardan ayrim dasturlar sertifikat o'rniga o'quv yurtining xatini qabul qiladi.",
    'Тем, кто учился на английском, некоторые программы вместо сертификата засчитывают письмо из учебного заведения.',
    'If you studied in English, some programmes accept a letter from your school instead of a certificate.',
  ],
  other_lang: ['Boshqa til', 'Другой язык', 'Another language'],
  which_lang: ['Qaysi til?', 'Какой язык?', 'Which language?'],

  // 4. money
  q_budget: ["O'qish uchun yiliga qancha to'lay olasiz?", 'Сколько вы можете платить за учёбу в год?', 'How much can you pay for tuition a year?'],
  budget_hint: ["Yashash xarajati bunga kirmaydi.", 'Расходы на жизнь сюда не входят.', 'Living costs are not part of it.'],
  budget_uzs: ["{usd}\u00a0$ {day} kursi bo'yicha {sum}\u00a0so'm atrofida.", '{usd}\u00a0$ по курсу на\u00a0{day} это около {sum}\u00a0сумов.', '${usd} is about {sum} soums at the rate of {day}.'],
  q_grant: ['Grant kerakmi?', 'Нужен ли вам грант?', 'Do you need a grant?'],
  grant_must: ["Ha, grantsiz o'qiy olmayman", 'Да, без гранта учиться не смогу', "Yes, I can't study without one"],
  grant_nice: ["Bo'lsa yaxshi, lekin shart emas", 'Желательно, но не обязательно', 'It would help, but I can do without'],
  grant_no: ["Yo'q", 'Нет', 'No'],
  grant_hint: ["Endi natijalarda faqat granti bor dasturlar ko'rinadi.", 'Теперь в результатах только программы с грантом.', 'Your results now show only programmes with a grant.'],
  q_savings: ["Bank hisobida qancha pul ko'rsata olasiz?", 'Какую сумму вы можете показать на банковском счёте?', 'How much money can you show in a bank account?'],
  savings_why: [
    "Ayrim universitetlar hisobda ma'lum summa borligi haqida bank ma'lumotnomasini so'raydi.",
    'Некоторые университеты просят банковскую справку о том, что на счёте есть определённая сумма.',
    'Some universities ask for a bank certificate showing that a certain sum is in the account.',
  ],

  // 5. papers and experience
  q_ready: ['Qaysi hujjatlaringiz tayyor?', 'Какие документы у вас готовы?', 'Which documents do you have ready?'],
  ready_hint: ["Hozir qo'lingizda borini belgilang.", 'Отметьте то, что уже есть на руках.', 'Tick what you have in hand now.'],
  ready_none: ['Hali hech qaysisi', 'Пока ничего', 'None of them yet'],
  q_work: ['Ish tajribangiz bormi?', 'Есть ли у вас опыт работы?', 'Do you have work experience?'],
  work_hint: ["Hujjat bilan tasdiqlay oladigan to'liq yillar.", 'Полные годы, которые можно подтвердить документом.', 'Full years that you can prove with a document.'],
  work_none: ["Yo'q yoki bir yildan kam", 'Нет или меньше года', 'No, or less than a year'],
  q_gap: ["O'qishda tanaffus bo'lganmi?", 'Был ли у вас перерыв в учёбе?', 'Have you had a break in your studies?'],
  gap_hint: ["O'qishni tugatganingizdan beri o'tgan yillarni hisoblang.", 'Считайте годы, прошедшие после окончания учёбы.', 'Count the years since you finished studying.'],
  gap_none: ["Yo'q", 'Нет', 'No'],
  more_years: ["Ko'proq", 'Больше', 'More'],
  how_many: ['Necha yil?', 'Сколько лет?', 'How many years?'],

  // the end
  still: ["Yana shularga javob bersangiz, natija aniqroq bo'ladi:", 'Результат станет точнее, если ответить ещё и на это:', 'Your results would be more exact with these answers:'],
  still_n: ['{n} ta dastur uchun', 'для {n} {n:программы|программ|программ}', 'for {n} {n:programme|programmes}'],
  keep: ["Javoblaringiz yo'qolib qolmasin", 'Чтобы ответы не потерялись', 'Keep your answers'],
  keep_text: [
    "Hozir ular faqat shu qurilmada. Ro'yxatdan o'tsangiz, telefonda ham, kompyuterda ham ko'rinadi.",
    'Сейчас они есть только на этом устройстве. После регистрации они будут и в телефоне, и на компьютере.',
    'Right now they are only on this device. With an account you have them on your phone and on your computer.',
  ],
  forget: ["Javoblarni o'chirish", 'Удалить ответы', 'Delete the answers'],
  forget_ask: ["Javoblaringiz shu qurilmadan o'chirilsinmi?", 'Удалить ваши ответы с этого устройства?', 'Delete your answers from this device?'],
  forgotten: ["Javoblar o'chirildi", 'Ответы удалены', 'The answers are deleted'],

  // our staff
  staff_title: ['Anketa', 'Анкета', 'Questionnaire'],
  staff: ['Bu savollar talabalar uchun', 'Эти вопросы для студентов', 'These questions are for students'],
  staff_text: [
    "Xodimlarning o'z javoblari bo'lmaydi. Talabaning javoblari uning sahifasida turadi.",
    'У сотрудников своих ответов нет. Ответы студента стоят на его странице.',
    "Staff have no answers of their own. A student's answers are on the student's page.",
  ],
  to_students: ["Talabalar ro'yxatini ochish", 'Открыть список студентов', 'Open the list of students'],
  to_programmes: ["Dasturlarni ko'rish", 'Посмотреть программы', 'See the programmes'],
});

/** The steps: in full above the questions, in short on the way between them. */
export const steps = dict({
  you: ["Siz va o'qishingiz", 'Вы и ваша учёба', 'You and your studies'],
  goals: ['Nimani xohlaysiz', 'Чего вы хотите', 'What you want'],
  languages: ['Tillar', 'Языки', 'Languages'],
  money: ['Pul', 'Деньги', 'Money'],
  papers: ['Hujjatlar va tajriba', 'Документы и опыт', 'Documents and experience'],
} satisfies Record<Step, readonly [string, string, string]>);
export const steps_short = dict({
  you: ['Siz', 'Вы', 'You'],
  goals: ['Maqsad', 'Цель', 'Goal'],
  languages: ['Tillar', 'Языки', 'Languages'],
  money: ['Pul', 'Деньги', 'Money'],
  papers: ['Hujjatlar', 'Документы', 'Documents'],
} satisfies Record<Step, readonly [string, string, string]>);

/** What a question is about, for the list of those still open. */
export const asked = dict({
  citizenship: ['Fuqarolik', 'Гражданство', 'Citizenship'],
  parents: ['Ota-onangizning fuqaroligi', 'Гражданство родителей', "Your parents' citizenship"],
  birth: ["Tug'ilgan sana", 'Дата рождения', 'Date of birth'],
  education: ["Qayerda o'qiganingiz", 'Где вы учились', 'Where you studied'],
  end_year: ["O'qishni tugatish yili", 'Год окончания учёбы', 'The year you finish'],
  grade: ["O'rtacha baho", 'Средний балл', 'Average mark'],
  level: ["O'qish darajasi", 'Уровень обучения', 'Level of study'],
  fields: ['Sohalar', 'Направления', 'Fields'],
  countries: ['Davlatlar', 'Страны', 'Countries'],
  term: ["O'qishni boshlash vaqti", 'Когда начать учёбу', 'When to start'],
  certs: ['Sertifikatlar', 'Сертификаты', 'Certificates'],
  levels: ['Tillarni bilish darajasi', 'Уровень языков', 'How well you know languages'],
  interview: ['Suhbatga tayyorlik', 'Готовность к собеседованию', 'Ready for an interview'],
  studied_in: ["Oldingi o'qish tili", 'Язык прежней учёбы', 'Language of earlier studies'],
  budget: ['Yillik byudjet', 'Бюджет на год', 'Yearly budget'],
  grant: ['Grant', 'Грант', 'Grant'],
  savings: ["Bank hisobidagi pul", 'Деньги на счёте', 'Money in a bank account'],
  ready: ['Tayyor hujjatlar', 'Готовые документы', 'Documents that are ready'],
  work: ['Ish tajribasi', 'Опыт работы', 'Work experience'],
  gap: ["O'qishdagi tanaffus", 'Перерыв в учёбе', 'Break in studies'],
} satisfies Record<Question, readonly [string, string, string]>);
