// The papers a visitor keeps on their device: how many, which one takes the place of which, and that they count as papers that are here.
import { describe, expect, it } from 'vitest';
import { needsOf, matchNeeds, type DocLike } from '../src/shared/checklist';
import { DOCS_BYTES, DOCS_MAX } from '../src/shared/limits';
import { emptyProfile } from '../src/shared/profile';
import { added, doesFor, forgetHeld, packsOf, sameKind, settled, type Held } from '../src/client/choose/device';
import { papersHere } from '../src/client/matches';

let id = -1000;
const held = (o: Partial<Held> = {}): Held => ({ id: id++, type: 'passport', part: 'main', lang: '', about: '', title: '', name: 'a.pdf', mime: 'application/pdf', size: 1000, ...o });

describe('papers on this device', () => {
  it('has one of a kind, the newest, as the server does', () => {
    const [a, b] = [held(), held()];
    expect(added([a], b)).toEqual({ list: [b], gone: [a.id] });
    // Another exam, a translation into another language, and what one may have several of stay side by side.
    expect(sameKind(held({ type: 'language_cert', about: 'ielts' }), held({ type: 'language_cert', about: 'topik' }))).toBe(false);
    expect(sameKind(held({ type: 'uni_diploma', part: 'translation', lang: 'en' }), held({ type: 'uni_diploma', part: 'translation', lang: 'ko' }))).toBe(false);
    expect(sameKind(held({ type: 'recommendation' }), held({ type: 'recommendation' }))).toBe(false);
  });
  it('takes no more than the server would', () => {
    const full = Array.from({ length: DOCS_MAX }, () => held({ type: 'other' }));
    expect(() => added(full, held())).toThrow('storage_full');
    const large = held({ type: 'other', size: DOCS_BYTES - 500 });
    expect(() => added([large], held())).toThrow('storage_full');
    // What makes room for the new one does not count.
    expect(added([held({ size: DOCS_BYTES - 500 })], held()).list).toHaveLength(1);
  });
  it('counts them as papers that are here', () => {
    const like = ({ id, type, part, lang, about }: Held): DocLike => ({ id, type, part, lang, about, status: 'uploaded', reason: '', expires_on: null });
    const docs = [held(), held({ type: 'language_cert', about: 'ielts' })].map(like);
    const needs = needsOf({ level: 'master', docs: [{ type: 'passport', required: true }, { type: 'language_cert', required: true }], routes: [] }, emptyProfile());
    const items = matchNeeds(needs, docs, '2026-12-27');
    expect(items.filter((i) => i.doc_id !== null).map((i) => [i.type, i.state, i.doc_id! < 0])).toEqual([['passport', 'uploaded', true], ['language_cert', 'uploaded', true]]);
    expect(papersHere(docs)).toEqual(['passport', 'language_cert']);
  });
  it('belong to whoever keeps them: a new account at once, anybody else only after being asked', () => {
    const at = Date.now();
    const kept = (hours: number, o: Partial<Held> = {}) => held({ id: at - 1e14 - hours * 3_600_000, ...o });
    const [mine, old, other, own] = [kept(1), kept(30), kept(1, { of: 8, mine: true }), kept(1, { of: 7, mine: true })];
    const fresh = settled([mine, old, other, own], 7, true, at);
    expect(fresh.put.map((x) => [x.id, x.of, x.mine])).toEqual([[mine.id, 7, true], [old.id, 7, false]]);
    // Those of another account go; their own stay as they are.
    expect(fresh.gone).toEqual([other.id]);
    expect(settled([mine], 7, false, at).put[0]).toMatchObject({ of: 7, mine: false });
  });
  it('takes two files of one paper together, and leaves none out', () => {
    const paper = (type: Held['type'], o: Partial<Held> = {}) => ({ paper: held({ type, ...o }) });
    const [a, b, c, d, e] = [paper('uni_diploma'), paper('passport'), paper('uni_diploma'), paper('recommendation'), paper('recommendation')];
    expect(packsOf([a, b, c, d, e])).toEqual([[a, c], [b], [d], [e]]);
  });
  it('knows which line a waiting paper would do for', () => {
    const line = { type: 'language_cert' as const, part: 'main' as const };
    expect(doesFor(held({ type: 'language_cert', about: 'ielts' }), line)).toBe(true);
    expect(doesFor(held({ type: 'language_cert', about: 'ielts' }), { ...line, tests: ['topik'] })).toBe(false);
    expect(doesFor(held({ type: 'uni_diploma', part: 'translation', lang: 'ru' }), { type: 'uni_diploma', part: 'translation', langs: ['en', 'ko'] })).toBe(false);
    expect(doesFor(held({ type: 'other' }), { type: 'other', part: 'main' })).toBe(false);
  });
  it('is no trouble where the browser keeps nothing', async () => {
    await expect(forgetHeld()).resolves.toBeUndefined();
  });
});
