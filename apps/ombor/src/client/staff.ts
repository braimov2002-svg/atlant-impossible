// Employees who can be named as the one who ordered a material (the field «Ким буюртма қилди»).
// The name is the person who asked for it, not the account that typed the request.
export const STAFF: { name: string; position: string }[] = [
  { name: 'Абдалимов Элдор Марат угли', position: 'Мастер' },
  { name: 'Абдишукуров Шахриёр Хамрокул угли', position: 'Энергетик' },
  { name: 'Абдужалилов Турсунбай Тургунбаевич', position: 'Нач. участка' },
  { name: 'ABDUSALYAMOV TAL\'ATBEK ABDULAXATOVICH', position: 'Менеджер' },
  { name: 'Алжанов Фарух Фарход угли', position: 'Инженер по ОТ и ТБ' },
  { name: 'Аралов Жавли Каршиевич', position: 'Инженер ПТО' },
  { name: 'Арифов Дехканбой Шароф угли', position: 'Инженер по ОТ и ТБ' },
  { name: 'Батирбеков Бауржан Жаксиликович', position: 'Руководитель проекта' },
  { name: 'Валиев Сардор Равшан угли', position: 'Инженер по надзору за строительством' },
  { name: 'Жалилов Сунатулло Фарходович', position: 'Геодезист' },
  { name: 'Иномжонов Одилжон Козимжонович', position: 'Начальник службы ОТ и ТБ' },
  { name: 'Каримов Хуршид Мусажон угли', position: 'Зав. склад' },
  { name: 'Каршибаев Жахонгир Навруз угли', position: 'Инженер по ОТ и ТБ' },
  { name: 'Култураев Умид Шерхон угли', position: 'Производитель работ' },
  { name: 'Ли Станислав Олегович', position: 'Мастер' },
  { name: 'Мамадалиев Жавохир Боходиржон угли', position: 'Главный механик' },
  { name: 'Махамматов Бекзодбек Абдувахобович', position: 'Заведующий складом' },
  { name: 'Мирзаев Илхомжон Ибрагимович', position: 'Производитель работ' },
  { name: 'Мустафин Рустам Гайратович', position: 'Директор' },
  { name: 'Ондаев Шахрух Хайрулла угли', position: 'Инженер ПТО' },
  { name: 'Панжиев Дадахон Баходир угли', position: 'Зав. склад' },
  { name: 'Раимов Бекзод Бахрон угли', position: 'Инженер ПТО' },
  { name: 'Темиров Шерзод Толиббоевич', position: 'Мастер' },
  { name: 'Тулбаев Шаназар Уралович', position: 'Геодезист' },
  { name: 'XODJAYEV MURODBEK BAXODIROVICH', position: 'Заместитель директора по общим вопросам' },
  { name: 'Шукуров Улугбек Тохиржон угли', position: 'Геодезист' },
  { name: 'Эшкобилов Дилшодбек Шермат угли', position: 'Геодезист' },
];

export const STAFF_NAMES = STAFF.map((s) => s.name);
