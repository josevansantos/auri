import {
  PRODUCT_ID, REPORT_ID, VENDOR_ID,
  encodeReports, parseTagReport, readTagCommand, saveCommand,
} from './dsp.js';
import { hex, log } from './log.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function send(device, label, bytes) {
  log(`  → ${label.padEnd(12)} ${hex(bytes)}`);
  await device.sendReport(REPORT_ID, bytes);
}

export const isAuri = (d) => d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID;

/** Abre o cabo. Sem `ask`, só tenta um já autorizado e devolve null se não houver. */
export async function openCable(hid, { ask = false } = {}) {
  let device = (await hid.getDevices()).find(isAuri);
  if (!device && ask) {
    [device] = await hid.requestDevice({ filters: [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }] });
  }
  if (!device) return null;
  if (!device.opened) await device.open();
  return device;
}

async function askTag(device, timeout) {
  let onReport;
  let timer;
  const answer = new Promise((resolve) => {
    onReport = ({ reportId, data }) => {
      const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const tag = parseTagReport(reportId, bytes);
      if (reportId === REPORT_ID) log(`  ← ${'resposta'.padEnd(12)} ${hex(bytes)}`);
      if (tag !== null) resolve(tag);
    };
    timer = setTimeout(resolve, timeout, null);
    device.addEventListener('inputreport', onReport);
  });
  try {
    await send(device, 'ler etiqueta', readTagCommand());
    return await answer;
  } finally {
    clearTimeout(timer);
    device.removeEventListener('inputreport', onReport);
  }
}

/** Lê a tag da curva gravada no cabo. Devolve null se ele não responder. */
export async function readTag(device, { attempts = 3, timeout = 500 } = {}) {
  for (let i = 0; i < attempts; i++) {
    const tag = await askTag(device, timeout);
    if (tag !== null) return tag;
    log(`  sem resposta em ${timeout} ms (tentativa ${i + 1} de ${attempts})`);
  }
  return null;
}

/** Grava a curva na memória do cabo e devolve a tag lida de volta (null se não responder). */
export async function writeCurve(device, curve) {
  // Mesmos intervalos do site da Kuba.
  for (const [i, report] of encodeReports(curve).entries()) {
    await send(device, `dados ${i + 1}/9`, report);
    await sleep(16);
  }
  await sleep(150);
  await send(device, 'salvar', saveCommand(curve.tag));
  await sleep(200);
  return readTag(device);
}
