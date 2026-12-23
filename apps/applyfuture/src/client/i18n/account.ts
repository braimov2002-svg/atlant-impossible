import { addErrors } from './errors';
import { dict } from './index';

addErrors(dict({
  'required:password': ['Parolni yozing.', 'Введите пароль.', 'Enter your password.'],
  'required:code': ["O'rnatish kodini yozing.", 'Введите код установки.', 'Enter the set-up code.'],
  'required:consent': ['Davom etish uchun katakchani belgilang.', 'Поставьте галочку, чтобы продолжить.', 'Tick the box to go on.'],
}));

export const account = dict({
  // fields
  name: ['Ism va familiya', 'Имя и фамилия', 'First name and surname'],
  name_hint: ['Pasportdagidek, masalan Malika Karimova', 'Как в паспорте, например Malika Karimova', 'As in your passport, for example Malika Karimova'],
  name_hint_staff: ["Talabalar sizni shu ism bilan ko'radi", 'Под этим именем вас видят студенты', 'Students see you under this name'],
  email: ['Email', 'Электронная почта', 'Email'],
  password: ['Parol', 'Пароль', 'Password'],
  new_password: ['Yangi parol', 'Новый пароль', 'New password'],
  pass_rule: ['Kamida 8 ta belgi, faqat raqam emas', 'Не меньше 8 символов, не только цифры', 'At least 8 characters, not only digits'],
  pass_left: ['Yana {n} ta belgi', 'Ещё {n} {n:символ|символа|символов}', '{n} more {n:character|characters}'],
  pass_easy: ['Topish oson. Harf va raqamlarni aralashtiring', 'Легко угадать. Смешайте буквы и цифры', 'Easy to guess. Mix letters and digits'],
  pass_ok: ['Uzunligi yetarli', 'Достаточно длинный', 'Long enough'],
  consent: ["Shartlarga va shaxsiy ma'lumotlarim ishlatilishiga roziman.", 'Принимаю условия и соглашаюсь на обработку персональных данных.', 'I accept the terms and agree to the use of my personal data.'],
  minor: ["18 yoshga to'lmaganlar ota-onasi bilan o'qiydi.", 'Если вам нет 18, прочитайте с родителями.', 'If you are under 18, read them with a parent.'],
  consent_terms: ['Shartlar', 'Условия', 'Terms of use'],
  consent_privacy: ["Shaxsiy ma'lumotlar", 'Персональные данные', 'Personal data'],
  new_window: ['yangi oynada ochiladi', 'откроется в новом окне', 'opens in a new window'],
  then: ["Shundan keyin so'ragan sahifangiz ochiladi.", 'После этого откроется страница, которую вы выбрали.', 'The page you asked for opens right after.'],

  // Google
  google: ['Google orqali davom etish', 'Продолжить с Google', 'Continue with Google'],
  or: ['yoki email bilan', 'или с почтой и паролем', 'or with your email'],
  google_away: ['Brauzeringizda Google ochildi', 'Google открылся в вашем браузере', 'Google has opened in your browser'],
  google_away_text: ["Hisobingizni o'sha yerda tanlang. Keyin ApplyFuture o'zi davom etadi.", 'Выберите там свой аккаунт. Дальше ApplyFuture продолжит сам.', 'Choose your account there. ApplyFuture then goes on by itself.'],
  google_again: ['Brauzerni qayta ochish', 'Открыть браузер ещё раз', 'Open the browser again'],
  google_apart: ['Google yangi oynada ochiladi. Kirganingizdan keyin shu oynaga qayting.', 'Google откроется в новом окне. После входа вернитесь в это.', 'Google opens in a new window. Come back to this one when you are in.'],

  // signing up
  reg_title: ["Ro'yxatdan o'ting", 'Создайте аккаунт', 'Create your account'],
  reg_text: ['Ariza va hujjatlaringiz shu yerda turadi.', 'Здесь будут ваши заявки и документы.', 'Your applications and documents are kept here.'],
  reg_guest: ["Javoblaringiz yo'qolmaydi, ular profilingizga o'tadi.", 'Ваши ответы не пропадут: они перейдут в профиль.', 'Your answers are not lost: they go into your profile.'],
  reg_have: ['Hisobingiz bormi?', 'Уже есть аккаунт?', 'Already have an account?'],
  reg_taken: ['Shu email bilan kirish', 'Войти с этой почтой', 'Sign in with this email'],
  reg_mail: ['Emailingizni tasdiqlang: xatdagi tugmani bosing.', 'Подтвердите почту: нажмите кнопку в письме.', 'Confirm your email address: press the button in our email.'],

  // signing in
  in_title: ['Hisobingizga kiring', 'Войдите в аккаунт', 'Sign in to your account'],
  in_forgot: ['Parolni unutdingizmi?', 'Забыли пароль?', 'Forgot your password?'],
  in_none: ["Hisobingiz yo'qmi?", 'Нет аккаунта?', 'No account yet?'],
  in_setup: ['Ilova hali sozlanmagan', 'Приложение ещё не настроено', 'The app is not set up yet'],
  in_setup_text: ["Ilovani siz o'rnatgan bo'lsangiz, ishni shu yerdan boshlang.", 'Если приложение установили вы, начните отсюда.', 'If you installed the app, start here.'],
  in_setup_btn: ['Ilovani sozlash', 'Настроить приложение', 'Set up the app'],

  // the session has ended in the middle of typing
  again: ['Qayta kiring', 'Войдите ещё раз', 'Sign in again'],
  again_text: ['Hisobga qayta kirish kerak. Yozganlaringiz shu yerda turibdi: kirganingizdan keyin davom etasiz.', 'Нужно снова войти в аккаунт. Всё, что вы написали, на месте: войдите и продолжайте.', 'You need to sign in again. What you typed is still here: go on once you are in.'],
  again_password: ['{email} uchun parol', 'Пароль для {email}', 'Password for {email}'],

  // a forgotten password
  forgot_title: ['Parolni tiklang', 'Восстановите пароль', 'Reset your password'],
  forgot_text: ["Hisobingiz emailini yozing. Unga havola yuboramiz: uni ochib, yangi parol qo'yasiz.", 'Укажите почту вашего аккаунта. Мы пришлём ссылку, по ней вы зададите новый пароль.', 'Enter the email of your account. We will send a link where you choose a new password.'],
  forgot_btn: ['Havolani yuborish', 'Отправить ссылку', 'Send the link'],
  forgot_ask: ["Parolni xodimimiz tiklab beradi. Bizga yozing yoki qo'ng'iroq qiling va hisobingiz emailini ayting: yangi parol uchun havola beramiz.", 'Пароль поможет восстановить наш сотрудник. Напишите или позвоните нам и назовите почту аккаунта: мы дадим ссылку для нового пароля.', 'Our staff will help. Write or call and tell us the email of your account: we will give you a link for a new password.'],
  forgot_ask_none: ["Parolni xodimimiz tiklab beradi. Unga murojaat qiling va hisobingiz emailini ayting.", 'Пароль поможет восстановить наш сотрудник. Обратитесь к нему и назовите почту аккаунта.', 'Our staff will help. Contact them and tell them the email of your account.'],
  forgot_google: ["Google orqali ro'yxatdan o'tgan bo'lsangiz, parol kerak emas.", 'Если вы регистрировались через Google, пароль не нужен.', 'If you signed up with Google, you need no password.'],
  sent_title: ['Pochtangizni oching', 'Проверьте почту', 'Check your email'],
  sent_text: ["{email} bilan ochilgan hisob bo'lsa, xat bir necha daqiqada keladi. Undagi havola bir soat ishlaydi.", 'Если с адресом {email} есть аккаунт, письмо придёт через несколько минут. Ссылка в нём действует один час.', 'If there is an account with {email}, the email arrives in a few minutes. The link in it works for one hour.'],
  sent_spam: ["Xat ko'rinmasa, «Spam» papkasiga ham qarang.", 'Если письма не видно, загляните и в папку «Спам».', 'If you cannot see it, look in the spam folder too.'],
  sent_again: ['Yana yuborish', 'Отправить ещё раз', 'Send it again'],
  sent_done: ["So'rov yana yuborildi", 'Запрос отправлен ещё раз', 'Request sent again'],
  sent_none: ['Xat kelmadimi?', 'Письмо не пришло?', 'No email yet?'],
  sent_other: ['Boshqa email yozish', 'Другая почта', 'Use another email'],
  back_in: ['Kirish sahifasiga qaytish', 'Вернуться ко входу', 'Back to signing in'],

  // a link from a mail or from our staff
  reset_title: ["Yangi parol qo'ying", 'Задайте новый пароль', 'Choose a new password'],
  reset_text: ['{email} hisobi uchun. Saqlangach, u shu yerda ochiladi. Boshqa qurilmalarda qaytadan kirasiz.', 'Для аккаунта {email}. После сохранения вы сразу войдёте здесь. На других устройствах нужно будет войти заново.', 'For the account {email}. Once it is saved, you are signed in here. On other devices you will have to sign in again.'],
  reset_btn: ['Saqlash va kirish', 'Сохранить и войти', 'Save and sign in'],
  old_title: ['Havola endi ishlamaydi', 'Ссылка больше не работает', 'This link no longer works'],
  old_text: ["Bunday havola bir marta va faqat ma'lum vaqt ishlaydi. Yangisini so'rang.", 'Такая ссылка срабатывает один раз и действует недолго. Запросите новую.', 'A link like this works once and only for a short time. Ask for a new one.'],
  old_btn: ["Yangi havola so'rash", 'Запросить новую ссылку', 'Ask for a new link'],
  old_in: ["Siz hisobingizga kirgansiz. Parolni sozlamalarda almashtirsa bo'ladi.", 'Вы уже вошли в аккаунт. Пароль можно сменить в настройках.', 'You are signed in already. You can change your password in the settings.'],
  to_settings: ["Sozlamalarga o'tish", 'Перейти в настройки', 'Go to the settings'],
  verify_busy: ['Emailingiz tasdiqlanmoqda', 'Подтверждаем вашу почту', 'Confirming your email'],
  verify_title: ['Emailingiz tasdiqlandi', 'Ваша почта подтверждена', 'Your email is confirmed'],
  verify_text: ["Endi arizalaringiz haqidagi xabarlarni emailga ham yubora olamiz.", 'Теперь мы можем присылать новости о заявках и на почту.', 'We can now send news about your applications to it as well.'],
  verify_failed: ["Email tasdiqlanmadi", 'Почта не подтверждена', 'Your email is not confirmed'],
  verify_old: ["Emailni avval tasdiqlagan bo'lsangiz, hammasi joyida. Aks holda yangi xat so'rang.", 'Если вы уже подтверждали почту, всё в порядке. Если нет, запросите новое письмо.', 'If you confirmed your email before, all is well. If not, ask for a new one.'],
  verify_again: ['Yangi xat yuborish', 'Отправить новое письмо', 'Send a new email'],
  verify_sent: ['Xat {email} manziliga yuborildi. Undagi havola 24 soat ishlaydi.', 'Письмо отправлено на {email}. Ссылка в нём действует 24 часа.', 'The email was sent to {email}. The link in it works for 24 hours.'],

  // the first start
  setup_title: ['Ilovani sozlang', 'Настройте приложение', 'Set up the app'],
  setup_text: ["Birinchi hisob sizniki bo'ladi: siz administratorsiz.", 'Первый аккаунт будет вашим: вы станете администратором.', 'The first account is yours: you become the administrator.'],
  setup_code: ["O'rnatish kodi", 'Код установки', 'Set-up code'],
  setup_code_hint: ["Ilova serverga qo'yilganda berilgan kod (SETUP_CODE)", 'Код, заданный при установке на сервер (SETUP_CODE)', 'The code given when the app was put on the server (SETUP_CODE)'],
  setup_btn: ['Administrator hisobini ochish', 'Создать аккаунт администратора', 'Create the administrator account'],
  setup_next: ['Uch qadamda tayyor', 'Готово за три шага', 'Ready in three steps'],
  setup_1: ['Administrator hisobi', 'Аккаунт администратора', 'The administrator account'],
  setup_1_text: ['Shu sahifada', 'На этой странице', 'On this page'],
  setup_2: ["Aloqa ma'lumotlari", 'Контакты', 'Contact details'],
  setup_2_text: ['Telefon, Telegram, manzil: talabalar sizni shular orqali topadi', 'Телефон, Telegram, адрес: по ним вас найдут студенты', 'Phone, Telegram, address: this is how students reach you'],
  setup_3: ['Xodimlar', 'Сотрудники', 'Your colleagues'],
  setup_3_text: ["Ularni qo'shasiz, har biriga kirish havolasi beriladi", 'Вы добавите их, и каждый получит ссылку для входа', 'You add them, and each gets a link to sign in'],
  setup_over: ['Bu sahifa yopiq', 'Эта страница закрыта', 'This page is closed'],
  setup_over_text: ["Administrator hisobi bor bo'lsa, kiring. Hali yo'q bo'lsa, serverda o'rnatish kodi (SETUP_CODE) berilmagan.", 'Если аккаунт администратора есть, войдите. Если его ещё нет, на сервере не задан код установки (SETUP_CODE).', 'If there is an administrator account, sign in. If there is none yet, the server has no set-up code (SETUP_CODE).'],

  // back from the browser to the program
  desk_title: ['ApplyFuture ilovasiga qayting', 'Вернитесь в приложение ApplyFuture', 'Go back to the ApplyFuture app'],
  desk_text: ["Google orqali kirdingiz. Brauzer ApplyFuture ilovasini ochishga ruxsat so'rasa, rozi bo'ling.", 'Вы вошли через Google. Если браузер спросит, открыть ли ApplyFuture, согласитесь.', 'You are signed in with Google. If the browser asks whether to open ApplyFuture, say yes.'],
  desk_bad: ["Google orqali kirib bo'lmadi", 'Не удалось войти через Google', 'Signing in with Google did not work'],
  desk_btn: ['Ilovani ochish', 'Открыть приложение', 'Open the app'],
  desk_close: ["Ilova ochilgach, bu sahifani yopsangiz bo'ladi.", 'Когда приложение откроется, эту страницу можно закрыть.', 'Once the app is open, you can close this page.'],
  desk_late: ['Tugma ikki daqiqa ishlaydi. Kechiksangiz, ilovada Google tugmasini yana bosing.', 'Кнопка действует две минуты. Если не успели, нажмите в приложении кнопку Google ещё раз.', 'The button works for two minutes. If you are too late, press the Google button in the app again.'],
  desk_none: ['Kirishni ilovadan boshlang', 'Начните вход в приложении', 'Start in the app'],
  desk_none_text: ["Bu sahifa ApplyFuture ilovasiga Google orqali kirganda o'zi ochiladi. Ilovani ochib, Google tugmasini bosing.", 'Эта страница открывается сама, когда вы входите в приложение ApplyFuture через Google. Откройте приложение и нажмите кнопку Google.', 'This page opens by itself when you sign in to the ApplyFuture app with Google. Open the app and press the Google button.'],
  desk_here: ['Brauzerda davom etish', 'Продолжить в браузере', 'Go on in the browser'],

  // before the first use
  wel_title: ['Boshlashdan oldin', 'Прежде чем начать', 'Before you start'],
  wel_text: ["Ismingizni tekshiring, tilni tanlang va shartlarni o'qib chiqing.", 'Проверьте имя, выберите язык и прочитайте условия.', 'Check your name, choose a language and read the terms.'],
  wel_lang: ['Ilova tili', 'Язык приложения', 'Language of the app'],
  wel_lang_hint: ['Bildirishnomalar ham shu tilda keladi', 'На нём будут приходить и уведомления', 'Notifications come in it too'],
  wel_as: ['{email} bilan kirdingiz. Bu siz emasmisiz?', 'Вы вошли как {email}. Это не вы?', 'You are signed in as {email}. Not you?'],
  wel_no: ['Rozi emasmisiz?', 'Не согласны?', 'Do not agree?'],
  wel_delete: ["Hisobni o'chirish", 'Удалить аккаунт', 'Delete the account'],

  // our contacts
  call: ["Qo'ng'iroq qilish", 'Позвонить', 'Call us'],
  telegram: ['Telegramda yozish', 'Написать в Telegram', 'Write on Telegram'],
  letter: ['Xat yozish', 'Написать письмо', 'Send an email'],
});
