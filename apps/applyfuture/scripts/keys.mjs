// Makes the secrets a new installation needs and writes them to the file given:
//   node apps/applyfuture/scripts/keys.mjs /safe/place/apply-keys.json
//   npx wrangler secret bulk /safe/place/apply-keys.json --config apps/applyfuture/wrangler.jsonc
// Keep that file: without FILE_KEY nobody can ever read the students' documents again,
// and with it anybody who has the database can. It never belongs in the repository.
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes, randomInt, webcrypto } from 'node:crypto';

const file = process.argv[2];
if (!file) throw new Error('Say where to write the keys: node scripts/keys.mjs <file>');
if (existsSync(file)) throw new Error(`${file} is already there: its keys may be in use.`);

const { publicKey, privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
const code = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');

writeFileSync(
  file,
  JSON.stringify(
    {
      FILE_KEY: randomBytes(32).toString('base64'),
      SETUP_CODE: code,
      VAPID_PUBLIC: Buffer.from(await webcrypto.subtle.exportKey('raw', publicKey)).toString('base64url'),
      VAPID_PRIVATE: (await webcrypto.subtle.exportKey('jwk', privateKey)).d,
    },
    null, 2,
  ),
  { mode: 0o600 },
);
console.log(`written to ${file}`);
