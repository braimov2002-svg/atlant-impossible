/** The sign: a letter A drawn as a line of the map, with a station on its bar. */
export function Sign({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="56 78 400 368" aria-hidden="true" className="sign">
      <path d="M172 322H340" fill="none" stroke="var(--link)" strokeWidth="42" />
      <path d="M92 410 224 121a35 35 0 0 1 64 0l132 289" fill="none" stroke="var(--glaze)" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="256" cy="322" r="47" fill="var(--paper)" stroke="var(--link)" strokeWidth="36" />
    </svg>
  );
}
export function Logo({ size = 36 }: { size?: number }) {
  return <span className="logo"><Sign size={size} /><span>Atlant Apply</span></span>;
}
