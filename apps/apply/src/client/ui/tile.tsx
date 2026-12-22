// A ceramic tile drawn from a word: every university gets its own pattern, always the
// same one. Tiles side by side join into a wall, as on the madrasahs of Samarkand.
import { memo } from 'react';

const COBALT = '#1c2f8f', INK = '#111b4d', GLAZE = '#1fb0a9', DEEP = '#0a7570', WHITE = '#fbfdfd', PALE = '#c8ebe8', SAFFRON = '#f0a41c', POME = '#cf2845';
/** ground, petals, star, heart, corners, thin line */
const GLAZES = [
  [COBALT, WHITE, GLAZE, SAFFRON, GLAZE, PALE],
  [GLAZE, COBALT, WHITE, POME, COBALT, WHITE],
  [WHITE, COBALT, GLAZE, SAFFRON, COBALT, GLAZE],
  [DEEP, WHITE, SAFFRON, COBALT, PALE, PALE],
  [INK, GLAZE, WHITE, POME, COBALT, PALE],
  [PALE, COBALT, WHITE, POME, GLAZE, COBALT],
  [WHITE, GLAZE, COBALT, POME, GLAZE, COBALT],
  [COBALT, PALE, SAFFRON, WHITE, DEEP, GLAZE],
] as const;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // One more stir, so that neighbouring words do not look alike.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

const around = (n: number, draw: (turn: number, i: number) => React.ReactNode, from = 0) => Array.from({ length: n }, (_, i) => draw(from + (360 / n) * i, i));
/** Petals point up from the middle (0, 0): outer end at r1, inner end at r2, w wide. */
const PETALS = {
  leaf: (r1: number, r2: number, w: number) => `M0 ${-r1}C${w} ${-(r1 * 0.72 + r2 * 0.28)} ${w * 0.8} ${-(r1 * 0.3 + r2 * 0.7)} 0 ${-r2}C${-w * 0.8} ${-(r1 * 0.3 + r2 * 0.7)} ${-w} ${-(r1 * 0.72 + r2 * 0.28)} 0 ${-r1}Z`,
  drop: (r1: number, r2: number, w: number) => `M0 ${-r2}L${-w * 0.86} ${-(r1 - w * 0.9)}A${w} ${w} 0 1 1 ${w * 0.86} ${-(r1 - w * 0.9)}Z`,
  kite: (r1: number, r2: number, w: number) => `M0 ${-r1}L${w} ${-(r1 * 0.62 + r2 * 0.38)}L0 ${-r2}L${-w} ${-(r1 * 0.62 + r2 * 0.38)}Z`,
};
/** Two squares, one turned: the eight-pointed star of the East. */
const star = (r: number) => {
  const s = r * Math.SQRT1_2;
  return `M${-s} ${-s}H${s}V${s}H${-s}ZM0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`;
};

export const Tile = memo(function Tile({ word, size = 64, plain, className }: { word: string; size?: number; /** Not glazed yet: only the drawing. */ plain?: boolean; className?: string }) {
  const h = hash(word);
  const [ground, petal, heart, dot, corner, thin] = GLAZES[h % GLAZES.length];
  const shape = (['leaf', 'drop', 'kite'] as const)[(h >>> 3) % 3];
  const n = [8, 12, 8, 16][(h >>> 5) % 4];
  const inner = (h >>> 7) % 3;
  const edge = (h >>> 9) % 3;
  const w = n === 8 ? 8.6 : n === 12 ? 6.2 : 4.6;
  const petals = PETALS[shape](35, 15, w);
  const c = (color: string) => (plain ? 'none' : color);
  const line = plain ? { stroke: 'var(--edge)', strokeWidth: 1.2 } : {};
  return (
    <svg className={`tile ${className ?? ''}`} width={size} height={size} viewBox="-48 -48 96 96" aria-hidden="true" {...line}>
      <path d="M-48-48H48V48H-48Z" fill={plain ? 'var(--tint)' : ground} />
      {/* The corners and the sides meet the same shapes of the next tile. */}
      {([[-48, -48], [48, -48], [48, 48], [-48, 48]] as const).map(([x, y]) => (
        <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
          <circle r={18} fill={c(corner)} />
          {edge === 0 && <circle r={11.5} fill={c(ground)} />}
          {edge === 1 && <path d={star(12)} fill={c(petal)} />}
          <circle r={5} fill={c(dot)} />
        </g>
      ))}
      {!plain && edge !== 1 && around(4, (turn) => <path key={turn} d="M0-48L7-41L0-34L-7-41Z" fill={thin} transform={`rotate(${turn})`} />)}
      <circle r={38.5} fill="none" stroke={plain ? 'var(--edge)' : thin} strokeWidth={plain ? 1.2 : 1.6} />
      {around(n, (turn) => <path key={turn} d={petals} fill={c(petal)} transform={`rotate(${turn})`} />)}
      {!plain && n === 8 && around(8, (turn) => <circle key={turn} cy={-32} r={2.1} fill={dot} transform={`rotate(${turn})`} />, 22.5)}
      {!plain && n === 8 && shape !== 'kite' && around(8, (turn) => <path key={turn} d="M0-30V-21" stroke={ground} strokeWidth={1.8} strokeLinecap="round" transform={`rotate(${turn})`} />)}
      {inner === 0 && <path d={star(15)} fill={c(heart)} />}
      {inner === 1 && <g>{around(8, (turn) => <circle key={turn} cy={-9} r={4.6} fill={c(heart)} transform={`rotate(${turn})`} />)}</g>}
      {inner === 2 && <circle r={13.5} fill={c(heart)} />}
      <circle r={inner === 2 ? 8 : 6.4} fill={c(inner === 2 ? ground : petal)} />
      <circle r={3.4} fill={c(dot)} />
    </svg>
  );
});

/** A strip of joined tiles. */
export function TileRow({ words, size = 48, className }: { words: string[]; size?: number; className?: string }) {
  return (
    <div className={`tile-row ${className ?? ''}`} aria-hidden="true">
      {words.map((w, i) => <Tile key={i} word={w} size={size} />)}
    </div>
  );
}
