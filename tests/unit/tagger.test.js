import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_CURVES } from '../../src/data/presets.js';
import { SITE_TAG, encodeReports, readTagCommand, saveCommand } from '../../src/dsp.js';
import { createTagger } from '../../src/tagger.js';

const ID = 0xcb;
const harman = BUILTIN_CURVES.find((c) => c.id === 'harman');
const send = (tag, reports) => reports.map((r) => [...tag(ID, r)]);
const siteWrite = (curve) => [...encodeReports(curve), saveCommand(SITE_TAG)];

test('o site passa a gravar cada curva oficial com a etiqueta dela, sem mudar a equalização', () => {
  const tag = createTagger(BUILTIN_CURVES);
  for (const curve of BUILTIN_CURVES) {
    const sent = send(tag, siteWrite(curve));
    assert.deepEqual(sent.slice(0, 9), encodeReports(curve).map((r) => [...r]), curve.name);
    assert.deepEqual(sent[9], [...saveCommand(curve.tag)], curve.name);
  }
});

test('curva desconhecida, incompleta ou fora de ordem mantém a etiqueta do site', () => {
  const last = (reports) => send(createTagger(BUILTIN_CURVES), reports).at(-1);
  const site = [...saveCommand(SITE_TAG)];
  const full = siteWrite(harman);
  assert.deepEqual(last(siteWrite({ ...harman, preamp: -1 })), site);
  assert.deepEqual(last(full.filter((_, i) => i !== 4)), site);
  assert.deepEqual(last([full[1], full[0], ...full.slice(2)]), site);
  assert.deepEqual(last([saveCommand(SITE_TAG)]), site);
});

test('uma sequência ruim não afeta a gravação seguinte', () => {
  const tag = createTagger(BUILTIN_CURVES);
  send(tag, siteWrite(harman).slice(3));
  assert.deepEqual(send(tag, siteWrite(harman)).at(-1), [...saveCommand(harman.tag)]);
});

test('não toca em outros comandos nem em outros reports', () => {
  const tag = createTagger(BUILTIN_CURVES);
  send(tag, encodeReports(harman));
  assert.deepEqual([...tag(ID, readTagCommand())], [...readTagCommand()]);
  assert.deepEqual([...tag(ID, saveCommand(200))], [...saveCommand(200)]);
  assert.deepEqual([...tag(1, saveCommand(SITE_TAG))], [...saveCommand(SITE_TAG)]);
});

test('aceita ArrayBuffer e DataView, como o WebHID', () => {
  const tag = createTagger(BUILTIN_CURVES);
  for (const r of encodeReports(harman)) tag(ID, r.buffer);
  assert.deepEqual([...tag(ID, new DataView(saveCommand(SITE_TAG).buffer))], [...saveCommand(harman.tag)]);
});
