import { createAbx } from './abx.js';
import { TARGET_NAMES, drawChart, hz } from './chart.js';
import { addCustomCurves, parseCurveFile } from './curves.js';
import { BUILTIN_CURVES } from './data/presets.js';
import { isAuri, openCable, readTag, writeCurve } from './device.js';
import { SITE_TAG, crc16, encodeBlock, peakDb } from './dsp.js';
import { log, withoutLogs } from './log.js';

const $ = (id) => document.getElementById(id);
const STORE = 'auri-custom-curves';
const GROUPS = [['pref', 'Preferência'], ['ref', 'Referência'], ['custom', 'Minhas curvas']];
const TYPE_NAMES = { PK: 'Pico', LS: 'Low shelf', HS: 'High shelf' };

const state = {
  custom: JSON.parse(localStorage.getItem(STORE) ?? '[]'),
  selected: 'padrao',
  device: null,
  /** Tag lida do cabo; null = não respondeu; undefined = ainda não lida. */
  tag: undefined,
  busy: false,
  /** Teste cego aberto: nada na tela ou no terminal pode revelar a etiqueta. */
  testing: false,
};

const allCurves = () => [...BUILTIN_CURVES, ...state.custom];
const selectedCurve = () => allCurves().find((c) => c.id === state.selected) ?? BUILTIN_CURVES[0];
const curveOnCable = () => (state.device && !state.testing ? allCurves().find((c) => c.tag === state.tag) : undefined);

function setStatus(message = '', kind = '') {
  $('status').textContent = message;
  $('status').dataset.kind = kind;
}

function describeTag(tag) {
  if (tag === null) return 'sem resposta do cabo';
  const curve = allCurves().find((c) => c.tag === tag);
  return `${tag} = ${curve?.name ?? (tag === SITE_TAG ? 'gravada sem a extensão; o site da Kuba usa 101 em todos os perfis, não dá para saber qual' : 'desconhecida')}`;
}

function logCurve(curve) {
  const crc = crc16(encodeBlock(curve).subarray(0, -2)).toString(16).padStart(4, '0');
  log(`GRAVAR "${curve.name}" | etiqueta ${curve.tag} | pré-amp ${curve.preamp} dB | CRC ${crc}`);
  for (const [i, b] of curve.bands.entries()) {
    log(`  filtro ${String(i + 1).padStart(2)}: ${b.type} ${b.freq} Hz, ${b.gain} dB, Q ${b.q}`);
  }
}

function describeCable() {
  if (!state.device) return ['off', 'Cabo desconectado', 'Plugue o Auri para começar', ''];
  const label = `${state.device.productName || 'Auri'} conectado. Curva no fone:`;
  if (state.testing) return ['off', label, 'Teste cego em andamento', ''];
  if (state.tag === undefined) return ['off', label, 'Lendo…', ''];
  const curve = curveOnCable();
  if (curve) return ['known', label, curve.name, ''];
  if (state.tag === null) {
    return ['unknown', label, 'Não identificada', 'O cabo não respondeu à leitura. Replugue e tente de novo.'];
  }
  if (state.tag === SITE_TAG) {
    return ['unknown', label, 'Gravada sem a extensão', 'Sem ela, o site da Kuba marca todas as curvas com o mesmo número, e não dá para saber qual é. Grave de novo, por aqui ou pelo site, e ela passa a ser reconhecida.'];
  }
  return ['unknown', label, 'Desconhecida', `O cabo informou a curva nº ${state.tag}, que não está na sua lista. Pode ser a de fábrica, uma curva de outro computador ou a versão anterior de uma que você editou.`];
}

