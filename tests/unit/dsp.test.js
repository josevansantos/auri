import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BUILTIN_CURVES } from '../../src/data/presets.js';
import { biquad, encodeBlock, encodeReports, parseTagReport, peakDb, responseDb, saveCommand } from '../../src/dsp.js';

// Gerado executando o código original do site da Kuba.
const site = JSON.parse(readFileSync(new URL('./fixtures/site-blobs.json', import.meta.url)));

test('as 11 curvas oficiais geram os mesmos bytes que o site', () => {
  assert.equal(BUILTIN_CURVES.length, 11);
  assert.deepEqual(BUILTIN_CURVES.map((c) => c.id).sort(), Object.keys(site).sort());
  for (const c of BUILTIN_CURVES) assert.equal(Buffer.from(encodeBlock(c)).toString('hex'), site[c.id], c.name);
});

test('os reports têm índice + 30 bytes e remontam o bloco', () => {
  const reports = encodeReports(BUILTIN_CURVES[0]);
  assert.equal(reports.length, 9);
  assert.deepEqual(reports.map((r) => [r.length, r[0]]), reports.map((_, i) => [31, i]));
  const joined = Buffer.concat(reports.map((r) => r.subarray(1)));
  const block = encodeBlock(BUILTIN_CURVES[0]);
  assert.deepEqual(joined.subarray(0, block.length), Buffer.from(block));
  assert.ok(joined.subarray(block.length).every((b) => b === 0));
});

test('comando de salvar leva a tag da curva', () => {
  assert.deepEqual([...saveCommand(101)], [0x01, 0x65, 0x00, 0x01, 0xff]); // o que o site envia
  assert.deepEqual([...saveCommand(168)], [0x01, 168, 0x00, 0x01, 0xff]);
});

test('só aceita como tag a resposta 0x80 no report 0xCB', () => {
  assert.equal(parseTagReport(0xcb, Uint8Array.of(0x80, 168, 0)), 168);
  assert.equal(parseTagReport(0xcb, Uint8Array.of(0x01, 168)), null);
  assert.equal(parseTagReport(0x01, Uint8Array.of(0x80, 168)), null);
});

test('shelves aplicam o ganho no lado certo e são estáveis', () => {
  const at = (type, f) => responseDb([{ type, freq: 1000, gain: 6, q: 0.7 }], f);
  assert.ok(Math.abs(at('LS', 20) - 6) < 0.1 && Math.abs(at('LS', 20000)) < 0.1);
  assert.ok(Math.abs(at('HS', 20000) - 6) < 0.1 && Math.abs(at('HS', 20)) < 0.1);
  for (const type of ['PK', 'LS', 'HS']) assert.ok(Math.abs(biquad({ type, freq: 9000, gain: -12, q: 0.1 }).a2) < 1);
});

test('nenhuma curva oficial estoura em nenhum ponto da cadeia', () => {
  for (const c of BUILTIN_CURVES) assert.ok(peakDb(c) <= 0, `${c.name}: ${peakDb(c)}`);
});

test('filtros não usados vão como identidade exata', () => {
  const block = encodeBlock({ preamp: 0, bands: [{ type: 'PK', freq: 1000, gain: -3, q: 1 }] });
  assert.equal(Buffer.from(block.subarray(38, 58)).toString('hex'), `00000008${'00'.repeat(16)}`);
});
