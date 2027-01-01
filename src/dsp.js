// Protocolo do cabo do Auri (chip CB1100AU, família Walkplay, SchemeNo24).
//
// O EQ vai inteiro em um bloco: "EQ1#", tamanho, descritor, pré-amp linear (Q8.23), cinco
// coeficientes por banda (Q4.27, na ordem b0, b2, -a1, b1, -a2) e CRC-16. O bloco é dividido
// em 9 reports [índice, 30 bytes]. Depois, [1, tag, 0, 1, 0xFF] salva na memória do cabo.
//
// O cabo NÃO devolve o EQ gravado. A única coisa legível é a tag: [0x80, 0, 0, 0, 0xFF]
// responde [0x80, tag]. Por isso cada curva é gravada com uma tag própria.

export const VENDOR_ID = 0x3302;
export const PRODUCT_ID = 0x8902;
export const REPORT_ID = 0xcb;
export const BAND_COUNT = 10;
/** Tag que o site da Kuba, sem esta extensão, e o app Walkplay usam para qualquer curva. */
export const SITE_TAG = 101;

const SAMPLE_RATE = 96000;
const HEADER = [0x45, 0x51, 0x31, 0x23, 0xd6, 0x00, 0x00, 0x0a, 0x04, 0x05, 0x01, 0x0a, 0x00, 0x00];
const REPORTS = 9;
const PAYLOAD = 30;
const READ_TAG = 0x80;
/** Filtro desligado (identidade exata), usado para completar curvas com menos de 10 filtros. */
const OFF = { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };

/** Biquad RBJ normalizado por a0. */
export function biquad({ type, freq, gain, q }) {
  const A = 10 ** (gain / 40);
  const w = (2 * Math.PI * freq) / SAMPLE_RATE;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  if (type === 'PK') {
    const a0 = 1 + alpha / A;
    const b1 = (-2 * cos) / a0;
    return { b0: (1 + alpha * A) / a0, b1, b2: (1 - alpha * A) / a0, a1: b1, a2: (1 - alpha / A) / a0 };
  }
  if (type !== 'LS' && type !== 'HS') throw new Error(`Tipo de filtro desconhecido: ${type}`);
  // O high shelf é o low shelf espelhado: basta trocar o sinal do cosseno e de b1/a1.
  const k = type === 'LS' ? 1 : -1;
  const c = k * cos;
  const s = 2 * Math.sqrt(A) * alpha;
  const a0 = A + 1 + (A - 1) * c + s;
  return {
    b0: (A * (A + 1 - (A - 1) * c + s)) / a0,
    b1: (k * 2 * A * (A - 1 - (A + 1) * c)) / a0,
    b2: (A * (A + 1 - (A - 1) * c - s)) / a0,
    a1: (k * -2 * (A - 1 + (A + 1) * c)) / a0,
    a2: (A + 1 + (A - 1) * c - s) / a0,
  };
}

/** Resposta dos filtros em dB na frequência f, sem o pré-amp. */
export function responseDb(bands, f) {
  const w = (2 * Math.PI * f) / SAMPLE_RATE;
  const [c1, s1, c2, s2] = [Math.cos(w), Math.sin(w), Math.cos(2 * w), Math.sin(2 * w)];
  return bands.reduce((db, band) => {
    const { b0, b1, b2, a1, a2 } = biquad(band);
    const num = (b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2;
    const den = (1 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2;
    return db + 10 * Math.log10(num / den);
  }, 0);
}

/**
 * Maior nível atingido em qualquer ponto da cadeia, já com o pré-amp. Os filtros rodam em série,
 * então um reforço antes de um corte pode estourar no meio mesmo que a saída fique abaixo de 0 dB.
 */
export function peakDb({ bands, preamp }) {
  let peak = preamp;
  for (let f = 20; f <= 20000; f *= 1.01) {
    let level = preamp;
    for (const band of bands) {
      level += responseDb([band], f);
      peak = Math.max(peak, level);
    }
  }
  return peak;
}

export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc;
}

const int32le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

/** Bloco completo do EQ, com CRC. */
export function encodeBlock({ bands, preamp }) {
  if (bands.length > BAND_COUNT) throw new Error(`O cabo aceita no máximo ${BAND_COUNT} filtros.`);
  const sections = [...bands.map(biquad), ...Array(BAND_COUNT - bands.length).fill(OFF)];
  const out = [...HEADER, ...int32le(Math.round(10 ** (preamp / 20) * 2 ** 23))];
  for (const { b0, b1, b2, a1, a2 } of sections) {
    for (const v of [b0, b2, -a1, b1, -a2]) {
      const n = Math.round(v * 2 ** 27);
      if (!(n <= 0x7fffffff && n >= -0x80000000)) throw new Error('Filtro fora da faixa do DSP.');
      out.push(...int32le(n));
    }
  }
  const crc = crc16(out);
  out.push(crc & 255, crc >> 8);
  return Uint8Array.from(out);
}

export function encodeReports(curve) {
  const block = encodeBlock(curve);
  return Array.from({ length: REPORTS }, (_, i) => {
    const report = new Uint8Array(1 + PAYLOAD);
    report[0] = i;
    report.set(block.subarray(i * PAYLOAD, (i + 1) * PAYLOAD), 1);
    return report;
  });
}

export const saveCommand = (tag) => Uint8Array.of(0x01, tag, 0x00, 0x01, 0xff);
export const readTagCommand = () => Uint8Array.of(READ_TAG, 0x00, 0x00, 0x00, 0xff);
/** Tag contida em um report de entrada, ou null se ele for outra coisa. */
export const parseTagReport = (reportId, bytes) =>
  reportId === REPORT_ID && bytes.length >= 2 && bytes[0] === READ_TAG ? bytes[1] : null;
