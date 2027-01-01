import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_CURVES } from '../../src/data/presets.js';
import { openCable, readTag, writeCurve } from '../../src/device.js';

/** Cabo simulado: guarda a tag do último salvamento e a devolve, como o CB1100AU. */
class FakeCable extends EventTarget {
  vendorId = 0x3302; productId = 0x8902; opened = false; tag = 101; sent = []; mute = 0;
  async open() { this.opened = true; }
  async sendReport(id, data) {
    this.sent.push([...data]);
    if (data.length === 5 && data[0] === 1) this.tag = data[1];
    if (data[0] === 0x80 && this.mute-- <= 0) {
      const bytes = new Uint8Array(31); bytes.set([0x80, this.tag]);
      queueMicrotask(() => this.dispatchEvent(
        Object.assign(new Event('inputreport'), { reportId: id, data: new DataView(bytes.buffer) })));
    }
  }
}
const harman = BUILTIN_CURVES.find((c) => c.id === 'harman');

test('grava os 9 blocos, salva e confirma a tag', async () => {
  const cable = new FakeCable();
  assert.equal(await readTag(cable), 101);
  assert.equal(await writeCurve(cable, harman), harman.tag);
  const writes = cable.sent.slice(1);
  assert.deepEqual(writes.slice(0, 9).map((r) => r[0]), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(writes[9], [1, harman.tag, 0, 1, 0xff]);
});

test('repete a leitura e desiste com null se o cabo não responder', async () => {
  const cable = new FakeCable();
  cable.mute = 1;
  assert.equal(await readTag(cable, { timeout: 5 }), 101);
  cable.mute = 99;
  assert.equal(await readTag(cable, { timeout: 5 }), null);
});

test('abre o cabo autorizado e só pede escolha quando solicitado', async () => {
  const cable = new FakeCable();
  assert.equal(await openCable({ getDevices: async () => [cable] }), cable);
  assert.ok(cable.opened);
  assert.equal(await openCable({ getDevices: async () => [] }), null);
  assert.equal(await openCable({ getDevices: async () => [], requestDevice: async () => [cable] }, { ask: true }), cable);
});
