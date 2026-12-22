// The square that stands for a university or another place to apply: its letters on a quiet
// colour, always the same one. Real emblems belong to their owners and are not used.
import { memo } from 'react';

const SHADES = 6;
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // One more stir, so that neighbouring words do not look alike.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

const COMMON = new Set(['university', 'universitet', 'universiteti', 'университет', 'institute', 'college', 'national', 'state', 'of', 'the', 'and', 'in', 'for', 'de', 'di', 'du', 'la', 'demo']);
/** 'kaist' → KAIST, 'seoul-national' → S, 'chung-ang' → CA, 'Harvard University' → H */
export function letters(word: string) {
  const all = word.split(/[\s\-–.,()]+/).filter(Boolean);
  const own = all.filter((w) => !COMMON.has(w.toLowerCase()) && !/^\d+$/.test(w));
  const from = own.length ? own : all;
  if (from.length === 1 && (from[0].length <= 4 || /^(kaist|postech)$/.test(from[0]))) return from[0].toUpperCase();
  return from.slice(0, 2).map((w) => [...w][0].toUpperCase()).join('');
}

export const Tile = memo(function Tile({ word, size = 64, plain, className }: { word: string; size?: number; /** Not in play (yet): grey. */ plain?: boolean; className?: string }) {
  const text = letters(word);
  const px = [0, 42, 36, 29, 24, 20][Math.min(5, text.length)];
  return (
    <svg className={`tile ${plain ? 'plain' : `t${hash(word) % SHADES}`} ${className ?? ''}`} width={size} height={size} viewBox="0 0 96 96" aria-hidden="true">
      <path d="M0 0H96V96H0Z" />
      <text x="48" y={48 + px * 0.36} fontSize={px} textAnchor="middle">{text}</text>
    </svg>
  );
});
