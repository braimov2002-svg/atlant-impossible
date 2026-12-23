// Which programs have crashed on this Mac and on the phone it plays, and where: node test/crashes.mjs
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const from = join(homedir(), 'Library/Logs/DiagnosticReports');
const files = existsSync(from) ? readdirSync(from).filter((x) => x.endsWith('.ips')).map((x) => join(from, x)).sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs) : [];
const count = {};
for (const file of files) {
  try {
    const text = readFileSync(file, 'utf8');
    const it = JSON.parse(text.slice(text.indexOf('\n') + 1));
    const name = it.procName ?? '?';
    count[name] = (count[name] ?? 0) + 1;
    // Of the pages and of the app all is told, of the phone's own servants only that they fell.
    if (count[name] > 2 || !/^App$|WebKit|WebContent|Safari|Preview/.test(name)) continue;
    const at = (it.threads?.[it.faultingThread]?.frames ?? []).slice(0, 12).map((f) => f.symbol ?? it.usedImages?.[f.imageIndex]?.name ?? '?');
    console.log(`${it.captureTime} ${name}: ${JSON.stringify(it.exception ?? {})} ${JSON.stringify(it.termination ?? {})}\n  ${at.join('\n  ')}`);
  } catch (e) {
    console.log(`${file}: ${e.message}`);
  }
}
console.log(`crashed: ${Object.entries(count).map(([name, n]) => `${name} ${n}`).join(', ') || 'nothing'}`);
