import type { Lang } from '../../shared/names';
import { ApiError } from '../api';
import { dict, translator } from './index';

/** What the server's error codes mean for the person, and what to do about it. */
export const errors = dict({
  network: ["Internetga ulanib bo'lmadi. Aloqani tekshirib, qayta urinib ko'ring.", 'Нет связи с интернетом. Проверьте соединение и повторите.', 'No connection. Check your internet and try again.'],
  server_error: ["Serverda xatolik yuz berdi. Bir ozdan keyin qayta urinib ko'ring.", 'На сервере произошла ошибка. Повторите чуть позже.', 'Something went wrong on the server. Try again in a moment.'],
  too_many: ["Juda ko'p urinish bo'ldi. Bir necha daqiqadan keyin qayta urinib ko'ring.", 'Слишком много попыток. Повторите через несколько минут.', 'Too many attempts. Try again in a few minutes.'],
  not_found: ["Topilmadi: o'chirilgan yoki sizga ochiq emas.", 'Не найдено: удалено или недоступно вам.', 'Not found: it was removed or is not open to you.'],
  forbidden: ["Bu amal uchun huquqingiz yo'q.", 'У вас нет права на это действие.', 'You are not allowed to do this.'],
  unauthorized: ['Seans tugadi. Qaytadan kiring.', 'Сеанс завершён. Войдите снова.', 'Your session has ended. Sign in again.'],
  required: ["Bu joyni to'ldiring.", 'Заполните это поле.', 'Fill this in.'],
  invalid: ["Noto'g'ri yozilgan. Tekshirib, qayta kiriting.", 'Указано неверно. Проверьте и введите снова.', 'This is not right. Check it and try again.'],
  changed: ["Bu orada holat o'zgardi. Sahifa yangilandi, qaytadan ko'rib chiqing.", 'Тем временем всё изменилось. Страница обновлена, проверьте ещё раз.', 'Things changed in the meantime. The page is refreshed, please look again.'],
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
