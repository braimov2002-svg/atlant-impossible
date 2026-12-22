import { dict } from './index';

/** Getting the app on a phone or a computer. The words of the systems themselves stand in pages/install.tsx. */
export const installing = dict({
  // --- this device
  windows: ['Windows uchun dastur', 'Программа для Windows', 'The app for Windows'],
  mac: ['Mac uchun dastur', 'Программа для Mac', 'The app for Mac'],
  program_text: ["Alohida oynada ochiladi va ochiq turganida bildirishnomalarni ko'rsatadi.", 'Открывается в отдельном окне и, пока открыта, показывает уведомления.', 'It has its own window and shows notifications while it is open.'],
  needs: ["{system} yoki yangirog'i kerak. Fayl taxminan {size}.", 'Для {system} и новее. Файл около {size}.', 'For {system} or newer. The file is about {size}.'],
  warns: ['{system} ogohlantiradi, bu kutilgan holat: nima qilish quyida yozilgan.', '{system} покажет предупреждение, это ожидаемо. Что делать, написано ниже.', '{system} will show a warning. That is expected, and what to do is written below.'],
  android: ['Android uchun ilova', 'Приложение для Android', 'The app for Android'],
  this: ['Shu qurilma uchun ilova', 'Приложение для этого устройства', 'The app for this device'],
  offer_text: ["Brauzer uni o'zi o'rnatadi. So'raganda rozi bo'ling.", 'Браузер установит его сам. Когда он спросит, согласитесь.', 'The browser installs it for you. Say yes when it asks.'],
  do_install: ["O'rnatish", 'Установить', 'Install'],
  from_menu: ["Brauzer menyusidan o'rnating", 'Установите из меню браузера', "Install it from the browser's menu"],
  from_menu_text: ["Google Play'dan qidirmang: Android'da ilova shu saytning o'zidan o'rnatiladi.", 'В Google Play искать не нужно: на Android приложение ставится прямо с этого сайта.', 'No need to look in Google Play: on Android the app comes straight from this site.'],
  from_safari: ["Safari'dan bosh ekranga qo'shing", 'Добавьте из Safari на экран «Домой»', 'Add it to your home screen from Safari'],
  from_safari_text: ["App Store'dan qidirmang: iPhone va iPad'da ilova shu saytning o'zidan o'rnatiladi.", 'В App Store искать не нужно: на iPhone и iPad приложение ставится прямо с этого сайта.', 'No need to look in the App Store: on iPhone and iPad the app comes straight from this site.'],
  other: ["Bu yerda brauzerning o'zi yetadi", 'Здесь достаточно браузера', 'The browser is all you need here'],
  other_text: ["Bu qurilma uchun alohida ilova yo'q, lekin saytda hamma narsa bor.", 'Отдельного приложения для этого устройства нет, но на сайте есть всё то же самое.', 'There is no separate app for this device, but the site has everything.'],
  home: ["Bosh sahifaga o'tish", 'Перейти на главную', 'Go to the home page'],

  // --- opened in the wrong browser
  first_chrome: ["Avval sahifani Chrome'da oching", 'Сначала откройте страницу в Chrome', 'First open this page in Chrome'],
  first_chrome_text: ["Siz uni boshqa ilova ichida ochgansiz, u yerdan o'rnatib bo'lmaydi. Havolani nusxalab, Chrome'ga qo'ying.", 'Вы открыли её внутри другого приложения, оттуда установить нельзя. Скопируйте ссылку и вставьте её в Chrome.', 'You opened it inside another app, and installing does not work there. Copy the link and paste it into Chrome.'],
  first_safari: ["Avval sahifani Safari'da oching", 'Сначала откройте страницу в Safari', 'First open this page in Safari'],
  first_safari_text: ["Ilovani bosh ekranga o'sha yerdan qo'shasiz. Havolani nusxalab, Safari'ga qo'ying.", 'Оттуда вы добавите приложение на экран «Домой». Скопируйте ссылку и вставьте её в Safari.', 'From there you add the app to your home screen. Copy the link and paste it into Safari.'],
  copy_link: ['Havolani nusxalash', 'Скопировать ссылку', 'Copy the link'],

  // --- installed already
  done: ["Ilova o'rnatildi", 'Приложение установлено', 'The app is installed'],
  done_text: ['Endi uni shu belgidan oching.', 'Теперь открывайте его с этого значка.', 'From now on, open it from this icon.'],
  here: ["Ilova o'rnatilgan", 'Приложение уже установлено', 'You have the app'],
  here_text: ['Siz uni hozir ishlatyapsiz.', 'Вы сейчас в нём.', 'You are using it right now.'],
  here_program: ["Dastur o'rnatilgan", 'Программа уже установлена', 'You have the app'],
  here_program_text: ['Sizda {v}, bu eng yangi versiya.', 'У вас {v}, это самая новая версия.', 'Yours is {v}, the newest version.'],
  newer: ['Dasturning yangisi chiqdi', 'Вышла новая версия программы', 'There is a newer version'],
  newer_text: ["Sizda {v}, yangisi {next}. Ustiga o'rnatsangiz, hisobingiz va hujjatlaringiz joyida qoladi.", 'У вас {v}, новая версия {next}. Установите её поверх старой: аккаунт и документы останутся на месте.', 'Yours is {v}, the new one is {next}. Install it over the old one: your account and papers stay where they are.'],
  newer_get: ['Yangisini yuklab olish', 'Скачать новую версию', 'Download the new version'],

  // --- step by step
  how: ["Qanday o'rnatiladi", 'Как установить', 'How to install it'],
  or: ['yoki', 'или', 'or'],
  get_file: ['Faylni yuklab oling', 'Скачайте файл', 'Download the file'],
  get_file_text: ["Brauzer faylni saqlashni so'rasa, rozi bo'ling:", 'Если браузер спросит, сохранить ли файл, согласитесь:', 'If the browser asks whether to keep the file, say yes:'],
  open_file: ['Yuklangan faylni oching', 'Откройте скачанный файл', 'Open the file you downloaded'],
  get_open: ['Faylni yuklab oling va oching', 'Скачайте файл и откройте его', 'Download the file and open it'],
  open_file_text: ["U brauzerning yuklanmalar ro'yxatida turadi:", 'Он лежит в загрузках браузера:', "It is in the browser's downloads:"],
  blue: ["Ko'k oynada ikkita tugmani bosing", 'В синем окне нажмите две кнопки', 'Press two buttons in the blue window'],
  blue_text: ['Ikkinchisi birinchisini bosgach chiqadi:', 'Вторая появится, когда нажмёте первую:', 'The second appears once you press the first:'],
  starts: ["Dastur o'rnatiladi va o'zi ochiladi", 'Программа установится и откроется сама', 'The app installs and opens by itself'],
  starts_text: ['Keyin uni ish stolidagi shu belgidan ochasiz.', 'Потом открывайте её с этого значка на рабочем столе.', 'After that, open it from this icon on your desktop.'],

  drag: ['Belgini papkaga torting', 'Перетащите значок в папку', 'Drag the icon into the folder'],
  drag_text: ['Ochilgan oynada dastur belgisini yonidagi papkaga torting:', 'В открывшемся окне перетащите значок программы в папку рядом:', "In the window that opens, drag the app's icon into the folder beside it:"],
  replace_text: ["Avval eski dasturdan chiqing (\u2318Q). Yangisining belgisini yonidagi papkaga torting va almashtirishga rozi bo'ling:", 'Сначала выйдите из старой программы (\u2318Q). Перетащите значок новой в папку рядом и согласитесь на замену:', "First quit the old app (\u2318Q). Drag the new one's icon into the folder beside it and agree to replace it:"],
  try: ['Dasturni oching', 'Откройте программу', 'Open the app'],
  try_text: ["macOS uni hali ochmaydi. Savatga tashlamang, ogohlantirishni shu tugma bilan yoping:", 'macOS пока не откроет её. Не отправляйте программу в Корзину, закройте предупреждение этой кнопкой:', 'macOS will not open it yet. Do not move it to the Trash, close the warning with this button:'],
  allow_mac: ['Sozlamalarda ruxsat bering', 'Разрешите в настройках', 'Allow it in the settings'],
  allow_mac_text: ["Shu bo'limlarga kiring, sahifaning oxiriga tushing va oxirgi tugmani bosing:", 'Откройте эти разделы, прокрутите страницу вниз и нажмите последнюю кнопку:', 'Open these sections, scroll to the bottom of the page and press the last button:'],
  opens: ['Endi dastur ochiladi', 'Теперь программа откроется', 'Now the app opens'],
  opens_text: ["macOS yana bir marta so'raydi: rozi bo'ling, parol kerak bo'lsa, kompyuteringiz parolini yozing. Bu faqat birinchi marta bo'ladi.", 'macOS спросит ещё раз: согласитесь и, если нужен пароль, введите пароль от компьютера. Так только в первый раз.', "macOS asks once more: say yes and, if it wants a password, enter your computer's. This happens only the first time."],

  menu: ['Brauzer menyusini oching', 'Откройте меню браузера', "Open the browser's menu"],
  menu_where: ["U uchta nuqta bo'lib turadi, Chrome'da yuqorida o'ngda:", 'Это три точки, в Chrome они справа вверху:', 'It is the three dots, at the top right in Chrome:'],
  add: ["Bosh ekranga qo'shing", 'Добавьте на главный экран', 'Add it to the home screen'],
  add_text: ["Ro'yxatdan shuni tanlang:", 'Выберите в списке:', 'Choose this in the list:'],
  agree: ['Tasdiqlang', 'Подтвердите', 'Confirm'],
  icon: ['Ilovani shu belgidan oching', 'Открывайте приложение с этого значка', 'Open the app from this icon'],

  file_way: ["Brauzerdan o'rnatib bo'lmasa", 'Если из браузера не получается', 'If the browser cannot install it'],
  file_text: ["Brauzer ogohlantirsa, rozi bo'ling:", 'Если браузер предупредит, согласитесь:', 'If the browser warns you, say yes:'],
  allow: ["Faylni oching va o'rnatishga ruxsat bering", 'Откройте файл и разрешите установку', 'Open the file and allow the installation'],
  allow_text: ["Telefon so'rasa, shularni bosing:", 'Если телефон спросит, нажмите:', 'If the phone asks, press:'],
  finish: ["Orqaga qaytib, o'rnating", 'Вернитесь назад и установите', 'Go back and install'],
  finish_text: ["Play Protect ilovani tekshirishni taklif qilsa, rozi bo'ling.", 'Если Play Защита предложит проверить приложение, согласитесь.', 'If Play Protect offers to scan the app, say yes.'],

  share: ['Ulashish tugmasini bosing', 'Нажмите «Поделиться»', 'Press the Share button'],
  share_text: ["iPhone'da u pastda, iPad'da yuqorida. Ko'rinmasa, avval uchta nuqtani bosing:", 'На iPhone кнопка внизу, на iPad вверху. Если её не видно, сначала нажмите три точки:', 'It is at the bottom on an iPhone, at the top on an iPad. If you do not see it, press the three dots first:'],
  add_ios_text: ["Ro'yxatni pastga suring va shuni tanlang:", 'Прокрутите список вниз и выберите:', 'Scroll down the list and choose:'],
  push: ["Bildirishnomalar faqat shu belgidan ochilgan ilovaga keladi. iOS 16.4 yoki yangirog'i kerak.", 'Уведомления приходят только в приложение, открытое с этого значка. Нужна iOS 16.4 или новее.', 'Notifications only come to the app opened from this icon. It takes iOS 16.4 or newer.'],

  // --- why the system warns
  why: ['Nega ogohlantirish chiqadi?', 'Почему система предупреждает?', 'Why does the system warn you?'],
  why_text: [
    "Dastur pullik sertifikat bilan imzolanmagan, shuning uchun {system} uni tanimaydi va ehtiyot bo'lishni so'raydi. Dasturning o'zi shu saytni alohida oynada ochadi va bildirishnomalarini ko'rsatadi. Faqat shu sahifadan yuklab oling.",
    'Программа не подписана платным сертификатом, поэтому {system} её не узнаёт и просит быть осторожнее. Сама программа открывает этот сайт в отдельном окне и показывает его уведомления. Скачивайте её только с этой страницы.',
    'The app is not signed with a paid certificate, so {system} does not recognise it and asks you to be careful. The app itself opens this site in a window of its own and shows its notifications. Download it only from this page.',
  ],
  no_file: ["Faylsiz ham bo'ladi", 'Можно и без файла', 'It works without a file too'],
  no_file_text: ["Brauzeringiz saytni o'zi o'rnata oladi, ogohlantirish chiqmaydi.", 'Ваш браузер может установить сайт сам, без предупреждений.', 'Your browser can install the site itself, without a warning.'],
  from_browser: ["Brauzerdan o'rnatish", 'Установить из браузера', 'Install from the browser'],

  // --- the other devices
  others: ['Boshqa qurilmalar', 'Другие устройства', 'Other devices'],
  row_windows: ['Windows kompyuter', 'Компьютер с Windows', 'Windows computer'],
  row_mac: ['Mac kompyuter', 'Компьютер Mac', 'Mac'],
  row_android: ['Android telefon yoki planshet', 'Телефон или планшет на Android', 'Android phone or tablet'],
  row_iphone: ['iPhone yoki iPad', 'iPhone или iPad', 'iPhone or iPad'],
  there: ["O'sha qurilmada shu manzilni oching:", 'Откройте на том устройстве этот адрес:', 'Open this address on that device:'],

  // --- the code for a phone
  phone: ["Telefoningizga ham o'rnating", 'Установите и на телефон', 'Get it on your phone too'],
  phone_text: ["Kamerani kodga tuting: shu sahifa telefoningizda ochiladi va ilovani qanday o'rnatishni aytadi.", 'Наведите камеру на код: эта страница откроется на телефоне и подскажет, как установить приложение.', 'Point the camera at the code: this page opens on your phone and tells you how to install the app.'],
  code: ['{url} sahifasining QR-kodi', 'QR-код страницы {url}', 'QR code of {url}'],
});
