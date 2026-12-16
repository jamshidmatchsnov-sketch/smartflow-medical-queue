#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const APPS = [
  { name: 'mobile_app', dir: path.join(rootDir, 'mobile_app') },
  { name: 'web_admin', dir: path.join(rootDir, 'web_admin') },
];

function flattenKeys(obj, prefix = '') {
  const result = {};
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(result, flattenKeys(v, full));
    } else {
      result[full] = v;
    }
  }
  return result;
}

function collectSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

let hasError = false;

for (const app of APPS) {
  const uzPath = path.join(app.dir, 'src', 'locales', 'uz.json');
  const ruPath = path.join(app.dir, 'src', 'locales', 'ru.json');

  const uz = flattenKeys(JSON.parse(fs.readFileSync(uzPath, 'utf8')));
  const ru = flattenKeys(JSON.parse(fs.readFileSync(ruPath, 'utf8')));

  const uzKeys = new Set(Object.keys(uz));
  const ruKeys = new Set(Object.keys(ru));

  const missingInRu = [...uzKeys].filter((k) => !ruKeys.has(k));
  const missingInUz = [...ruKeys].filter((k) => !uzKeys.has(k));
  const emptyUz = [...uzKeys].filter((k) => typeof uz[k] !== 'string' || !uz[k].trim());
  const emptyRu = [...ruKeys].filter((k) => typeof ru[k] !== 'string' || !ru[k].trim());

  // Static t('key') call verification
  const srcDir = path.join(app.dir, 'src');
  const files = collectSourceFiles(srcDir);
  const missingUsed = [];
  const callRegex = /\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]\s*[,)]/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    let match;
    while ((match = callRegex.exec(content)) !== null) {
      const key = match[1];
      if (!uzKeys.has(key) || !ruKeys.has(key)) {
        missingUsed.push({ file: path.relative(rootDir, file), key });
      }
    }
  }

  console.log(`\n[${app.name}] uz=${uzKeys.size} keys, ru=${ruKeys.size} keys`);
  if (missingInRu.length) {
    hasError = true;
    console.error(`  ❌ Missing in ru.json (${missingInRu.length}):`, missingInRu.join(', '));
  }
  if (missingInUz.length) {
    hasError = true;
    console.error(`  ❌ Missing in uz.json (${missingInUz.length}):`, missingInUz.join(', '));
  }
  if (emptyUz.length) {
    hasError = true;
    console.error(`  ❌ Empty values in uz.json:`, emptyUz.join(', '));
  }
  if (emptyRu.length) {
    hasError = true;
    console.error(`  ❌ Empty values in ru.json:`, emptyRu.join(', '));
  }
  if (missingUsed.length) {
    hasError = true;
    console.error(`  ❌ Raw/missing i18n keys referenced in code (${missingUsed.length}):`);
    for (const m of missingUsed) {
      console.error(`     - ${m.file}: t('${m.key}')`);
    }
  }
  if (!missingInRu.length && !missingInUz.length && !emptyUz.length && !emptyRu.length && !missingUsed.length) {
    console.log(`  ✅ All keys synced, non-empty, and zero raw i18n keys in code!`);
  }
}

if (hasError) {
  process.exit(1);
}
console.log('\n✅ i18n:check passed for mobile_app and web_admin!');

