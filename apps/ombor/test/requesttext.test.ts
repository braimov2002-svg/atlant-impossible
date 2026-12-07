import { describe, expect, it } from 'vitest';
import { parseRequestText } from '../src/client/requesttext';

describe('parseRequestText', () => {
  it('reads header, items, units and bracket notes', () => {
    const r = parseRequestText(`Заявка на 07.12.2026.
Объект:Панельныи.1этап.
Участок:Офис мезонин,насосная
1)Гипсокартон стенов--6 листов.
2)Профил перегород ---20шт.
3)Синтифон с флагои--50м2.
(для теп пол КПП)`);
    expect(r.date).toBe('2026-12-07');
    expect(r.object).toBe('Панельныи.1этап');
    expect(r.section).toBe('Офис мезонин,насосная');
    expect(r.items).toEqual([
      { name: 'Гипсокартон стенов', qty: '6', unit: 'лист' },
      { name: 'Профил перегород', qty: '20', unit: 'шт' },
      { name: 'Синтифон с флагои (для теп пол КПП)', qty: '50', unit: 'м2' },
    ]);
  });

  it('keeps a line without quantity as a name only', () => {
    expect(parseRequestText('1) Бур д6мм').items).toEqual([{ name: 'Бур д6мм', qty: '', unit: 'шт' }]);
  });
});
