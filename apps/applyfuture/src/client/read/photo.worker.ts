// Text recognition beside the page, which stays quick meanwhile.
import openCore from 'tesseract.js-core/tesseract-core-lstm.js';
import { openEngine, type Engine, type Language, type OpenCore } from './engine';
import type { ReadProblem } from './error';
import { greyOf } from './level';
import type { Seen } from './lines';

export type Ask = { urls: Record<'core' | Language, string>; width: number; height: number; points: ArrayBuffer };
export type Answer = { seen: Seen } | { problem: ReadProblem };

/** A file of ours. Where there is none the server answers with the page of the app, a wifi with its own. */
async function get(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || res.headers.get('content-type')?.startsWith('text/html')) throw new TypeError(`${res.status} ${url}`);
  return res.arrayBuffer();
}

const say = (answer: Answer) => postMessage(answer);
let engine: Promise<Engine> | undefined;

/** One page at a time: photo.ts asks again only after the answer. */
addEventListener('message', async ({ data: { urls, width, height, points } }: MessageEvent<Ask>) => {
  let problem: ReadProblem = 'network';
  try {
    engine ??= (async () => {
      const [core, eng] = await Promise.all([get(urls.core), get(urls.eng)]);
      problem = 'unsupported';
      return openEngine(openCore as OpenCore, core, async (language) =>
        language === 'eng' ? new Uint8Array(eng) : get(urls[language]).then((b) => new Uint8Array(b), () => null));
    })();
    const reader = await engine;
    problem = 'broken';
    say({ seen: await reader.see(greyOf({ width, height, data: new Uint8ClampedArray(points) })) });
  } catch (e) {
    engine = undefined;
    console.warn(e);
    say({ problem });
  }
});
