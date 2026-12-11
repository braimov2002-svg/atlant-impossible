/** Personal colours: the four tokens below are set on :root, so every page follows them. */
export const THEME_TOKENS = ['bg', 'card', 'ink', 'accent'] as const;
export type Theme = Partial<Record<(typeof THEME_TOKENS)[number], string>>;

/** The classic look (the values in styles.css). */
export const DEFAULT_COLORS: Required<Theme> = { bg: '#ffffff', card: '#ffffff', ink: '#000000', accent: '#ffd60a' };

/** Soft, low-glare palettes for long days at the screen. */
export const PRESETS: { key: 'theme_classic' | 'theme_green' | 'theme_blue' | 'theme_cream' | 'theme_grey'; colors: Required<Theme> }[] = [
  { key: 'theme_classic', colors: DEFAULT_COLORS },
  { key: 'theme_green', colors: { bg: '#eef4ea', card: '#f9fbf7', ink: '#1f2b1f', accent: '#cfe6b0' } },
  { key: 'theme_blue', colors: { bg: '#edf2f7', card: '#f8fbfd', ink: '#1c2633', accent: '#c7dcef' } },
  { key: 'theme_cream', colors: { bg: '#f5efe3', card: '#fdfaf3', ink: '#2b2620', accent: '#eedcb0' } },
  { key: 'theme_grey', colors: { bg: '#ececec', card: '#f7f7f7', ink: '#222222', accent: '#d9dee2' } },
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Reads the JSON saved on the user; anything unexpected is ignored. */
export function parseTheme(raw: string | undefined | null): Theme {
  try {
    const v = JSON.parse(raw || '{}') as Record<string, unknown>;
    const out: Theme = {};
    for (const k of THEME_TOKENS) if (typeof v[k] === 'string' && HEX.test(v[k] as string)) out[k] = (v[k] as string).toLowerCase();
    return out;
  } catch {
    return {};
  }
}

/** Sets the tokens on the page; a missing token falls back to styles.css. */
export function applyTheme(theme: Theme | null) {
  const root = document.documentElement;
  for (const k of THEME_TOKENS) {
    const v = theme?.[k];
    try {
      if (v) root.style.setProperty(`--${k}`, v);
      else root.style.removeProperty(`--${k}`);
    } catch {
      // A page without style access keeps the default look.
    }
  }
}
