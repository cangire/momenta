import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const mobileReadme = await readFile(new URL('../apps/mobile/README.md', import.meta.url), 'utf8');
const rootReadme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

test('mobile setup instructions use the pnpm workspace commands', () => {
  assert.match(mobileReadme, /pnpm install/);
  assert.match(mobileReadme, /pnpm dev/);
  assert.doesNotMatch(mobileReadme, /\bnpm install\b|\bnpx expo start\b|reset-project/);
});

test('server test instructions name the local Deno 2 requirement', () => {
  assert.match(rootReadme, /Deno 2/);
  assert.match(rootReadme, /pnpm test:server/);
});
