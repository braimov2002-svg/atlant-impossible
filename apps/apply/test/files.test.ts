import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fromBase64, openText, sealText, toHex } from '../src/server/crypto';
import { dropFiles, fileResponse, fileRow, readFile, saveFile, sniff } from '../src/server/files';
import { addUser, env, many, one, pdf, startDb, stopDb } from './helpers';

let student: number;
beforeAll(async () => {
  await startDb();
  student = await addUser({ email: 'a@example.com' });
}, 60_000);
afterAll(() => stopDb());

const bytesOf = async (f: File) => new Uint8Array(await f.arrayBuffer());
const save = async (f: File) => saveFile(env, { studentId: student, by: student, name: f.name, bytes: await bytesOf(f) });

describe('files', () => {
  it('a file comes back byte for byte', async () => {
    // One and a half parts: the join between parts matters.
    const src = await bytesOf(pdf(800_000));
    const id = await save(pdf(800_000, 'Diplom: nusxa?.PDF'));
    const f = (await fileRow(env.DB, id))!;
    expect(f).toMatchObject({ name: 'Diplom nusxa.pdf', mime: 'application/pdf', size: 800_000, parts: 2, store: 'd1' });
    expect(toHex(await readFile(env, f))).toBe(toHex(src));
    const res = await fileResponse(env, f);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(toHex(new Uint8Array(await res.arrayBuffer()))).toBe(toHex(src));
  });

  it('the database holds no readable bytes of it', async () => {
    const id = await save(pdf(5000));
    const [part] = await many<{ data: string }>('SELECT data FROM file_parts WHERE file_id = ?', id);
    const bytes = fromBase64(part.data);
    expect(toHex(bytes)).not.toContain(toHex(new TextEncoder().encode('%PDF')));
    expect(bytes.length).toBe(5000 + 12 + 16);
  });

  it('a part moved to another place does not open', async () => {
    const [a, b] = [await save(pdf(600_000)), await save(pdf(600_000))];
    await env.DB.prepare('UPDATE file_parts SET data = (SELECT data FROM file_parts WHERE file_id = ?1 AND seq = 0) WHERE file_id = ?2 AND seq = 0').bind(a, b).run();
    await expect(readFile(env, (await fileRow(env.DB, b))!)).rejects.toThrow('storage_key');
  });

  it('refuses to store without a key', async () => {
    const before = await one<{ n: number }>('SELECT count(*) n FROM files');
    for (const FILE_KEY of [undefined, '', 'short', btoa('16 bytes only...')]) {
      await expect(saveFile({ ...env, FILE_KEY }, { studentId: student, by: null, name: 'a.pdf', bytes: await bytesOf(pdf()) })).rejects.toThrow('storage_off');
    }
    expect(await one('SELECT count(*) n FROM files')).toEqual(before);
  });

  it('a wrong key is an error, not a broken download', async () => {
    const f = (await fileRow(env.DB, await save(pdf())))!;
    await expect(fileResponse({ ...env, FILE_KEY: btoa('another key of thirty-two bytes!') }, f)).rejects.toThrow('storage_key');
  });

  it('rejects a file whose content is not what its name says', async () => {
    const html = new File(['<html><script>alert(1)</script>'], 'diplom.pdf', { type: 'application/pdf' });
    await expect(save(html)).rejects.toThrow('file_type');
    await expect(save(new File([], 'a.pdf'))).rejects.toThrow('file_empty');
  });

  it('rejects 10 MB + 1', async () => {
    await expect(save(pdf(10 * 1024 * 1024 + 1))).rejects.toThrow('file_big');
  });

  it('knows files by their first bytes', () => {
    const b = (...x: (number | string)[]) => new Uint8Array(x.flatMap((v) => (typeof v === 'string' ? [...new TextEncoder().encode(v)] : [v])));
    expect(sniff(b(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniff(b(0x89, 'PNG\r\n', 0x1a, '\n'))).toBe('image/png');
    expect(sniff(b('RIFF', 1, 2, 3, 4, 'WEBPVP8 '))).toBe('image/webp');
    expect(sniff(b('junk %PDF-1.7'))).toBe('application/pdf');
    expect(sniff(b('GIF89a'))).toBeNull();
  });

  it('removes a file with its contents', async () => {
    const f = (await fileRow(env.DB, await save(pdf())))!;
    await dropFiles(env, [f]);
    expect(await fileRow(env.DB, f.id)).toBeNull();
    expect(await many('SELECT 1 FROM file_parts WHERE file_id = ?', f.id)).toEqual([]);
  });

  it('sealed text opens only as what it was sealed for', async () => {
    const s = await sealText(env, 'FA1234567', 'profile:1');
    expect(s).not.toContain('FA123');
    expect(await openText(env, s, 'profile:1')).toBe('FA1234567');
    await expect(openText(env, s, 'profile:2')).rejects.toThrow('storage_key');
  });
});
