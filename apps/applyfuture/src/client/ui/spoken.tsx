// Words in other letters than the page's, so that a voice reads them in the language they are in.
/** What is spoken there. */
export const spoken = (country: string) => new Intl.Locale(`und-${country}`).maximize().language;

const OTHER_LETTERS = /((?:[^\p{sc=Latin}\p{sc=Cyrillic}\p{sc=Common}]\p{sc=Common}*)*[^\p{sc=Latin}\p{sc=Cyrillic}\p{sc=Common}])/u;
export const Spoken = ({ text, country }: { text: string; country: string }) => text.split(OTHER_LETTERS).map((x, i) => (i % 2 ? <span key={i} lang={spoken(country)}>{x}</span> : x));
