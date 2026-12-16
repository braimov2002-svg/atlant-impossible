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
  it('reads the supplier, contract, specification number and goods lines', () => {
    const answer = 'Result: {"supplier":"ASIYA PLAST","contract_no":"119","contract_date":"2026-11-13","spec_no":"3",'
      + '"items":[{"name":"Проволока 1,2 мм","qty":1000,"price":11146}]}';
    expect(parseInvoice(answer)).toEqual({
      supplier: 'ASIYA PLAST', contract_no: '119', contract_date: '2026-11-13', spec_no: '3',
      items: [{ name: 'Проволока 1,2 мм', qty: 1000, price: 11146 }],
    });
  });

  it('gives nothing when neither the supplier nor the contract is in the answer', () => {
    expect(parseInvoice('{"supplier":"","contract_no":""}')).toBeNull();
    expect(parseInvoice('no json')).toBeNull();
  });

  it('drops a bad contract date instead of keeping it', () => {
    expect(parseInvoice('{"supplier":"X","contract_no":"7","contract_date":"13.11.2026"}')?.contract_date).toBeNull();
  });
});
