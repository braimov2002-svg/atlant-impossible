import { useState } from 'react';
import { api } from '../api';
import { applyTheme, DEFAULT_COLORS, parseTheme, PRESETS, THEME_TOKENS, type Theme } from '../theme';
import { ErrorLine, Field, PageHead, useAction, useApp } from '../ui';

type Colors = Required<Theme>;
const LABEL: Record<(typeof THEME_TOKENS)[number], 'theme_bg' | 'theme_card' | 'theme_ink' | 'theme_accent'> = {
  bg: 'theme_bg',
  card: 'theme_card',
  ink: 'theme_ink',
  accent: 'theme_accent',
};

/** Тизим ранги: ҳар бир одам ўзига мос ранг танлайди. Танлов дарҳол кўринади ва сақланади. */
export function ThemePage() {
  const { t, user } = useApp();
  const act = useAction();
  const [saved, setSaved] = useState(false);
  const [colors, setColors] = useState<Colors>(() => ({ ...DEFAULT_COLORS, ...parseTheme(user.theme) }));

  // Live preview: the whole system takes the new colours as they are picked.
  const change = (k: keyof Colors, v: string) => {
    const next = { ...colors, [k]: v };
    setColors(next);
    setSaved(false);
    applyTheme(next);
  };
  const usePreset = (c: Colors) => {
    setColors(c);
    setSaved(false);
    applyTheme(c);
  };
  const save = () =>
    act.run(() => api('PUT', '/theme', colors)).then((ok) => {
      if (ok) setSaved(true);
    });
  const reset = () => {
    setColors(DEFAULT_COLORS);
    setSaved(false);
    applyTheme(null);
    act.run(() => api('PUT', '/theme', {})).then((ok) => {
      if (ok) setSaved(true);
    });
  };

  return (
    <>
      <PageHead title={t('theme_title')} sub={t('theme_sub')} />
      <div className="card stack">
        <h3>{t('theme_presets')}</h3>
        <div className="row wrap">
          {PRESETS.map((p) => (
            <button key={p.key} className="btn ghost" onClick={() => usePreset(p.colors)}>
              <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 4, background: p.colors.accent, border: '1px solid var(--line)', marginRight: 6, verticalAlign: 'middle' }} />
              {t(p.key)}
            </button>
          ))}
        </div>
        {THEME_TOKENS.map((k) => (
          <Field key={k} label={t(LABEL[k])}>
            <input type="color" value={colors[k]} onChange={(e) => change(k, e.target.value)} />
          </Field>
        ))}
        <ErrorLine text={act.error} />
        <div className="row wrap">
          <button className="btn primary" onClick={save} disabled={act.busy}>{t('theme_save')}</button>
          <button className="btn ghost" onClick={reset} disabled={act.busy}>{t('theme_reset')}</button>
          {saved && <span className="muted">{t('theme_saved')}</span>}
        </div>
      </div>
    </>
  );
}
