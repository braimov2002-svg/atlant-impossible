/** The letter A with a path in its middle that opens upwards. Drawn in one piece, so it takes any colour. */
export const MARK = 'M206 76H306L466 440H374L339 362H306L279 168Q256 138 233 168L206 362H173L138 440H46Z';

export function Sign({ size = 34, color = 'var(--main)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="28 30 456 456" aria-hidden="true" className="sign">
      <path d={MARK} fill={color} stroke={color} strokeWidth="20" strokeLinejoin="round" />
    </svg>
  );
}
/** The name is always written in full and in one word. */
export function Logo({ size = 34 }: { size?: number }) {
  return <span className="logo"><Sign size={size} color="var(--logo)" /><span translate="no">ApplyFuture</span></span>;
}

/** For the good news and the first page: the sign, large, with the way up through its middle. */
export function Summit({ className = '' }: { className?: string }) {
  return (
    <svg className={`summit ${className}`} viewBox="28 30 456 456" aria-hidden="true">
      <path d={MARK} fill="var(--brand-2)" stroke="var(--brand-2)" strokeWidth="20" strokeLinejoin="round" />
      <path className="summit-way" d="M256 484V206" pathLength="1" />
      <circle className="summit-top" cx="256" cy="200" r="13" />
    </svg>
  );
}
