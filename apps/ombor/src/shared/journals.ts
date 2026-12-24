// The site's paper journals. Each kind lists its entry fields in the order of the printed table.
// Field lists follow the printed table columns of the site forms (checked against sample scans).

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
      f('supplier_stir', 'СТИР поставщика'),
      f('unit', 'Ед. изм.'),
      f('qty', 'Поставлено — кол-во', 'number'),
      f('defect', 'Дефекты при осмотре'),
      f('accepted_qty', 'Принято для производства — кол-во', 'number'),
      f('storage_qty', 'На ответственное хранение — кол-во', 'number'),
      f('signer', 'Подпись мат. ответственного лица'),
      f('note', 'Примечание'),
    ],
  },
  concrete: {
    title: 'Журнал производства бетонных работ',
    fields: [
      f('row_no', '№ п/п'),
      f('date', 'Дата бетонирования', 'date'),
      f('part', 'Наименование бетонируемой части сооружения и конструктивных элементов (с координатными осями и отметками)'),
      f('grade', 'Проектная марка бетона'),
      f('volume', 'Объём бетона, уложенного за смену, м³', 'number'),
      f('compaction', 'Способ уплотнения бетонной смеси (тип вибратора)'),
      f('mix_temp', 'Температура бетонной смеси при укладке, °C', 'number'),
      f('air_temp', 'Температура наружного воздуха, °C', 'number'),
      f('weather', 'Атмосферные осадки, ветер и другие особенности погоды'),
      f('sample_mark', 'Маркировка контрольных образцов'),
      f('strength_stripping', 'Результат испытания образцов при распалубке, кг/см²', 'number'),
      f('strength_28', 'Результат испытания образцов через 28 дней, кг/см²', 'number'),
      f('stripping_date', 'Дата распалубки конструкций', 'date'),
      f('producer', 'Подпись производителя работ'),
      f('foreman', 'Подпись прораба'),
      f('note', 'Примечание'),
    ],
  },
  welding: {
    title: 'Журнал сварочных работ',
    fields: [
      f('date', 'Дата выполнения работ (смены)', 'date'),
      f('elements', 'Наименование соединяемых элементов, марка стали'),
      f('place', 'Место или номер соединения (по сварочной схеме)'),
      f('acceptance', 'Отметка о сдаче и приёмке узла (должность, фамилия, инициалы, подпись)'),
      f('materials', 'Марка применяемых сварочных материалов (проволока, флюс, электроды, номер партии)'),
      f('weather', 'Атмосферные условия (температура воздуха, скорость ветра)'),
      f('welder', 'Фамилия, инициалы сварщика, номер удостоверения'),
      f('stamp', 'Клеймо сварщика'),
      f('thickness', 'Толщина свариваемых соединений'),
      f('responsible', 'Фамилия, инициалы ответственного за производство работ (мастера, производителя работ)'),
      f('joint_accept', 'Отметка о приёмке сварного соединения'),
      f('supervisor', 'Подпись руководителя сварочных работ'),
      f('control', 'Заключение по контролю качества'),
    ],
  },
  general: {
    title: 'Общий журнал работ',
    fields: [
      f('date', 'Дата', 'date'),
      f('shift', 'Смена'),
      f('work', 'Краткое описание работ и методы их производства. Перечень работ, выполняемых субподрядными организациями'),
      f('conditions', 'Условия производства работ'),
      f('master', 'Ф.И.О. мастера и бригадира (с указанием профессии)'),
      f('volume', 'Объём выполненных и принятых у бригад (звеньев) работ', 'number'),
    ],
  },
};

export const isJournalKind = (v: unknown): v is JournalKind =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(JOURNAL_KINDS, v);

/** Roles that may open a journal kind (administrators may open all). The warehouse keeper gets incoming control only;
 *  the foreman, the section head and the project head get the three works journals. */
export const JOURNAL_ACCESS: Record<JournalKind, string[]> = {
  incoming_control: ['warehouse'],
  concrete: ['foreman', 'master', 'boss'],
  welding: ['foreman', 'master', 'boss'],
  general: ['foreman', 'master', 'boss'],
};

export const canOpenJournal = (role: string, kind: unknown): boolean =>
  role === 'admin' || (isJournalKind(kind) && JOURNAL_ACCESS[kind].includes(role));

/** A director (boss account with the director flag) reads every journal and every object but writes nothing. */
export const canReadJournal = (role: string, director: boolean, kind: unknown): boolean =>
  director || role === 'pto' || canOpenJournal(role, kind);

export const canWriteJournal = (role: string, director: boolean, kind: unknown): boolean =>
  !director && canOpenJournal(role, kind);

/** The signature of whoever wrote an entry: the surname and the first letter of the given name ("Каримов Холмирза" → "Каримов Х."). A one-word name stays as it is. */
export function signerOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${Array.from(parts[1])[0].toUpperCase()}.`;
}
