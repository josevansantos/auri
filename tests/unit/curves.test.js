import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MAX_CUSTOM, addCustomCurves, parseCurveFile } from '../../src/curves.js';
import { BUILTIN_CURVES } from '../../src/data/presets.js';
import { SITE_TAG, encodeBlock, peakDb } from '../../src/dsp.js';

const template = readFileSync(new URL('../../src/modelo-curva.json', import.meta.url), 'utf8');
const edit = (fn) => { const f = JSON.parse(template); fn(f); return JSON.stringify(f); };

test('o arquivo modelo importa, completa 10 bandas e não clipa', () => {
  const [curve] = addCustomCurves([], parseCurveFile(template));
  assert.equal(curve.name, 'Minha curva');
  assert.equal(encodeBlock(curve).length, 220);
  assert.ok(peakDb(curve) <= 0);
});

test('erros apontam o campo', () => {
  const bad = (fn, re) => assert.throws(() => parseCurveFile(edit(fn)), re);
  assert.throws(() => parseCurveFile('{'), /JSON válido/);
  assert.throws(() => parseCurveFile('null'), /formato/);
  bad((f) => { f.versao = 2; }, /versao/);
  bad((f) => { f.curvas = []; }, /curvas/);
  bad((f) => { f.curvas[0].nome = ' '; }, /nome/);
  bad((f) => { f.curvas[0].preamp = 3; }, /preamp/);
  bad((f) => { f.curvas[0].alvo = 'x'; }, /alvo/);
  bad((f) => { f.curvas[0].filtros[1].freq = '1000'; }, /filtro 2: "freq"/);
  bad((f) => { f.curvas[0].filtros[0].tipo = 'LP'; }, /filtro 1: "tipo"/);
  bad((f) => { f.curvas[0].filtros = Array(11).fill(f.curvas[0].filtros[0]); }, /1 a 10/);
  bad((f) => { f.curvas.push(f.curvas[0]); }, /mais de uma vez/);
});

test('tags são únicas e nunca colidem com oficiais nem com a do site', () => {
  const file = edit((f) => {
    f.curvas = Array.from({ length: MAX_CUSTOM }, (_, i) => ({ ...f.curvas[0], nome: `C${i}` })); // mesmo conteúdo: pior caso
  });
  const tags = [...BUILTIN_CURVES, ...addCustomCurves([], parseCurveFile(file))].map((c) => c.tag);
  assert.equal(new Set([...tags, SITE_TAG]).size, 11 + MAX_CUSTOM + 1);
  assert.ok(tags.every((t) => t > 0 && t < 255));
});

test('mesma curva tem a mesma tag; curva editada muda de tag e substitui a antiga', () => {
  const first = addCustomCurves([], parseCurveFile(template));
  assert.equal(addCustomCurves([], parseCurveFile(template))[0].tag, first[0].tag);
  assert.equal(addCustomCurves(first, parseCurveFile(template))[0].tag, first[0].tag);
  for (let i = 1; i <= 200; i++) { // cobre também os casos em que o CRC cairia na mesma tag
    const edited = addCustomCurves(first, parseCurveFile(edit((f) => { f.curvas[0].preamp = -5 - i / 100; })));
    assert.equal(edited.length, 1);
    assert.notEqual(edited[0].tag, first[0].tag);
  }
});

test('não deixa usar o nome de uma curva oficial', () => {
  const file = edit((f) => { f.curvas[0].nome = 'natural'; });
  assert.throws(() => addCustomCurves([], parseCurveFile(file)), /oficial/);
});

test('põe os cortes antes dos reforços', () => {
  const [curve] = parseCurveFile(edit((f) => { f.curvas[0].filtros.reverse(); }));
  const gains = curve.bands.map((b) => b.gain);
  assert.ok(gains.indexOf(5.6) > gains.findLastIndex((g) => g <= 0));
});

test('reimportar o limite de curvas, todas editadas, mantém as tags únicas e novas', () => {
  const full = (preamp) => parseCurveFile(edit((f) => {
    f.curvas = Array.from({ length: MAX_CUSTOM }, (_, i) => ({ ...f.curvas[0], nome: `C${i}`, preamp }));
  }));
  const before = addCustomCurves([], full(-5));
  const after = addCustomCurves(before, full(-6));
  assert.equal(new Set([...before, ...after].map((c) => c.tag)).size, 2 * MAX_CUSTOM);
  // Só a primeira muda; a última, intacta, precisa manter a própria tag.
  const [a, ...rest] = full(-5);
  const mixed = addCustomCurves(before, [{ ...a, preamp: -7 }, ...rest]);
  assert.equal(new Set(mixed.map((c) => c.tag)).size, MAX_CUSTOM);
  assert.equal(mixed.at(-1).tag, before.at(-1).tag);
});
