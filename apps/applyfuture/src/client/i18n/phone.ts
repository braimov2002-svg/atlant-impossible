import { dict } from './index';

/** Only in the app for iPhone and Android (phone-app.tsx). */
export const phoneApp = dict({
  opening: ['Fayl ochilmoqda…', 'Открываем файл…', 'Opening the file…'],
  saved: ['Saqlandi', 'Сохранено', 'Saved'],
  no_reader: ["Telefoningizda bunday faylni ochadigan ilova yo'q.", 'На телефоне нет приложения, которое открывает такие файлы.', 'There is no app on this phone that opens files like this.'],
  renew: ['Ilovani yangilang', 'Обновите приложение', 'Update the app'],
  renew_text: ["Bu versiya endi ishlamaydi. Yangisini o'rnatsangiz, hisobingiz va hujjatlaringiz joyida qoladi.", 'Эта версия больше не работает. Установите новую: аккаунт и документы останутся на месте.', 'This version no longer works. Install the new one: your account and documents stay where they are.'],
  renew_do: ['Yangisini olish', 'Получить новую версию', 'Get the new version'],
});
