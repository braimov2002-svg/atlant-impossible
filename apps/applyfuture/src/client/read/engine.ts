// Text recognition: Tesseract (Apache-2.0), compiled for browsers. Runs in photo.worker.ts, and in the tests.
import { calm, level, turned, type Grey } from './level';
import { seenOf, type Seen } from './lines';

/** What we use of tesseract.js-core. */
interface Core {
  FS: { writeFile(path: string, data: Uint8Array): void };
  TessBaseAPI: new () => {
    Init(path: string, languages: string, mode: number): number;
    SetVariable(name: string, value: string): void;
    SetImageFile(turn: number, angle: number): number;
    Recognize(watch: null): number;
    GetTSVText(page: number): string;
    End(): void;
  };
}
export type OpenCore = (options: { wasmBinary: ArrayBuffer; print(): void; printErr(): void }) => Promise<Core>;
/** `eng` reads every Latin letter we need, Uzbek ones as well; `rus` Russian and most of Uzbek Cyrillic. */
export type Language = 'eng' | 'rus';

export interface Engine {
  see(page: Grey): Promise<Seen>;
}

/** From here on nothing better is looked for. */
const FINE = 75;
/** Below this the page may as well stand on its head: Tesseract makes words of that too, and is up to 65 sure of them. */
const POOR = 72;

/** `learn` fetches the shapes of letters; null when they are not to be had. */
export async function openEngine(open: OpenCore, wasmBinary: ArrayBuffer, learn: (language: Language) => Promise<Uint8Array | null>): Promise<Engine> {
  const quiet = () => {};
  const core = await open({ wasmBinary, print: quiet, printErr: quiet });
  const api = new core.TessBaseAPI();
  let ready = '';
  const speak = (languages: string) => {
    if (ready === languages) return;
    if (ready) api.End();
    ready = '';
    if (api.Init('/', languages, 1)) throw new Error('tesseract');
    // The page as one block: a table then stays in rows, a mark beside its subject.
    api.SetVariable('tessedit_pageseg_mode', '6');
    ready = languages;
  };
  const known = new Map<Language, Promise<boolean>>();
  const knows = (language: Language) => {
    if (!known.has(language)) {
      known.set(language, learn(language).then((data) => {
        if (data) core.FS.writeFile(`/${language}.traineddata`, data);
        else known.delete(language); // perhaps next time
        return !!data;
      }));
    }
    return known.get(language)!;
  };
  if (!(await knows('eng'))) throw new Error('eng');
  const look = (page: Grey): Seen => {
    core.FS.writeFile('/input', pgm(page));
    if (api.SetImageFile(1, 0)) throw new Error('picture');
    api.Recognize(null);
    return seenOf(api.GetTSVText(0));
  };
  return {
    async see(raw) {
      const { page, side } = level(calm(raw));
      let best: Seen | undefined;
      /** Whether it is good enough to stop. */
      const take = (seen: Seen) => {
        if (!best || seen.good * seen.sure > best.good * best.sure) best = seen;
        return best.sure >= FINE && best.good >= 40;
      };
      // How the lines run has been seen, not which side is up.
      const [first, ...others] = side ? [1, 3, 0, 2] : [0, 2, 1, 3];
      speak('eng');
      if (take(look(turned(page, first)))) return best!;
      if (await knows('rus')) {
        speak('rus+eng');
        if (take(look(turned(page, first)))) return best!;
      }
      for (const turns of others) if (best!.sure < POOR || best!.good < 40) take(look(turned(page, turns)));
      return best!;
    },
  };
}

/** A few bytes before the points make a picture file that Tesseract opens. */
function pgm({ width, height, data }: Grey): Uint8Array {
  const head = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const out = new Uint8Array(head.length + data.length);
  out.set(head);
  out.set(data, head.length);
  return out;
}
