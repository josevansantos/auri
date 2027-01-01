import { MEASUREMENT } from './data/measurement.js';
import { responseDb } from './dsp.js';

const { f: FREQS, db: RAW, targets: TARGETS } = MEASUREMENT;
export const TARGET_NAMES = { jm1: 'Alvo JM-1', harman: 'Alvo Harman IE 2019' };

const [LO, HI, STEP] = [-20, 20, 5];
const PAD = { left: 34, right: 8, top: 6, bottom: 22 };
const TICKS = [[20, '20'], [50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k'], [20000, '20k']];

/** Medição do Auri + EQ, alinhada ao alvo pela média de 300 Hz a 3 kHz (como no site da Kuba). */
export function resultCurve(curve) {
  const target = TARGETS[curve.target];
  const raw = FREQS.map((f, i) => RAW[i] + responseDb(curve.bands, f));
  const mid = FREQS.flatMap((f, i) => (f >= 300 && f <= 3000 ? [raw[i] - target[i]] : []));
  const offset = mid.reduce((a, b) => a + b, 0) / mid.length;
  return raw.map((v) => v - offset);
}

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

const signed = (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
export const hz = (f) => (f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : `${Math.round(f)} Hz`);

export function drawChart(box, curve) {
  const { clientWidth: W, clientHeight: H } = box;
  const [w, h] = [W - PAD.left - PAD.right, H - PAD.top - PAD.bottom];
  if (w <= 0 || h <= 0) return;
  const x = (f) => PAD.left + (Math.log(f / 20) / Math.log(1000)) * w;
  const y = (db) => PAD.top + ((HI - db) / (HI - LO)) * h;
  const target = TARGETS[curve.target];
  const result = resultCurve(curve);
  const line = (values) => values.map((v, i) => `${i ? 'L' : 'M'}${x(FREQS[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('');

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Resposta de frequência do Auri com ${curve.name}` });
  const clip = el('clipPath', { id: 'plot-area' }, el('defs', {}, svg));
  el('rect', { x: PAD.left, y: PAD.top, width: w, height: h }, clip);
  for (let db = LO; db <= HI; db += STEP) {
    el('line', { class: 'grid', x1: PAD.left, x2: PAD.left + w, y1: y(db), y2: y(db) }, svg);
    if (db % 10 === 0) el('text', { x: PAD.left - 6, y: y(db) + 4, 'text-anchor': 'end' }, svg, db > 0 ? `+${db}` : db);
  }
  for (const [f, label] of TICKS) {
    el('line', { class: 'grid', x1: x(f), x2: x(f), y1: PAD.top, y2: PAD.top + h }, svg);
    if (f === 20000 && w < 480) continue; // colaria no rótulo de 10k
    el('text', { x: x(f), y: H - 6, 'text-anchor': f === 20000 ? 'end' : 'middle' }, svg, label);
  }
  const plot = el('g', { 'clip-path': 'url(#plot-area)' }, svg);
  el('path', { class: 'target', d: line(target) }, plot);
  el('path', { class: 'result', d: line(result) }, plot);

  const hover = el('g', { visibility: 'hidden' }, svg);
  const cross = el('line', { class: 'cross', y1: PAD.top, y2: PAD.top + h }, hover);
  const dot = el('circle', { r: 5 }, hover);
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  box.replaceChildren(svg, tip);

  svg.addEventListener('pointermove', (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    const f = 20 * 1000 ** Math.min(1, Math.max(0, (px - PAD.left) / w));
    let i = FREQS.findIndex((v) => v >= f);
    if (i < 0) i = FREQS.length - 1;
    const cx = x(FREQS[i]);
    cross.setAttribute('x1', cx);
    cross.setAttribute('x2', cx);
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', Math.min(PAD.top + h, y(result[i])));
    hover.setAttribute('visibility', 'visible');
    const title = document.createElement('b');
    title.textContent = hz(FREQS[i]);
    tip.replaceChildren(title, `Curva ${signed(result[i])}`, document.createElement('br'), `Alvo ${signed(target[i])}`);
    tip.hidden = false;
    tip.style.left = `${cx > W / 2 ? cx - tip.offsetWidth - 12 : cx + 12}px`;
  });
  svg.addEventListener('pointerleave', () => {
    hover.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });
}