function renderList() {
  const onCable = curveOnCable();
  const nodes = GROUPS.flatMap(([group, title]) => {
    const heading = document.createElement('h3');
    heading.textContent = title;
    const curves = allCurves().filter((c) => c.group === group);
    if (!curves.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Baixe o modelo, edite e importe.';
      return [heading, empty];
    }
    return [heading, ...curves.map((curve) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'curve';
      button.dataset.id = curve.id;
      button.setAttribute('aria-current', String(curve.id === selectedCurve().id));
      const name = document.createElement('span');
      name.textContent = curve.name;
      button.append(name);
      if (curve === onCable) {
        const badge = document.createElement('span');
        badge.className = 'on-cable';
        badge.textContent = 'no fone';
        button.append(badge);
      }
      return button;
    })];
  });
  const focused = document.activeElement?.dataset?.id;
  $('list').replaceChildren(...nodes);
  if (focused) $('list').querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus();
}

function renderCurve() {
  const curve = selectedCurve();
  $('name').textContent = curve.name;
  $('description').textContent = curve.description;
  $('targetName').textContent = TARGET_NAMES[curve.target];
  $('removeBtn').hidden = curve.group !== 'custom';
  $('bands').replaceChildren(...curve.bands.map((b, i) => {
    const row = document.createElement('tr');
    for (const value of [i + 1, TYPE_NAMES[b.type], hz(b.freq), `${b.gain} dB`, b.q]) {
      row.insertCell().textContent = value;
    }
    return row;
  }));
  $('preamp').textContent = `Pré-amp: ${curve.preamp} dB`;
  drawChart($('plot'), curve);
}

function render() {
  const [kind, label, title, detail] = describeCable();
  $('cable').dataset.state = kind;
  $('cableLabel').textContent = label;
  $('cableCurve').textContent = title;
  $('cableDetail').textContent = detail;
  $('cableBtn').textContent = state.device ? 'Ler de novo' : 'Conectar';
  $('cableBtn').disabled = state.busy;
  $('applyBtn').disabled = state.busy || !state.device;
  $('removeBtn').disabled = state.busy;
  $('abxBtn').disabled = state.busy || !state.device;
  renderList();
  renderCurve();
}

/** Uma operação no cabo por vez: leitura e gravação não podem se intercalar. */
async function withCable(task) {
  if (state.busy) return;
  state.busy = true;
  render();
  try {
    await task();
  } catch (e) {
    log(`ERRO ${e.name}: ${e.message}`);
    setStatus(`Falha na comunicação com o cabo: ${e.message}. Replugue e tente de novo.`, 'err');
  } finally {
    state.busy = false;
    render();
  }
}

const connect = (ask) => !state.testing && withCable(async () => {
  const device = await openCable(navigator.hid, { ask });
  if (!device) {
    log('Nenhum Auri encontrado');
    if (ask) setStatus('Nenhum Auri escolhido. Confira se o cabo está plugado e tente de novo.', 'err');
    return;
  }
  const isNew = device !== state.device;
  if (isNew) {
    log(`CONECTADO ${device.productName} (${device.vendorId.toString(16)}:${device.productId.toString(16)})`);
    Object.assign(state, { device, tag: undefined });
    render();
  }
  const before = state.tag;
  log('LER etiqueta');
  state.tag = await readTag(device);
  log(`  etiqueta no fone: ${describeTag(state.tag)}`);
  if (isNew && curveOnCable()) state.selected = curveOnCable().id;
  if (ask || isNew || state.tag !== before) setStatus();
});

const apply = () => withCable(async () => {
  const curve = selectedCurve();
  const { device } = state;
  setStatus(`Gravando "${curve.name}"…`);
  state.tag = undefined;
  logCurve(curve);
  const tag = await writeCurve(device, curve);
  log(`  ${tag === curve.tag ? 'OK' : 'DIVERGENTE'}: enviada ${curve.tag}, no fone ${describeTag(tag)}`);
  if (device !== state.device) throw new Error('o cabo foi desconectado durante a gravação');
  state.tag = tag;
  if (tag === curve.tag) setStatus(`"${curve.name}" gravada e confirmada pelo cabo.`, 'ok');
  else if (tag === null) setStatus(`"${curve.name}" enviada, mas o cabo não confirmou.`, 'warn');
  else setStatus(`"${curve.name}" enviada, mas o cabo respondeu com outra curva (nº ${tag}). Tente gravar de novo.`, 'err');
});

