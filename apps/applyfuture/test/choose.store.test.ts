// The choice as it is kept on the device: over a reload, damaged, and gone with the answers.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const box = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) });
const fresh = async () => {
  vi.resetModules();
  return import('../src/client/choose/store');
};
const kept = () => JSON.parse(box.get('apply_choice') ?? '[]');

describe('the choice on this device', () => {
  beforeEach(() => box.clear());
  it('is kept as it is made, and taken away again', async () => {
    const s = await fresh();
    s.toggleChoice({ id: 3, program: 'bachelor-en' });
    s.toggleChoice({ id: 5 });
    s.changeChoice(3, { term: '2027-03' });
    expect(kept()).toEqual([{ id: 3, program: 'bachelor-en', term: '2027-03' }, { id: 5 }]);
    s.toggleChoice({ id: 5 });
    s.dropChoice([3]);
    expect(box.has('apply_choice')).toBe(false);
  });
  it('is there again after a reload, and changes from there', async () => {
    (await fresh()).toggleChoice({ id: 7 });
    (await fresh()).toggleChoice({ id: 8 });
    expect(kept().map((x: { id: number }) => x.id)).toEqual([7, 8]);
  });
  it('starts anew where what is kept makes no sense', async () => {
    box.set('apply_choice', '{broken');
    (await fresh()).toggleChoice({ id: 1 });
    expect(kept()).toEqual([{ id: 1 }]);
  });
  it('is forgotten with the answers', async () => {
    const s = await fresh();
    s.toggleChoice({ id: 1 });
    s.forgetChoice();
    expect(box.has('apply_choice')).toBe(false);
  });
});
