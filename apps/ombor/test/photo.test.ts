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
