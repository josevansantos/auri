import { BAND_COUNT, crc16, encodeBlock } from './dsp.js';
import { BUILTIN_CURVES } from './data/presets.js';

export const FORMAT = 'auri-curva';
export const VERSION = 1;
export const LIMITS = {
  freq: [20, 20000],
  gain: [-12, 12],
  q: [0.1, 10],
  preamp: [-24, 0],
};
// 160–170 são das curvas oficiais; 176–254 ficam para as do usuário.
const FIRST_CUSTOM_TAG = 176;
const CUSTOM_TAGS = 79;
export const MAX_CUSTOM = 35; // menos da metade das tags: importar tudo de novo nunca as esgota

function number(value, [min, max], where) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${where} precisa ser um número.`);
  if (value < min || value > max) throw new Error(`${where} precisa estar entre ${min} e ${max} (veio ${value}).`);
  return value;
}

function text(value, where, max, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim())) throw new Error(`${where} precisa ser um texto.`);
  if (value.length > max) throw new Error(`${where} passa de ${max} caracteres.`);
  return value.trim();
}

function parseCurve(raw, where) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where} precisa ser um objeto.`);
  const name = text(raw.nome, `${where}: "nome"`, 40, true);
  const at = `"${name}"`;
  const target = raw.alvo ?? 'jm1';
  if (target !== 'jm1' && target !== 'harman') throw new Error(`${at}: "alvo" precisa ser "jm1" ou "harman".`);
  if (!Array.isArray(raw.filtros) || !raw.filtros.length || raw.filtros.length > BAND_COUNT) {
    throw new Error(`${at}: "filtros" precisa ter de 1 a ${BAND_COUNT} itens.`);
  }
  const bands = raw.filtros.map((f, i) => {
    const here = `${at}, filtro ${i + 1}`;
    if (!f || !['PK', 'LS', 'HS'].includes(f.tipo)) throw new Error(`${here}: "tipo" precisa ser "PK", "LS" ou "HS".`);
    return {
      type: f.tipo,
      freq: number(f.freq, LIMITS.freq, `${here}: "freq"`),
      gain: number(f.ganho, LIMITS.gain, `${here}: "ganho"`),
      q: number(f.q, LIMITS.q, `${here}: "q"`),
    };
  });
  const curve = {
    name,
    description: text(raw.descricao, `${at}: "descricao"`, 120),
    target,
    preamp: number(raw.preamp ?? 0, LIMITS.preamp, `${at}: "preamp"`),
    // Cortes antes dos reforços, como nas curvas oficiais: evita estourar no meio da cadeia.
    bands: [...bands.filter((b) => b.gain <= 0), ...bands.filter((b) => b.gain > 0)],
  };
  encodeBlock(curve); // garante que cabe no DSP antes de aceitar
  return curve;
}

/** Lê um arquivo de curvas. Lança Error com mensagem para o usuário se algo estiver errado. */
export function parseCurveFile(json) {
  let file;
  try {
    file = JSON.parse(json);
  } catch (e) {
    throw new Error(`O arquivo não é um JSON válido: ${e.message}`);
  }
  if (file?.formato !== FORMAT) throw new Error(`"formato" precisa ser "${FORMAT}". Use o arquivo modelo como base.`);
  if (file.versao !== VERSION) throw new Error(`"versao" precisa ser ${VERSION}.`);
  if (!Array.isArray(file.curvas) || !file.curvas.length) throw new Error('"curvas" precisa ter ao menos uma curva.');
  const curves = file.curvas.map((c, i) => parseCurve(c, `Curva ${i + 1}`));
  const names = curves.map((c) => c.name.toLowerCase());
  const repeated = names.find((n, i) => names.indexOf(n) !== i);
  if (repeated) throw new Error(`O nome "${repeated}" aparece mais de uma vez no arquivo.`);
  return curves;
}

/**
 * Junta curvas importadas às existentes; mesmo nome substitui. A tag sai do conteúdo da curva,
 * então o mesmo arquivo é reconhecido em outro computador e uma curva editada ganha outra tag.
 */
export function addCustomCurves(existing, imported) {
  const nameOf = (c) => c.name.toLowerCase();
  const official = imported.find((c) => BUILTIN_CURVES.some((b) => nameOf(b) === nameOf(c)));
  if (official) throw new Error(`"${official.name}" é o nome de uma curva oficial. Escolha outro.`);
  const replaced = new Set(imported.map(nameOf));
  const result = existing.filter((c) => !replaced.has(nameOf(c)));
  if (result.length + imported.length > MAX_CUSTOM) throw new Error(`O limite é de ${MAX_CUSTOM} curvas próprias.`);
  // Inclui as tags das curvas substituídas: o cabo ainda pode ter o conteúdo antigo delas.
  const used = new Set(existing.map((c) => c.tag));
  const contentOf = (c) => encodeBlock(c).join();
  for (const curve of imported) {
    const old = existing.find((c) => nameOf(c) === nameOf(curve));
    if (old && contentOf(old) === contentOf(curve)) {
      result.push({ ...old, ...curve });
      continue;
    }
    let slot = crc16(encodeBlock(curve)) % CUSTOM_TAGS;
    while (used.has(FIRST_CUSTOM_TAG + slot)) slot = (slot + 1) % CUSTOM_TAGS;
    const tag = FIRST_CUSTOM_TAG + slot;
    used.add(tag);
    result.push({ ...curve, id: `custom:${nameOf(curve)}`, group: 'custom', tag });
  }
  return result;
}
