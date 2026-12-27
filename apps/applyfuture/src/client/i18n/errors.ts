import type { Lang } from '../../shared/names';
import { ApiError } from '../api';
import { dict, translator } from './index';

/** What the server's error codes mean for the person, and what to do about it (test/errors.test.ts checks that none is forgotten). */
export const errors = dict({
  network: ["Internetga ulanib bo'lmadi. Aloqani tekshirib, qayta urinib ko'ring.", 'Нет связи с интернетом. Проверьте соединение и повторите.', 'No connection. Check your internet and try again.'],
  server_error: ["Bizda nosozlik chiqdi. Birozdan keyin qayta urinib ko'ring.", 'У нас что-то сломалось. Повторите чуть позже.', 'Something went wrong on our side. Try again in a moment.'],
  quota: ["Bugun ilovadan juda ko'p foydalanildi. U ertalab soat 5 dan keyin yana ishlaydi.", 'Сегодня приложением пользовались слишком много. Оно снова заработает после 5 утра.', 'The app has been used more than it can take today. It works again after 5 in the morning.'],
  too_many: ["Juda ko'p urinish bo'ldi. Keyinroq qayta urinib ko'ring.", 'Слишком много попыток. Повторите позже.', 'Too many attempts. Try again later.'],
  other_account: ["Bu havola boshqa hisobniki. Hisobdan chiqing, xat kelgan email bilan kiring va havolani qayta oching.", 'Эта ссылка для другого аккаунта. Выйдите, войдите с той почтой, на которую пришло письмо, и откройте ссылку снова.', 'This link belongs to another account. Sign out, sign in with the email the letter came to and open the link again.'],
  not_found: ["Topilmadi: o'chirilgan yoki sizga ochiq emas.", 'Не найдено: удалено или недоступно вам.', 'Not found: it was removed or is not open to you.'],
  forbidden: ['Bu amal sizning hisobingizga ochiq emas.', 'Это действие недоступно вашему аккаунту.', 'Your account cannot do this.'],
  // read after signing in again, which lies over the page or takes its place
  unauthorized: ["Siz hisobdan chiqarilgan edingiz. Endi qayta urinib ko'ring.", 'Вход в аккаунт был прерван. Теперь попробуйте ещё раз.', 'You had been signed out. Now try again.'],
  consent: ["Davom etish uchun foydalanish shartlariga va shaxsiy ma'lumotlaringiz ishlatilishiga rozilik bering.", 'Чтобы продолжить, примите условия использования и согласитесь на обработку персональных данных.', 'To go on, accept the terms of use and agree to the use of your personal data.'],
  required: ["Bu joyni to'ldiring.", 'Заполните это поле.', 'Fill this in.'],
  invalid: ["Noto'g'ri yozilgan. Tekshirib, qayta kiriting.", 'Указано неверно. Проверьте и введите снова.', 'This is not right. Check it and try again.'],
  changed: ["Bu orada holat o'zgardi. Sahifa yangilandi, qaytadan ko'rib chiqing.", 'Тем временем всё изменилось. Страница обновлена, проверьте ещё раз.', 'Things changed in the meantime. The page is refreshed, please look again.'],
  bad_json: ["Yuborganingiz yetib kelmadi. Sahifani yangilab, qayta urinib ko'ring.", 'То, что вы отправили, не дошло. Обновите страницу и повторите.', 'What you sent did not arrive. Refresh the page and try again.'],
  bad_form: ["Fayl to'liq yetib kelmadi. Qayta yuklang.", 'Файл дошёл не полностью. Загрузите его снова.', 'The file did not arrive whole. Upload it again.'],
  file_gone: ["Fayl to'liq yetib kelmadi. Qayta yuklang.", 'Файл дошёл не полностью. Загрузите его снова.', 'The file did not arrive whole. Upload it again.'],

  // signing in
  'required:email': ['Email manzilingizni yozing.', 'Укажите адрес почты.', 'Enter your email address.'],
  'invalid:email': ["Email manzili noto'g'ri yozilgan. U bunday bo'ladi: ism@gmail.com.", 'Адрес почты указан неверно. Правильный выглядит так: name@gmail.com.', 'This is not an email address. It should look like name@gmail.com.'],
  'required:name': ['Ismni yozing.', 'Укажите имя.', 'Enter the name.'],
  password_common: ["Bu parolni topish oson. Harf va raqamlarni aralashtirib, boshqasini o'ylab toping.", 'Такой пароль легко угадать. Придумайте другой, из букв и цифр.', 'This password is easy to guess. Choose another one with letters and digits.'],
  password_short: ["Parol kamida 8 belgidan iborat bo'lsin.", 'Пароль должен быть не короче 8 символов.', 'The password needs at least 8 characters.'],
  email_taken: ["Bu email bilan hisob bor. Kirish sahifasidan kiring yoki parolni tiklang.", 'С этой почтой уже есть аккаунт. Войдите или восстановите пароль.', 'There is already an account with this email. Sign in or reset the password.'],
  no_cookies: ["Hisobingiz joyida, lekin brauzer kirganingizni eslab qolmadi. Uning sozlamalarida shu sayt uchun cookie fayllariga ruxsat bering va kiring.", 'С аккаунтом всё в порядке, но браузер не запомнил вход. Разрешите в его настройках файлы cookie для этого сайта и войдите.', 'Your account is fine, but this browser does not remember that you signed in. Allow cookies for this site in its settings, then sign in.'],
  bad_login: ["Email yoki parol noto'g'ri.", 'Неверная почта или пароль.', 'The email or the password is wrong.'],
  sign_in_again: ["Xavfsizlik uchun qaytadan kirish kerak. Hisobdan chiqing, Google orqali yana kiring va shu amalni takrorlang.", 'Для безопасности нужно войти заново. Выйдите, снова войдите через Google и повторите.', 'For safety you have to sign in again. Sign out, sign in through Google and repeat it.'],
  locked: ["Parol besh marta noto'g'ri kiritildi. 5 daqiqadan keyin qayta urinib ko'ring.", 'Пароль пять раз введён неверно. Повторите через 5 минут.', 'Five wrong passwords. Try again in 5 minutes.'],
  bad_current: ["Hozirgi parol noto'g'ri.", 'Текущий пароль неверен.', 'The current password is wrong.'],
  bad_confirm: ["Yozilgan manzil hisobingizdagi email bilan bir xil emas.", 'Введённый адрес не совпадает с почтой аккаунта.', 'This is not the email address of your account.'],
  link_expired: ["Bu havola eskirgan yoki ishlatib bo'lingan. Yangisini so'rang.", 'Ссылка устарела или уже использована. Запросите новую.', 'This link is too old or already used. Ask for a new one.'],
  google_denied: ["Google orqali kirish bekor qilindi. Qayta urinib ko'ring yoki parol bilan kiring.", 'Вход через Google отменён. Повторите или войдите с паролем.', 'Signing in with Google was cancelled. Try again or use a password.'],
  google_failed: ["Google orqali kirib bo'lmadi. Qayta urinib ko'ring yoki parol bilan kiring.", 'Не удалось войти через Google. Повторите или войдите с паролем.', 'Signing in with Google did not work. Try again or use a password.'],
  inactive: ["Bu hisob o'chirib qo'yilgan. Biz bilan bog'laning.", 'Этот аккаунт отключён. Свяжитесь с нами.', 'This account is switched off. Contact us.'],
  bad_code: ["O'rnatish kodi noto'g'ri.", 'Неверный код установки.', 'The set-up code is wrong.'],
  already_setup: ["Administrator allaqachon bor. Kirish sahifasidan kiring.", 'Администратор уже есть. Войдите на странице входа.', 'There is already an administrator. Sign in instead.'],
  setup_off: ["Serverda o'rnatish kodi berilmagan (SETUP_CODE).", 'На сервере не задан код установки (SETUP_CODE).', 'The server has no set-up code (SETUP_CODE).'],

  // papers
  file_big: ["Fayl juda katta: 10 MB gacha bo'lishi mumkin.", 'Файл слишком большой: можно до 10 МБ.', 'The file is too large: 10 MB at most.'],
  file_type: ['Faqat PDF, JPG, PNG yoki WEBP fayl yuklanadi.', 'Можно загрузить только PDF, JPG, PNG или WEBP.', 'Only PDF, JPG, PNG and WEBP files can be uploaded.'],
  file_empty: ["Fayl bo'sh ekan. Boshqasini tanlang.", 'Файл пустой. Выберите другой.', 'The file is empty. Choose another one.'],
  'required:file': ['Faylni tanlang.', 'Выберите файл.', 'Choose a file.'],
  'required:lang': ['Tarjima tilini tanlang.', 'Выберите язык перевода.', 'Choose the language of the translation.'],
  'required:expires_on': ['Hujjatda yozilgan muddatni kiriting.', 'Укажите срок, который написан в документе.', 'Enter the last day written on the document.'],
  doc_over: ["Bu hujjatning muddati o'tgan. Amaldagisini yuklang.", 'Срок этого документа прошёл. Загрузите действующий.', 'This document is no longer valid. Upload one that is.'],
  full: ["Ilovada joy tugadi. Bizga qo'ng'iroq qiling yoki Telegramda yozing.", 'В приложении закончилось место. Позвоните нам или напишите в Telegram.', 'The app has run out of room. Please call us or write to us on Telegram.'],
  no_room: ["Hujjatlar ombori to'lgan. «Xabarlar» bo'limida bizga yozing, joy ochib beramiz.", 'Хранилище документов заполнено. Напишите нам в разделе «Сообщения», мы освободим место.', 'The document storage is full. Write to us in Messages and we will make room.'],
  device_full: ["Bu qurilmada joy yetmadi. Joy bo'shatib, qayta urinib ko'ring.", 'На этом устройстве не хватило места. Освободите место и попробуйте снова.', 'There is not enough room on this device. Free some and try again.'],
  device_closed: ["Bu brauzer faylni saqlay olmaydi. Ro'yxatdan o'tgach, uni «Hujjatlar» sahifasida yuklang.", 'Этот браузер не может сохранить файл. После регистрации загрузите его на странице «Документы».', 'This browser cannot keep the file. After signing up, upload it on the Documents page.'],
  device_lost: ["Bu fayl qurilmada topilmadi. Uni o'chirib, qaytadan qo'shing.", 'Этот файл не нашёлся на устройстве. Удалите его и добавьте заново.', 'This file is no longer on the device. Delete it and add it again.'],
  storage_full: ["Hujjatlar uchun joy tugadi. Keraksizlarini o'chirib, qayta yuklang.", 'Место для документов закончилось. Удалите лишние и загрузите снова.', 'There is no more room for documents. Delete the ones you do not need and try again.'],
  day_full: ["Bu internet manzilidan bugun juda ko'p ma'lumot yuborildi. Mobil internet orqali urinib ko'ring yoki ertaga davom eting.", 'С этого интернет-адреса сегодня отправлено слишком много данных. Попробуйте через мобильный интернет или продолжите завтра.', 'Too much was sent from this connection today. Try mobile internet or go on tomorrow.'],
  storage_off: ["Hujjat saqlash hali yoqilmagan. Biz bilan bog'laning.", 'Хранение документов ещё не включено. Свяжитесь с нами.', 'Storing documents is not switched on yet. Contact us.'],
  storage_key: ["Faylni ochib bo'lmadi: sozlamamizda xato bor. Biz bilan bog'laning.", 'Файл не открывается из-за ошибки в наших настройках. Свяжитесь с нами.', 'The file cannot be opened because of a mistake in our settings. Contact us.'],
  too_many_files: ["Bir xatga ko'pi bilan 5 ta fayl biriktiriladi.", 'К письму можно приложить не более 5 файлов.', 'A letter can have 5 files at most.'],
  doc_used: ["Bu hujjat ariza bilan yuborilgan, uni o'chirib bo'lmaydi. Yangisiga almashtirish mumkin.", 'Документ отправлен с заявкой, удалить его нельзя. Можно заменить новым.', 'This document was sent with an application and cannot be deleted. You can replace it with a new one.'],
  doc_judged: ["Bu hujjatni hamkasbingiz hozirgina tekshirdi. Yangi holatini ko'ring.", 'Коллега только что проверил этот документ. Посмотрите его новое состояние.', 'A colleague has just checked this document. Look at how it stands now.'],
  doc_replaced: ["Bu hujjat o'rniga yangisi yuklangan. Yangisini oching.", 'Вместо этого документа загружен новый. Откройте его.', 'A newer version of this document was uploaded. Open that one.'],

  // applications
  blocked: ["Ariza hali tayyor emas: nima yetishmayotgani sahifada ko'rsatilgan.", 'Заявка ещё не готова: на странице указано, чего не хватает.', 'The application is not ready yet: the page shows what is missing.'],
  duplicate: ['Bu dasturga arizangiz bor.', 'У вас уже есть заявка на эту программу.', 'You already have an application for this programme.'],
  too_many_drafts: ["Boshlangan arizalar juda ko'p. «Arizalar» bo'limida keraksizlarini o'chiring.", 'Слишком много начатых заявок. Удалите лишние в разделе «Заявки».', 'You have too many unfinished applications. Delete the ones you do not need in Applications.'],
  offer_over: ["Universitet bergan muddat o'tib ketdi. O'rin hali saqlanganini bilish uchun «Xabarlar» bo'limida bizga yozing.", 'Срок, который дал университет, прошёл. Напишите нам в разделе «Сообщения», мы узнаем, сохранилось ли место.', 'The time the university gave has passed. Write to us in Messages and we will find out whether the place is still yours.'],
  we_send: ["Bu universitetga arizani biz topshiramiz va javobini ham biz yozib qo'yamiz. Javob sizga kelgan bo'lsa, «Xabarlar» bo'limida bizga yozing.", 'В этот университет заявку передаём мы и сами отмечаем его ответы. Если ответ пришёл вам, напишите нам в разделе «Сообщения».', 'We hand the application over to this university and write down its answers. If an answer came to you, write to us in Messages.'],
  you_send: ["Ariza universitetda. So'ralgan narsani universitetga o'zingiz yuboring va buni shu yerda belgilang.", 'Заявка уже в университете. Отправьте ему то, что он попросил, сами и отметьте это здесь.', 'The university already has the application. Send it what it asked for yourself, then mark that here.'],
  not_sent: ['Avval arizani topshirganingizni belgilang.', 'Сначала отметьте, что вы подали заявку.', 'First mark that you have submitted the application.'],
  app_over: ["Bu ariza yopilgan, unga yangi holat belgilab bo'lmaydi.", 'Эта заявка закрыта, новый статус ей не поставить.', 'This application is closed and cannot be marked any more.'],
  'required:asked': ["Universitet nima so'raganini yozing.", 'Напишите, что попросил университет.', 'Write what the university has asked for.'],
  'invalid:day': ["Arizani topshirgan kuningizni tanlang: bugun yoki undan oldin, ko'pi bilan bir yil avval.", 'Укажите день, когда вы подали заявку: сегодня или раньше, но не больше года назад.', 'Choose the day you submitted it: today or earlier, but not more than a year ago.'],
  'invalid:term': ['Bu qabul yopilgan. Boshqasini tanlang.', 'Этот набор закрыт. Выберите другой.', 'This intake is closed. Choose another one.'],
  too_many_requests: ["Javob kutayotgan so'rovlaringiz 10 taga yetdi. Javobini kuting yoki keraksizini olib tashlang.", 'У вас уже 10 запросов без ответа. Дождитесь ответа или отзовите лишние.', 'You have 10 requests waiting for an answer. Wait for them or take one back.'],

  // our staff
  'required:note': ["Izoh yozing: talaba sababini bilishi kerak.", 'Напишите комментарий: студент должен знать причину.', 'Write a note: the student has to know why.'],
  'required:reason': ["Sababini yozing: talaba nimani tuzatishni bilishi kerak.", 'Напишите причину: студент должен знать, что исправить.', 'Write the reason: the student has to know what to fix.'],
  'required:interview_at': ['Suhbat kuni va vaqtini kiriting.', 'Укажите день и время собеседования.', 'Enter the day and time of the interview.'],
  'required:answer': ['Javob yozing.', 'Напишите ответ.', 'Write an answer.'],
  'required:body': ['Xabar matnini yozing.', 'Напишите текст сообщения.', 'Write the message.'],
  has_manager: ['Bu talabaga boshqa xodim biriktirilgan.', 'Этого студента уже ведёт другой сотрудник.', 'Another colleague already looks after this student.'],
  has_data: ["Bu odamning o'z arizasi yoki hujjatlari bor: u talaba bo'lib qoladi. Xodim hisobi uchun boshqa email yozing.", 'У этого человека есть свои заявки или документы: он остаётся студентом. Для аккаунта сотрудника укажите другую почту.', 'This person has applications or documents of their own and stays a student. Use another email for their staff account.'],
  last_admin: ["Bu yagona administrator. Avval boshqasini tayinlang.", 'Это единственный администратор. Сначала назначьте другого.', 'This is the only administrator. Appoint another one first.'],
  mail_off: ["Email yuborish hali yoqilmagan. Avval pochtani ulang.", 'Отправка почты ещё не включена. Сначала подключите почту.', 'Sending email is not switched on yet. Connect the mail first.'],
  mail_failed: ["Xat yuborilmadi. Birozdan keyin qayta urinib ko'ring.", 'Письмо не отправилось. Повторите чуть позже.', 'The email could not be sent. Try again in a moment.'],
  mail_refused: ["Pochta xizmati rad etdi. Manzilni tekshiring va kodni qaytadan nusxalang. O'z domeningiz bo'lsa, u tasdiqlangan bo'lishi kerak.", 'Почтовая служба отказала. Проверьте адрес и скопируйте код ещё раз. Если у вас свой домен, он должен быть подтверждён.', 'The mail service refused. Check the address and copy the code again. If you have a domain of your own, it must be verified.'],
  'invalid:hours': ["Kamida bitta ish kunini belgilang; ish vaqtining oxiri boshidan keyin bo'lsin.", 'Отметьте хотя бы один рабочий день; конец рабочего времени должен быть позже начала.', 'Choose at least one working day; the hours must end after they begin.'],
  'invalid:gmail_password': ["Bu ilova paroli emas: uni Google beradi va u 16 ta harfdan iborat. Gmail'ga kiradigan parolingizni yozmang.", 'Это не пароль приложения: его выдаёт Google, и в нём 16 букв. Не вводите пароль, с которым входите в Gmail.', 'This is not an app password: Google gives it, and it has 16 letters. Do not enter the password you sign in to Gmail with.'],
  'invalid:mail_key': ["Resend kaliti «re_» bilan boshlanadi. Uni boshidan oxirigacha nusxalang.", 'Ключ Resend начинается с «re_». Скопируйте его целиком.', 'A Resend key starts with "re_". Copy all of it.'],
  'invalid:google_id': ["Client ID «.apps.googleusercontent.com» bilan tugaydi. Uni boshidan oxirigacha nusxalang.", 'Client ID заканчивается на «.apps.googleusercontent.com». Скопируйте его целиком.', 'The client ID ends with ".apps.googleusercontent.com". Copy all of it.'],
  google_client: ["Google bu ikki qiymatni tanimadi. Ikkalasini qaytadan nusxalab qo'ying.", 'Google не узнал эти два значения. Скопируйте оба ещё раз.', 'Google does not know these two values. Copy both again.'],
  google_callback: ["Google'da qaytish manzili boshqacha yozilgan. Shu sahifadagi manzilni nusxalab, «Authorized redirect URIs» ro'yxatiga qo'shing.", 'В Google указан другой адрес возврата. Скопируйте адрес с этой страницы и добавьте его в список «Authorized redirect URIs».', 'Google has another return address. Copy the one on this page and add it to "Authorized redirect URIs".'],
  slug_taken: ['Bu qisqa nom boshqa universitetda bor. Boshqasini tanlang.', 'Такое короткое имя уже занято другим университетом. Выберите другое.', 'Another university has this short name. Choose another one.'],
  in_use: ["Bu universitetga arizalar bor, uni o'chirib bo'lmaydi. Ro'yxatdan yashirish mumkin.", 'По этому университету есть заявки, удалить его нельзя. Можно скрыть его из списка.', 'There are applications to this university, so it cannot be deleted. You can hide it.'],

  // the catalog's desk
  invalid_fact: ["Yozilgan qiymatlarda xato bor. Belgilangan joylarni tuzating.", 'В значениях есть ошибки. Исправьте отмеченные места.', 'Some values are not right. Correct the marked ones.'],
  fixed_field: ["Bu maydonni o'zgartirib bo'lmaydi: arizalar va havolalar unga bog'langan.", 'Это поле изменить нельзя: от него зависят заявки и ссылки.', 'This field cannot be changed: applications and links depend on it.'],
  not_ready: ["E'lon qilish uchun hali kerakli ma'lumot tasdiqlanmagan. Nima yetishmasligi sahifada yozilgan.", 'Для публикации ещё не всё подтверждено. Чего не хватает, указано на странице.', 'Not everything needed for publishing is confirmed yet. The page says what is missing.'],
  not_opened: ["Avval rasmiy sahifani shu yerdan oching va solishtiring, keyin tasdiqlang.", 'Сначала откройте отсюда официальную страницу и сверьте, потом подтверждайте.', 'Open the official page from here and compare first, then confirm.'],
  code_taken: ["Bu universitetda shunday kodli dastur bor. Boshqa kod yozing.", 'У этого университета уже есть программа с таким кодом. Укажите другой.', 'This institution already has a programme with this code. Choose another one.'],
  source_twice: ["Bu sahifa ro'yxatda bor.", 'Эта страница уже есть в списке.', 'This page is already on the list.'],
  source_in_use: ["Bu sahifaga tayangan ma'lumotlar bor. Avval ularni boshqa manbaga o'tkazing yoki o'chiring.", 'На эту страницу опираются данные. Сначала перенесите их на другой источник или удалите.', 'Some facts rest on this page. Move them to another source or delete them first.'],
  country_twice: ["Bu davlat ro'yxatda bor.", 'Эта страна уже есть в списке.', 'This country is already on the list.'],
  'invalid:source_id': ["Manbani tanlang: ma'lumot qaysi sahifadan olingan.", 'Выберите источник: с какой страницы взяты данные.', 'Choose the source: which page the fact is from.'],
  'invalid:facts': ["Belgilanganlar topilmadi. Sahifani yangilab, qaytadan belgilang.", 'Отмеченное не найдено. Обновите страницу и отметьте снова.', 'The marked facts were not found. Refresh the page and mark them again.'],
  'invalid:country': ['Davlatni tanlang.', 'Выберите страну.', 'Choose a country.'],
  'invalid:code': ["Davlat kodi ikki katta harfdan iborat, masalan KR.", 'Код страны состоит из двух заглавных букв, например KR.', 'A country code is two capital letters, such as KR.'],
  'invalid:zone': ["Vaqt mintaqasi bunday yoziladi: Asia/Seoul.", 'Часовой пояс пишется так: Asia/Seoul.', 'A time zone is written like this: Asia/Seoul.'],
  'invalid:currency': ['Valyutani tanlang.', 'Выберите валюту.', 'Choose a currency.'],
  'invalid:list_count': ["Rasmiy ro'yxatdagi muassasalar sonini butun son bilan yozing.", 'Укажите число заведений в реестре целым числом.', 'Enter the number of institutions on the official list as a whole number.'],
  'invalid:list_url': ["Rasmiy ro'yxat havolasi https:// bilan boshlanadi.", 'Ссылка на официальный реестр начинается с https://.', 'The link to the official list begins with https://.'],
  'required:text': ['Nima xato ekanini yozing.', 'Напишите, что неверно.', 'Write what is wrong.'],
});

const table: Record<string, readonly [string, string, string]> = errors;

/** Pages add the texts of their own codes: addErrors({ email_taken: [...] }) through dict(). */
export function addErrors(more: Record<string, readonly [string, string, string]>) {
  Object.assign(table, more);
}

/** A sentence for any error. Codes like 'required:email' first look for their own text. */
export function errorText(err: unknown, lang: Lang): string {
  const code = err instanceof ApiError ? err.code : 'server_error';
  const t = translator<typeof table>(lang, table);
  const key = Object.hasOwn(table, code) ? code : Object.hasOwn(table, code.split(':')[0]) ? code.split(':')[0] : 'server_error';
  return t(key);
}