const abx = createAbx($('abx'), {
  async write(curve, tag) {
    let ok = false;
    await withCable(async () => {
      ok = (await withoutLogs(() => writeCurve(state.device, { ...curve, tag }))) === tag;
    });
    return ok;
  },
  onEnd(rounds) {
    state.testing = false;
    for (const [i, r] of rounds.entries()) {
      log(`  rodada ${i + 1}: X era ${r.x}, você disse ${r.answer} ${r.hit ? '✓' : '✗'}`);
    }
    log(`FIM DO TESTE CEGO: ${rounds.filter((r) => r.hit).length} de ${rounds.length}`);
    render();
    if (state.device) connect(true);
  },
});

function startAbx() {
  state.testing = true;
  setStatus();
  render();
  log(`TESTE CEGO "${selectedCurve().name}": A = etiqueta ${SITE_TAG}, B = etiqueta ${selectedCurve().tag}`);
  abx.start(selectedCurve());
}

function saveCustom(curves) {
  localStorage.setItem(STORE, JSON.stringify(curves));
  state.custom = curves;
}

async function importFile(file) {
  try {
    const imported = parseCurveFile(await file.text());
    saveCustom(addCustomCurves(state.custom, imported));
    log(`IMPORTADO ${file.name}: ${imported.map((c) => c.name).join(', ')}`);
    const names = new Set(imported.map((c) => c.name));
    const added = state.custom.filter((c) => names.has(c.name));
    state.selected = added[0].id;
    const loud = added.filter((c) => peakDb(c) > 0.05);
    render();
    $('list').querySelector('[aria-current="true"]').scrollIntoView({ block: 'nearest' });
    if (loud.length) {
      setStatus(`Importada, mas pode distorcer: ${loud.map((c) => `"${c.name}" passa ${peakDb(c).toFixed(1)} dB do limite`).join('; ')}. Reduza o "preamp".`, 'warn');
    } else {
      setStatus(added.length === 1 ? `"${added[0].name}" importada.` : `${added.length} curvas importadas.`, 'ok');
    }
  } catch (e) {
    log(`ERRO ao importar ${file.name}: ${e.message}`);
    setStatus(`Não importei "${file.name}". ${e.message}`, 'err');
  }
}

$('list').addEventListener('click', (e) => {
  const id = e.target.closest('[data-id]')?.dataset.id;
  if (!id) return;
  state.selected = id;
  if (!state.busy) setStatus();
  render();
});
$('cableBtn').addEventListener('click', () => connect(true));
$('applyBtn').addEventListener('click', apply);
$('abxBtn').addEventListener('click', startAbx);
$('importBtn').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  if (file) await importFile(file);
  e.target.value = ''; // permite reimportar o mesmo arquivo depois de editar
});
$('removeBtn').addEventListener('click', () => {
  const curve = selectedCurve();
  if (!confirm(`Remover "${curve.name}" da lista? O que está gravado no fone não muda.`)) return;
  saveCustom(state.custom.filter((c) => c !== curve));
  state.selected = 'padrao';
  setStatus(`"${curve.name}" removida.`);
  render();
});
new ResizeObserver(() => drawChart($('plot'), selectedCurve())).observe($('plot'));

render();
if ('hid' in navigator) {
  navigator.hid.addEventListener('connect', ({ device }) => { if (isAuri(device)) connect(false); });
  navigator.hid.addEventListener('disconnect', ({ device }) => {
    if (device !== state.device) return;
    log('DESCONECTADO');
    Object.assign(state, { device: null, tag: undefined });
    if (state.testing) abx.stop();
    setStatus('Cabo desconectado.');
    render();
  });
  // O site ou outro programa pode ter regravado o cabo enquanto a janela estava em segundo plano.
  window.addEventListener('focus', () => { if (state.device) connect(false); });
  connect(false);
} else {
  $('cableBtn').disabled = true;
  setStatus('Este navegador não tem WebHID. Use o Chrome ou o Edge no computador.', 'err');
}
