#!/usr/bin/env node
/**
 * Materialises the PWA icon binaries from tools/icons.b64.json into public/.
 *
 * Why this exists: the artwork is real PNG/ICO binary, and the tooling this
 * project is edited through can only commit text. The bytes therefore live in
 * tools/icons.b64.json as base64 and are written out to disk here, right before
 * Vite reads public/. Every payload carries a sha256 so a corrupted blob fails
 * loudly instead of silently shipping a broken icon.
 *
 * Runs automatically via the predev / prebuild scripts. Safe to run by hand,
 * and idempotent: files that already match their hash are left untouched.
 *
 * To change the artwork: edit tools/make_icons.py, regenerate the PNG/ICO files
 * into public/, then re-encode them into tools/icons.b64.json.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'tools/icons.b64.json'), 'utf8'));

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

let written = 0;
let current = 0;

for (const [relativePath, entry] of Object.entries(manifest.files)) {
  const bytes = Buffer.from(entry.b64, 'base64');
  const digest = sha256(bytes);

  if (digest !== entry.sha256) {
    throw new Error(
      `${relativePath}: payload hash ${digest} does not match the recorded ${entry.sha256}`,
    );
  }

  const target = resolve(root, relativePath);

  if (existsSync(target) && sha256(readFileSync(target)) === digest) {
    current += 1;
    continue;
  }

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  written += 1;
}

const total = Object.keys(manifest.files).length;
console.log(`icons: ${written} written, ${current} already current (${total} total)`);
