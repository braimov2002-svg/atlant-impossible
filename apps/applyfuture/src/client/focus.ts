// What has the focus may go from the page: a row is taken out of its list, a photograph out of its paper. The keys and
// the screen reader then go on beside it, or at the heading of its part, not at the top of everything.
const BESIDE = 'a[href], button:not(:disabled), summary';
const inside = (n: Node | null) => (!(n instanceof HTMLElement) ? null : n.matches(BESIDE) ? n : n.querySelector<HTMLElement>(BESIDE));

let last: Element | null = null;
document.addEventListener('focusin', (e) => void (last = e.target as Element));

new MutationObserver((changes) => {
  // Not every browser tells of a focus that a script has set while the window was behind another one.
  const at = document.activeElement;
  if (at && at !== document.body) last = at;
  if (!last || last.isConnected) return;
  const gone = last;
  last = null;
  const cut = changes.find((c) => [...c.removedNodes].some((n) => n.contains(gone)));
  // A page that knows a better place goes first.
  setTimeout(() => {
    if (!cut || document.activeElement !== document.body) return;
    const from = cut.target as Element;
    const row = inside(cut.nextSibling) ?? inside(cut.previousSibling);
    if (row?.isConnected && !gone.closest('dialog')) return row.focus({ preventScroll: true });
    const head = (from.closest('section, dialog, #main') ?? document.getElementById('main'))?.querySelector<HTMLElement>('h1, h2, h3');
    if (!head) return;
    head.tabIndex = -1;
    head.focus({ preventScroll: true });
  }, 100);
}).observe(document.body, { childList: true, subtree: true });

// Safari may keep what follows an answer of the server waiting until the page hears of something, and text put in without a key
// (filled in by the browser, dictated, suggested) is such news: the page was then drawn with the old value over the text before
// the field had heard of it. Asked before the text goes in, the page does what is waiting first.
document.addEventListener('beforeinput', () => {}, true);
