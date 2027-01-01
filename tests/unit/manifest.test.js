import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url)));

test('a versão é a mesma no manifest e no package.json', () => {
  assert.equal(read('src/manifest.json').version, read('package.json').version);
});

test('a extensão não pede permissões e só age no site da Kuba', () => {
  const manifest = read('src/manifest.json');
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.content_scripts.flatMap((s) => s.matches), ['https://equalizador.kuba.audio/*']);
});
