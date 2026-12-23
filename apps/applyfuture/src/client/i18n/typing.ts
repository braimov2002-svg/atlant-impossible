import { dict } from './index';

/** What goes into a university's form, line by line, and the papers as one ZIP. The student and our staff read the same words, so nobody is «you» in the names of the lines. */
export const typing = dict({
  typing: ["Ariza uchun ma'lumotlar", 'Данные для заявки', 'Details for the form'],
  typing_text: ["Bossangiz, nusxa olinadi. Nusxa olinganlari belgilanib turadi.", 'Нажмите, чтобы скопировать. Скопированное останется отмеченным.', 'Press to copy. What you have copied stays ticked.'],
  copy_all: ['Hammasini nusxalash', 'Скопировать всё', 'Copy everything'],
  not_filled: ['yozilmagan', 'не указано', 'not filled in'],
  zip: ['Hammasini yuklab olish', 'Скачать все', 'Download all'],
  zip_busy: ['{total} tadan {n}-hujjat', 'Документ {n} из {total}', 'Document {n} of {total}'],
  zip_failed: ["«{doc}» yuklab olinmadi. Qayta urinib ko'ring.", 'Не удалось скачать «{doc}». Попробуйте ещё раз.', 'Could not download “{doc}”. Try again.'],

  g_person: ["Shaxsiy ma'lumotlar", 'Личные данные', 'Personal details'],
  g_passport: ['Pasport', 'Паспорт', 'Passport'],
  g_reach: ["Bog'lanish", 'Контакты', 'Contacts'],
  g_study: ["Ta'lim", 'Образование', 'Education'],
  g_certs: ['Sertifikatlar', 'Сертификаты', 'Certificates'],
  g_family: ['Ota-ona', 'Родители', 'Parents'],
  g_place: ['Ariza qayerga', 'Куда подаётся заявка', 'Where the application goes'],

  // lines that the profile does not have, or calls after the one who fills it in
  'person.native_name': ["To'liq ism o'z tilida", 'ФИО на родном языке', 'Full name in the native language'],
  'family.father_name': ['Otaning ismi', 'Имя отца', "Father's name"],
  'family.father_job': ['Otaning ishi', 'Работа отца', "Father's job"],
  'family.father_phone': ['Otaning telefoni', 'Телефон отца', "Father's phone"],
  'family.mother_name': ['Onaning ismi', 'Имя матери', "Mother's name"],
  'family.mother_job': ['Onaning ishi', 'Работа матери', "Mother's job"],
  'family.mother_phone': ['Onaning telefoni', 'Телефон матери', "Mother's phone"],
  'to.email': ['Email', 'Email', 'Email'],
  'to.inbox': ['Email, xatlar ilovaga tushadi', 'Email, письма придут в приложение', 'Email, letters arrive in the app'],
  'to.uni': ['Universitet', 'Университет', 'University'],
  'to.program': ['Dastur', 'Программа', 'Programme'],
  'to.major': ["Yo'nalish", 'Направление', 'Major'],
  'to.term': ["O'qish boshlanishi", 'Начало учёбы', 'Start of studies'],
  cert_date: ['{test}, topshirilgan sana', '{test}, дата сдачи', '{test}, test date'],
  cert_number: ['{test}, raqami', '{test}, номер', '{test}, number'],
});
