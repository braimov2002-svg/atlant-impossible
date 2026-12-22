import type { Section } from '../sections';
import { dict } from './index';

/** Every field of the profile by its path, as the server's `missing` and `problems` name them. */
export const fields = dict({
  'person.surname': ['Familiya', 'Фамилия', 'Surname'],
  'person.given': ['Ism', 'Имя', 'Given name'],
  'person.native_name': ["Ism, familiya va otangizning ismi o'z tilingizda", 'ФИО на родном языке', 'Full name in your own language'],
  'person.birth_date': ["Tug'ilgan sana", 'Дата рождения', 'Date of birth'],
  'person.gender': ['Jins', 'Пол', 'Gender'],
  'person.birth_place': ["Tug'ilgan joy", 'Место рождения', 'Place of birth'],
  'person.passport_no': ['Pasport raqami', 'Номер паспорта', 'Passport number'],
  'person.passport_issued': ['Pasport berilgan sana', 'Дата выдачи паспорта', 'Passport issued on'],
  'person.passport_expires': ['Pasport muddati', 'Срок действия паспорта', 'Passport expires on'],
  'person.phone': ['Telefon', 'Телефон', 'Phone'],
  'person.telegram': ['Telegram', 'Telegram', 'Telegram'],
  'person.region': ['Viloyat', 'Область', 'Region'],
  'person.address': ['Yashash manzili', 'Адрес проживания', 'Home address'],
  'family.father_name': ['Otangizning ismi', 'Имя отца', "Father's name"],
  'family.father_job': ['Otangizning ishi', 'Работа отца', "Father's job"],
  'family.father_phone': ['Otangizning telefoni', 'Телефон отца', "Father's phone"],
  'family.mother_name': ['Onangizning ismi', 'Имя матери', "Mother's name"],
  'family.mother_job': ['Onangizning ishi', 'Работа матери', "Mother's job"],
  'family.mother_phone': ['Onangizning telefoni', 'Телефон матери', "Mother's phone"],
  'family.sponsor': ["O'qish pulini kim to'laydi", 'Кто оплачивает учёбу', 'Who pays for the studies'],
  'school.name': ['Maktab, litsey yoki kollej', 'Школа, лицей или колледж', 'School, lyceum or college'],
  'school.city': ['Shahar yoki tuman', 'Город или район', 'City or district'],
  'school.end_year': ['Tugatgan yil', 'Год окончания', 'Year of finishing'],
  'school.years': ["Necha yil o'qigan", 'Сколько лет учёбы', 'Years of schooling'],
  'school.finished': ['Tugatganmi', 'Окончена ли', 'Finished'],
  'school.grade': ["Attestatdagi o'rtacha baho", 'Средний балл аттестата', 'Average grade at school'],
  'school.scale': ['Baholash tizimi', 'Система оценок', 'Grade scale'],
  'uni.name': ['Universitet', 'Университет', 'University'],
  'uni.degree': ['Daraja', 'Степень', 'Degree'],
  'uni.major': ['Mutaxassislik', 'Специальность', 'Major'],
  'uni.end_year': ['Universitetni tugatgan yil', 'Год окончания университета', 'Year of graduation'],
  'uni.finished': ['Tugatganmi', 'Окончен ли', 'Finished'],
  'uni.grade': ["Universitetdagi o'rtacha baho", 'Средний балл в университете', 'Average grade at university'],
  'uni.scale': ['Baholash tizimi', 'Система оценок', 'Grade scale'],
  certs: ['Til sertifikati', 'Языковой сертификат', 'Language certificate'],
  no_certs: ["Hali sertifikat yo'q", 'Сертификата пока нет', 'No certificate yet'],
  'goals.level': ["Qaysi darajada o'qimoqchi", 'Уровень обучения', 'Level of study'],
  'goals.countries': ['Davlatlar', 'Страны', 'Countries'],
  'goals.fields': ["Yo'nalishlar", 'Направления', 'Fields of study'],
  'goals.teach': ["Qaysi tilda o'qimoqchi", 'Язык обучения', 'Language of study'],
  'goals.budget': ["Bir yillik o'qish uchun byudjet", 'Бюджет на год учёбы', 'Budget for a year of tuition'],
  'goals.term': ['Qachondan boshlab', 'Желаемое начало', 'Wanted start'],
});
export type FieldPath = keyof typeof fields;

export const sections = dict({
  goals: ['Maqsad', 'Цель', 'Goal'],
  study: ["Ta'lim", 'Образование', 'Education'],
  certs: ['Sertifikatlar', 'Сертификаты', 'Certificates'],
  person: ["Shaxsiy ma'lumotlar", 'Личные данные', 'Personal details'],
  family: ['Oila', 'Семья', 'Family'],
} satisfies Record<Section, readonly [string, string, string]>);

/** profileProblems() codes in words. */
export const problems = dict({
  latin: ['Pasportdagidek, lotin harflari bilan yozing.', 'Пишите латиницей, как в паспорте.', 'Use Latin letters, as in your passport.'],
  passport: ["Ikki harf va yetti raqam bo'ladi, masalan AA1234567.", 'Две буквы и семь цифр, например AA1234567.', 'Two letters and seven digits, for example AA1234567.'],
  birth: ["Tug'ilgan yilni tekshiring.", 'Проверьте год рождения.', 'Check the year of birth.'],
  phone: ["Raqam noto'g'ri. U bunday yoziladi: +998 90 123 45 67.", 'Номер указан неверно. Правильно так: +998 90 123 45 67.', 'This number is not right. It should look like +998 90 123 45 67.'],
  grade: ["Bu baho tanlangan tizimga to'g'ri kelmaydi.", 'Такой оценки нет в выбранной системе.', 'This grade is outside the chosen scale.'],
  score: ["Bu testda bunday ball bo'lmaydi.", 'В этом тесте такого балла нет.', 'This test has no such score.'],
  toefl: ["Bu yangi shkaladagi ball (1–6). Natijangizda uning yonida turgan 120 ballik natijani yozing.", 'Это балл по новой шкале (1–6). Впишите балл из 120: в вашем результате он указан рядом.', 'This is the new scale (1–6). Enter the score out of 120 that stands next to it on your report.'],
  future: ["Sana hali kelmagan.", 'Эта дата ещё не наступила.', 'This date is in the future.'],
  year: ['Yilni tekshiring.', 'Проверьте год.', 'Check the year.'],
  expired: ["Bu pasportning muddati tugagan. Yangisini oling va uning sanasini yozing.", 'Срок этого паспорта истёк. Получите новый и укажите его срок.', 'This passport has expired. Get a new one and enter its date.'],
  order: ["Muddat berilgan sanadan keyin bo'lishi kerak.", 'Срок должен быть позже даты выдачи.', 'It must expire after it was issued.'],
});
