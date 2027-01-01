import { REPORT_ID, SITE_TAG, encodeBlock, encodeReports, saveCommand } from './dsp.js';

const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const bytesOf = (data) =>
  ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);

/**
 * Acompanha os reports que o site da Kuba envia e troca a etiqueta 101 pela da curva enviada.
 * A equalização nunca muda. Só troca quando os 9 reports de dados são exatamente os de uma curva
 * conhecida; em qualquer outro caso o report sai como veio.
 */
export function createTagger(curves) {
  const known = new Map(curves.map((curve) => [encodeBlock(curve).join(), curve.tag]));
  const [first] = encodeReports(curves[0]);
  const siteSave = saveCommand(SITE_TAG);
  let block = [];
  let next = 0;

  return (reportId, data) => {
    if (reportId !== REPORT_ID) return data;
    const bytes = bytesOf(data);
    if (bytes.length === first.length) {
      if (bytes[0] === 0) {
        block = [];
        next = 0;
      }
      next = bytes[0] === next ? next + 1 : -1; // fora de ordem: invalida até o próximo report 0
      block.push(...bytes.subarray(1));
      return data;
    }
    if (next !== 9 || !same(bytes, siteSave)) return data;
    const tag = known.get(block.slice(0, encodeBlock(curves[0]).length).join());
    return tag === undefined ? data : saveCommand(tag);
  };
}
