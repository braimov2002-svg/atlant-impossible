// Writes src/client/ui/icons.ts: the shapes of the icons the app uses, taken from
// Phosphor Icons 2.1 (MIT). To add one, put its name into the list and run
//   node scripts/pick-icons.mjs <folder of the @phosphor-icons/core package>
// 'name/fill' is the filled variant, for things that are switched on.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const NAMES = `
house house/fill graduation-cap graduation-cap/fill paper-plane-tilt paper-plane-tilt/fill files files/fill user-circle user-circle/fill
bell bell/fill chat-circle-text chat-circle-text/fill gear gear/fill tray tray/fill users-three users-three/fill list squares-four squares-four/fill
file-text file-pdf file-image image camera scan upload-simple download-simple paperclip folder-simple cloud-arrow-up
identification-card user-focus certificate student exam book-open translate stamp seal-check signature handshake bank coins suitcase heartbeat gavel baby palette
envelope-simple envelope-open phone telegram-logo globe globe-simple map-pin buildings buildings/fill airplane-tilt
magnifying-glass sliders-horizontal funnel sort-ascending bookmark-simple bookmark-simple/fill star star/fill
check checks check-circle check-circle/fill x x-circle x-circle/fill plus minus warning warning/fill warning-circle warning-circle/fill info info/fill question question/fill prohibit
clock clock-countdown calendar-blank calendar-check hourglass hourglass-medium
caret-right caret-left caret-down caret-up arrow-left arrow-right arrow-up-right arrow-clockwise arrow-counter-clockwise arrows-clockwise swap
copy link share-network printer truck package pencil-simple note-pencil trash eye eye-slash lock-simple lock-key key shield-check
sun moon circle-half sign-out sign-in user user-plus users dots-three dots-three-vertical
device-mobile desktop windows-logo apple-logo android-logo linux-logo qr-code
chart-bar chart-line-up clipboard-text list-checks list-magnifying-glass database plug wifi-slash flag confetti push-pin video-camera crop crosshair lightbulb percent
arrow-square-out signpost path bell-ringing hand-coins wallet calendar-x calendar-plus seal-question check-square square ranking megaphone article link-break
`.trim().split(/\s+/);

const root = fileURLToPath(new URL('..', import.meta.url));
const from = `${process.argv[2] ?? `${root}../../node_modules/@phosphor-icons/core`}/assets`;
const lines = [...new Set(NAMES)].map((id) => {
  const [name, weight = 'regular'] = id.split('/');
  const file = `${from}/${weight}/${name}${weight === 'regular' ? '' : `-${weight}`}.svg`;
  if (!existsSync(file)) throw new Error(`no such icon: ${id}`);
  const svg = readFileSync(file, 'utf8');
  const shapes = [...svg.matchAll(/<(\w+)[^>]*?>/g)].map((m) => m[1]).filter((t) => t !== 'svg');
  if (shapes.some((t) => t !== 'path')) throw new Error(`${id} is not made of paths`);
  return `  '${id}': '${[...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('')}',`;
});
writeFileSync(
  `${root}src/client/ui/icons.ts`,
  `// Written by scripts/pick-icons.mjs from Phosphor Icons (MIT, phosphoricons.com). Do not edit.\nexport const ICONS = {\n${lines.join('\n')}\n} as const;\nexport type IconName = keyof typeof ICONS;\n`,
);
console.log(`${lines.length} icons`);
