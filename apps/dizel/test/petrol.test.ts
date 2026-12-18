import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { client, startDb, stopDb } from './helpers';

const head = client();
const keeper = client();
const drv = client();
let car = 0;

beforeAll(async () => {
  await startDb();
  await head('POST', '/auth/setup', { login: 'boss', name: 'Бош омбор мудири', password: 'secret1' });
  await head('POST', '/users', { login: 'keep', name: 'Омборчи', role: 'keeper', password: 'secret1' });
  await keeper('POST', '/auth/login', { login: 'keep', password: 'secret1' });
  await head('POST', '/users', { login: 'drv', name: 'Ҳайдовчи', role: 'driver', password: 'secret1' });
  await drv('POST', '/auth/login', { login: 'drv', password: 'secret1' });
}, 60_000);
afterAll(() => stopDb());

describe('petrol by fuel card, apart from diesel', () => {
  it('a personal car is added with a 200 l monthly limit unless another is given', async () => {
    const r = await head('POST', '/cars', { name: 'Cobalt', plate: '01 A 123 BC', owner: 'Эгаси Бир', card: '8600 1234' });
    expect(r.status).toBe(200);
    car = r.body.id;
    const other = await head('POST', '/cars', { name: 'Nexia', owner: 'Эгаси Икки', month_limit: 150 });
    const cars = (await head('GET', '/cars?month=2026-12')).body;
    expect(cars.find((x: any) => x.id === car)).toMatchObject({ month_limit: 200, used: 0, left: 200, last_date: null, last_qty: null });
    expect(cars.find((x: any) => x.id === other.body.id).month_limit).toBe(150);
  });

  it('fill-ups count against the month, the last one is shown', async () => {
    expect((await keeper('POST', '/petrol', { car_id: car, date: '2026-11-28', qty: 60 })).status).toBe(200);
    expect((await keeper('POST', '/petrol', { car_id: car, date: '2026-12-03', qty: 40 })).status).toBe(200);
    expect((await keeper('POST', '/petrol', { car_id: car, date: '2026-12-10', qty: 35 })).status).toBe(200);
    const c = (await head('GET', '/cars?month=2026-12')).body.find((x: any) => x.id === car);
    expect(c).toMatchObject({ used: 75, left: 125, last_date: '2026-12-10', last_qty: 35 });
    const nov = (await head('GET', '/cars?month=2026-11')).body.find((x: any) => x.id === car);
    expect(nov).toMatchObject({ used: 60, left: 140 });
  });

  it('going over the limit is written but marked', async () => {
    const r = await keeper('POST', '/petrol', { car_id: car, date: '2026-12-20', qty: 150 });
    expect(r.status).toBe(200);
    expect(r.body.over).toBe(true);
    const c = (await head('GET', '/cars?month=2026-12')).body.find((x: any) => x.id === car);
    expect(c).toMatchObject({ used: 225, left: -25 });
  });

  it('petrol does not touch the diesel stock', async () => {
    const d = (await head('GET', '/dashboard')).body;
    expect(JSON.stringify(d)).not.toContain('225');
  });

  it('the fill-up list of a month, and removing a wrong one', async () => {
    const list = (await head('GET', '/petrol?month=2026-12')).body;
    expect(list.map((p: any) => p.qty)).toEqual([150, 35, 40]);
    expect(list[0]).toMatchObject({ car: 'Cobalt', owner: 'Эгаси Бир', plate: '01 A 123 BC' });
    expect((await keeper('DELETE', `/petrol/${list[0].id}`)).status).toBe(200);
    const c = (await head('GET', '/cars?month=2026-12')).body.find((x: any) => x.id === car);
    expect(c.used).toBe(75);
  });

  it('drivers neither see nor write petrol', async () => {
    expect((await drv('GET', '/cars')).status).toBe(403);
    expect((await drv('POST', '/petrol', { car_id: car, date: '2026-12-11', qty: 5 })).status).toBe(403);
  });

  it('only the warehouse writes fill-ups; bad litres are refused', async () => {
    expect((await keeper('POST', '/petrol', { car_id: car, date: '2026-12-11', qty: 0 })).status).toBe(400);
    expect((await keeper('POST', '/petrol', { car_id: 9999, date: '2026-12-11', qty: 5 })).status).toBe(400);
  });
});
