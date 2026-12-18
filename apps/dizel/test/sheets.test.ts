import { describe, expect, it } from 'vitest';
import { meterFor, parseDrivers } from '../src/shared/drivers-sheet';
import { parseReceiptSheet } from '../src/shared/receipt-sheet';

const days = Array.from({ length: 30 }, (_, i) => i + 1);
const row = (n: number, cells: (string | number | null)[]) => ({ n, cells });

// The layout of the company's «Водители» timesheet, with made-up people.
const sheet = [
  row(7, ['№', 'Должность', 'Ф  И  Ш ', null, 'Октябрь', ...Array(29).fill(null), '1-15 Кун', '16-31 Кун', 'итого', null, null, null, null, 'Примечание ']),
  row(8, [null, null, null, 'Сроки', ...days, null, null, null, null, 'Балтон', 'Шерон', 'Кучлук', 'Бурген-Киндс']),
  row(9, [1, 'Водитель ЖСБ', 'Алиев  Вали  Ғаниевич ', 'ГПХ 30.10.2026-30.01.2027', 9, 9]),
  row(10, [2, 'Автовышка', 'Каримов Олим ', 'ТД с 01.04.2025', 9]),
  row(11, [3, 'Водитель Экскаватор 210', 'Носиров Бек', 'ТД с 25.03.2025']),
  row(12, [4, 'Водитель Дамас ', 'Тошев Анвар', null]),
  row(23, [null, null, null, null, 1, 2]),
  row(27, [null, 'Гл. механик', null, null, 'АУП табелида қуйилган']),
];

describe('the «Водители» sheet', () => {
  it('parses drivers, positions, contracts and objects', () => {
    const r = parseDrivers(sheet);
    expect(r.objects).toEqual(['Балтон', 'Шерон', 'Кучлук', 'Бурген-Киндс']);
    expect(r.drivers).toHaveLength(4);
    expect(r.drivers[0]).toEqual({ name: 'Алиев Вали Ғаниевич', position: 'Водитель ЖСБ', contract: 'ГПХ 30.10.2026-30.01.2027', machine: 'ЖСБ' });
    expect(r.drivers[1].machine).toBe('Автовышка');
    expect(r.drivers[3]).toMatchObject({ machine: 'Дамас', contract: '' });
  });

  it('skips the chief mechanic row and the totals row', () => {
    expect(parseDrivers(sheet).drivers.some((d) => /механик/i.test(d.position) || !d.name)).toBe(false);
  });

  it('finds the columns when there is no «Сроки» column', () => {
    const r = parseDrivers([
      row(7, ['№', 'Должность', 'Ф  И  Ш ', 'Декабрь']),
      row(8, [null, null, null, ...days]),
      row(9, [1, 'Водитель Чакман ', 'Сафаров Жасур']),
    ]);
    expect(r.drivers).toEqual([{ name: 'Сафаров Жасур', position: 'Водитель Чакман', contract: '', machine: 'Чакман' }]);
  });

  it('meterFor: trucks and cars by km, the rest by engine hours', () => {
    expect(meterFor('Дамас')).toBe('km');
    expect(meterFor('Исузи')).toBe('km');
    expect(meterFor('Чакман')).toBe('km');
    expect(meterFor('Чаган')).toBe('km');
    expect(meterFor('Экскаватор 210')).toBe('hours');
    expect(meterFor('Автокран')).toBe('hours');
  });
});

describe('a receipts sheet', () => {
  it('reads lines by header names and groups them by invoice', () => {
    const r = parseReceiptSheet([
      row(1, ['Приход ГСМ']),
      row(2, ['Дата', 'Наименование', 'Кол-во', 'Ед.', 'Цена', 'Поставщик', 'Накладной']),
      row(3, [46005, 'Дизельное топливо', 1000, 'л', 12500, 'Neft Trade', 'NK-1']),
      row(4, [null, 'Масло моторное', '20', 'л', null, 'Neft Trade', 'NK-1']),
      row(5, ['16.12.2026', 'Фильтр', 2, 'шт', 80000, 'Avto', 'A-9']),
      row(6, [null, null, null]),
    ]);
    expect(r).toEqual([
      { date: '2025-12-14', supplier: 'Neft Trade', invoice: 'NK-1', lines: [
        { name: 'Дизельное топливо', qty: 1000, unit: 'л', price: 12500 },
        { name: 'Масло моторное', qty: 20, unit: 'л', price: null },
      ] },
      { date: '2026-12-16', supplier: 'Avto', invoice: 'A-9', lines: [{ name: 'Фильтр', qty: 2, unit: 'шт', price: 80000 }] },
    ]);
  });

  it('accepts Uzbek headers', () => {
    const r = parseReceiptSheet([
      row(1, ['Сана', 'Номи', 'Миқдор', 'Бирлик', 'Нарх', 'Поставщик', 'Накладной']),
      row(2, ['2026-12-01', 'Дизел', 50, 'л', 1, 'X', '7']),
    ]);
    expect(r[0].lines[0]).toEqual({ name: 'Дизел', qty: 50, unit: 'л', price: 1 });
  });
});
