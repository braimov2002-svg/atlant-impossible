// Gets a photo ready to be read: in grey, without grain, its lines level.

/** A picture in shades of grey, a byte for each point. */
export interface Grey {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The colours of a canvas as grey, as the eye weighs them. */
export function greyOf({ width, height, data }: { width: number; height: number; data: Uint8ClampedArray }): Grey {
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  return { width, height, data: out };
}

/** Turned by quarter turns to the right. */
export function turned({ width: w, height: h, data }: Grey, turns: number): Grey {
  const side = turns % 2 !== 0;
  const out: Grey = { width: side ? h : w, height: side ? w : h, data: new Uint8Array(data.length) };
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const [nx, ny] = turns === 1 ? [h - 1 - y, x] : turns === 2 ? [w - 1 - x, h - 1 - y] : turns === 3 ? [y, w - 1 - x] : [x, y];
      out.data[ny * out.width + nx] = data[i];
    }
  }
  return out;
}

/** The grain of a photo in bad light, smoothed: each point with its neighbours (1 2 1 across and down). */
export function calm({ width: w, height: h, data }: Grey): Grey {
  const across = new Uint8Array(data.length);
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) across[row + x] = (data[row + Math.max(0, x - 1)] + 2 * data[row + x] + data[row + Math.min(w - 1, x + 1)] + 2) >> 2;
  }
  for (let y = 0; y < h; y++) {
    const [up, row, down] = [Math.max(0, y - 1) * w, y * w, Math.min(h - 1, y + 1) * w];
    for (let x = 0; x < w; x++) out[row + x] = (across[up + x] + 2 * across[row + x] + across[down + x] + 2) >> 2;
  }
  return { width: w, height: h, data: out };
}

/** Degrees a page may be tilted; more is told from a page on its side. */
const TILT = 14;

/**
 * Levels the lines of a tilted page, and says whether they run up and down (`side`). Where lines are level,
 * the sums of ink along the rows go up and down the most.
 */
export function level(page: Grey): { page: Grey; side: boolean } {
  const small = ink(page);
  const across = steepest(small);
  const down = steepest(turned(small, 1));
  const side = down.score > across.score;
  const { degrees } = side ? down : across;
  return { page: Math.abs(degrees) < 0.75 ? page : rotated(page, degrees), side };
}

/** The page about 500 points wide, only with what is darker than its surroundings: shadows, paper and table are gone. */
function ink({ width, height, data }: Grey): Grey {
  const step = Math.max(1, Math.round(Math.max(width, height) / 550));
  const [w, h] = [Math.floor(width / step), Math.floor(height / step)];
  const small = new Float32Array(w * h);
  for (let y = 0; y < h * step; y++) for (let x = 0; x < w * step; x++) small[Math.floor(y / step) * w + Math.floor(x / step)] += data[y * width + x] / (step * step);
  const out = new Uint8Array(w * h);
  const far = 8;
  for (let y = far; y < h - far; y++) {
    for (let x = far; x < w - far; x++) {
      const i = y * w + x;
      const around = (small[i - far] + small[i + far] + small[i - far * w] + small[i + far * w]) / 4;
      // The edge of the paper is darker by far: it counts no more than a letter.
      out[i] = Math.min(60, Math.max(0, around - small[i] - 6));
    }
  }
  return { width: w, height: h, data: out };
}

function steepest({ width: w, height: h, data }: Grey): { degrees: number; score: number } {
  let best = { degrees: 0, score: 0 };
  const all = data.reduce((n, v) => n + v, 0) || 1;
  for (let degrees = -TILT; degrees <= TILT; degrees += 0.5) {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const rows = new Float64Array(h + 2 * w);
    for (let x = 0; x < w; x++) {
      const shift = w + Math.round((x - w / 2) * slope);
      for (let y = 0; y < h; y++) rows[y + shift] += data[y * w + x];
    }
    const score = rows.reduce((n, v, i) => n + (i ? (v - rows[i - 1]) ** 2 : 0), 0) / all / all;
    if (score > best.score) best = { degrees, score };
  }
  return best;
}

/** Turned by a few degrees around its middle; what comes in from outside continues the edge. */
function rotated({ width: w, height: h, data }: Grey, degrees: number): Grey {
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  const out = new Uint8Array(data.length);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const [dx, dy] = [x - w / 2, y - h / 2];
      const sx = Math.min(w - 1.001, Math.max(0, cos * dx + sin * dy + w / 2));
      const sy = Math.min(h - 1.001, Math.max(0, cos * dy - sin * dx + h / 2));
      const [x0, y0] = [sx | 0, sy | 0];
      const [fx, fy, at] = [sx - x0, sy - y0, y0 * w + x0];
      out[i] = (data[at] * (1 - fx) + data[at + 1] * fx) * (1 - fy) + (data[at + w] * (1 - fx) + data[at + w + 1] * fx) * fy;
    }
  }
  return { width: w, height: h, data: out };
}
