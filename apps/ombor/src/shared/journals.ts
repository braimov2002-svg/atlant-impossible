// The site's paper journals. Each kind lists its entry fields in the order of the printed table.
// Welding and general-work fields are provisional until their table pages are checked.

export type JournalFieldType = 'text' | 'number' | 'date';
export type JournalField = { key: string; label: string; type: JournalFieldType };
export type JournalKind = 'incoming_control' | 'concrete' | 'welding' | 'general';

const f = (key: string, label: string, type: JournalFieldType = 'text'): JournalField => ({ key, label, type });

export const JOURNAL_KINDS: Record<JournalKind, { title: string; fields: JournalField[] }> = {
  incoming_control: {
    title: 'Журнал входного контроля',
    fields: [
      f('date', 'Дата поступления', 'date'),
      f('material', 'Наименование и марка материала'),
      f('invoice', 'Накладная или фактура №'),
      f('passport', 'Паспорт или сертификат №'),
      f('supplier', 'Поставщик'),
      f('unit', 'Ед. изм.'),
      f('qty', 'Поставлено — кол-во', 'number'),
      f('sum', 'Поставлено — сумма', 'number'),
      f('defect', 'Дефекты при осмотре'),
      f('accepted_qty', 'Принято для производства — кол-во', 'number'),
      f('accepted_sum', 'Принято для производства — сумма', 'number'),
      f('storage_qty', 'На ответственное хранение — кол-во', 'number'),
      f('signer', 'Подпись мат. ответственного лица'),
      f('note', 'Примечание'),
    ],
  },
  concrete: {
    title: 'Журнал производства бетонных работ',
    fields: [
      f('date', 'Дата', 'date'),
      f('grade', 'Марка бетона'),
      f('volume', 'Объём бетона, м³', 'number'),
      f('structure', 'Конструкция / место укладки'),
      f('producer', 'Производитель работ'),
      f('lab', 'Лаборант'),
      f('note', 'Примечание'),
    ],
  },
  welding: {
    title: 'Журнал сварочных работ',
    fields: [
      f('date', 'Дата', 'date'),
      f('place', 'Место (оси / отметка)'),
      f('joint', 'Тип соединения'),
      f('electrode', 'Электрод / марка'),
      f('steel', 'Марка стали'),
      f('qty', 'Количество стыков', 'number'),
      f('welder', 'Сварщик'),
      f('quality', 'Качество'),
      f('note', 'Примечание'),
    ],
  },
  general: {
    title: 'Общий журнал работ',
    fields: [
      f('date', 'Дата', 'date'),
      f('work', 'Наименование работ'),
      f('place', 'Место'),
      f('volume', 'Объём', 'number'),
      f('unit', 'Ед. изм.'),
      f('workers', 'Количество рабочих', 'number'),
      f('weather', 'Погодные условия'),
      f('responsible', 'Ответственный'),
      f('note', 'Примечание'),
    ],
  },
};

export const isJournalKind = (v: unknown): v is JournalKind =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(JOURNAL_KINDS, v);
