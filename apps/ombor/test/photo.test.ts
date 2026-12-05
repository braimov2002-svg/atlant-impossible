import { describe, expect, it } from 'vitest';
import { parsePhotoItems } from '../src/server/photo';

describe('parsePhotoItems', () => {
  it('takes the JSON array out of the answer and keeps good rows', () => {
    const answer = 'Here you go:\n[{"name":"Муфта 20","unit":"шт","qty":10,"price":750},{"name":"TOPLI POL","unit":"шт","qty":"250","price":null}]';
    expect(parsePhotoItems(answer)).toEqual([
      { name: 'Муфта 20', unit: 'шт', qty: 10, price: 750 },
      { name: 'TOPLI POL', unit: 'шт', qty: 250, price: null },
    ]);
  });

  it('drops rows without a name or a positive quantity', () => {
    const answer = '[{"name":"","qty":1},{"name":"Труба","qty":0},{"name":"Отвод","qty":4,"price":-5}]';
    expect(parsePhotoItems(answer)).toEqual([{ name: 'Отвод', unit: '', qty: 4, price: null }]);
  });

  it('gives nothing when the answer has no list', () => {
    expect(parsePhotoItems('no table here')).toEqual([]);
    expect(parsePhotoItems('[oops')).toEqual([]);
  });
});

import { parseInvoice } from '../src/server/invoice';

describe('parseInvoice', () => {
  it('reads the number, date, supplier, contract and items from the answer', () => {
    const answer = 'Result: {"number":"AB-123","date":"2026-12-04","supplier":"ASIYA PLAST","contract_no":"119","amount":3920272,"items":[{"name":"Муфта 20","qty":10,"price":750},{"name":"","qty":1}]}';
    expect(parseInvoice(answer)).toEqual({
      number: 'AB-123',
      date: '2026-12-04',
      supplier: 'ASIYA PLAST',
      contract_no: '119',
      amount: 3920272,
      items: [{ name: 'Муфта 20', qty: 10, price: 750 }],
    });
  });

  it('gives nothing without an invoice number', () => {
    expect(parseInvoice('{"supplier":"X"}')).toBeNull();
    expect(parseInvoice('no json')).toBeNull();
  });

  it('drops a bad date instead of keeping it', () => {
    expect(parseInvoice('{"number":"7","date":"04.12.2026"}')?.date).toBeNull();
  });
});
