// The strings Turbo Reader shows, and how far each language in src/locales/ covers
// them. Ported from Porter's, itself modelled on Kitab's
// tools/check_i18n.py. Run with Node 22.6 or newer:
//
//   npm run check:i18n                    completeness of every language
//   npm run check:i18n -- bn              the strings bn is missing
//   npm run check:i18n -- --fill bn       add bn's missing strings, blank, in code order
//   npm run check:i18n -- --new ko 한국어  start a new language
//   npm run check:i18n -- --strict        also fail on strings no longer in the code (CI)
//   npm run check:i18n -- --keys          every string, as JSON
//
// Strings come from t('…'), tn(n, '…', '…'), tx('…', …), m('…') and
// titled('…', id) (keymap.ts, which translates its label) in src/.
// A translation must keep the same {placeholders} as its English, and every
// file needs "@language". Those two always fail the check.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const LOCALES = join(ROOT, 'src', 'locales');
const RTL = new Set(['ar', 'ur', 'fa', 'he', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb']);
const META = ['@language', '@translators', '@direction'];

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path, ext);
    return ext.test(name) ? [path] : [];
  });
}

/** A JS or Rust string literal's body, unescaped. */
function unescape(body: string): string {
  return body.replace(/\\(.)/g, (_, c: string) => ({ n: '\n', t: '\t' })[c] ?? c);
}

const STR = String.raw`(?:'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)")`;
const lit = (m: RegExpMatchArray, i: number) => unescape(m[i] ?? m[i + 1]);

/** Every string to translate, in the order the code first uses it. */
function extract(): Map<string, string> {
  const found = new Map<string, string>(); // English -> where it's from
  const add = (en: string, where: string) => {
    if (en.trim() && !found.has(en)) found.set(en, where);
  };

  for (const path of files(join(ROOT, 'src'), /\.(ts|tsx)$/)) {
    if (path.endsWith(join('lib', 'i18n.ts'))) continue;
    const src = readFileSync(path, 'utf8');
    const where = relative(ROOT, path).replace(/\\/g, '/');
    // t('…'), m('…'), tx('…', {…}), titled('…', id): the first argument.
    for (const m of src.matchAll(new RegExp(String.raw`\b(?:t|m|tx|titled)\(\s*` + STR, 'g'))) add(lit(m, 1), where);
    // tn(count, '…one', '…other')
    for (const m of src.matchAll(new RegExp(String.raw`\btn\(\s*[^,]+?,\s*` + STR + String.raw`\s*,\s*` + STR, 'g'))) {
      add(lit(m, 1), where);
      add(lit(m, 3), where);
    }
  }

  return found;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

function readCatalog(code: string): Record<string, string> {
  return JSON.parse(readFileSync(join(LOCALES, `${code}.json`), 'utf8'));
}

function writeCatalog(code: string, data: Record<string, string>) {
  writeFileSync(join(LOCALES, `${code}.json`), JSON.stringify(data, null, 2) + '\n');
}

function codes(): string[] {
  if (!existsSync(LOCALES)) return [];
  return readdirSync(LOCALES)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'en.json')
    .map((f) => f.slice(0, -5))
    .sort();
}

/** Meta keys first, then the code's order, then anything no longer used (kept, so a rename loses nothing). */
function ordered(data: Record<string, string>, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of META) if (k in data) out[k] = data[k];
  for (const k of keys) out[k] = data[k] ?? '';
  for (const k of Object.keys(data)) if (!(k in out)) out[k] = data[k];
  return out;
}

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const strings = extract();
const keys = [...strings.keys()];

if (args[0] === '--keys') {
  console.log(JSON.stringify(keys, null, 2));
  process.exit(0);
}

if (args[0] === '--new') {
  const [, code, name] = args;
  if (!code || !name) throw new Error('Usage: --new <code> "<name in its own language>"');
  if (existsSync(join(LOCALES, `${code}.json`))) throw new Error(`${code}.json already exists`);
  const data: Record<string, string> = { '@language': name, '@translators': '' };
  if (RTL.has(code.split('-')[0])) data['@direction'] = 'rtl';
  writeCatalog(code, ordered(data, keys));
  console.log(`Started src/locales/${code}.json with ${keys.length} strings to translate.`);
  process.exit(0);
}

if (args[0] === '--fill') {
  const code = args[1];
  writeCatalog(code, ordered(readCatalog(code), keys));
  console.log(`src/locales/${code}.json now lists every string; blanks show in English until translated.`);
  process.exit(0);
}

let failed = false;
const only = args.find((a) => !a.startsWith('--'));
for (const code of only ? [only] : codes()) {
  const data = readCatalog(code);
  const problems: string[] = [];
  if (!data['@language']) problems.push('no "@language" (its name in its own language)');
  if (RTL.has(code.split('-')[0]) && data['@direction'] !== 'rtl') problems.push('"@direction": "rtl" is missing');
  for (const [en, value] of Object.entries(data)) {
    if (en.startsWith('@') || !value) continue;
    if (placeholders(en) !== placeholders(value)) problems.push(`placeholders differ: "${en}" -> "${value}"`);
  }
  const missing = keys.filter((k) => !data[k]);
  const unused = Object.keys(data).filter((k) => !k.startsWith('@') && !strings.has(k));
  const done = keys.length - missing.length;
  const pct = keys.length ? Math.floor((done / keys.length) * 100) : 100;
  console.log(
    `${code.padEnd(6)} ${String(data['@language'] ?? '?').padEnd(20)} ${String(pct).padStart(3)}%  ${done}/${keys.length}` +
      (missing.length ? `, ${missing.length} missing` : '') +
      (unused.length ? `, ${unused.length} unused` : '')
  );
  if (only) for (const k of missing) console.log(`  missing (${strings.get(k)}): ${k}`);
  for (const p of problems) console.log(`  ERROR ${p}`);
  if (strict) for (const k of unused) console.log(`  unused (the English changed or was removed): ${k}`);
  if (problems.length || (strict && unused.length)) failed = true;
}
if (!codes().length) console.log(`No languages yet. ${keys.length} strings to translate.`);
process.exit(failed ? 1 : 0);
