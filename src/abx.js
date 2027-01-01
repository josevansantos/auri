// Teste cego ABX: a etiqueta gravada junto com a curva muda o som?
// A e B têm a mesma equalização; só a etiqueta difere. X é sorteado entre os dois a cada rodada.
import { SITE_TAG } from './dsp.js';

const ROUNDS = 6; // acertar as 6 no chute: 1 em 64

const coin = () => crypto.getRandomValues(new Uint8Array(1))[0] & 1;

export function verdict(hits) {
  if (hits === ROUNDS) return 'Você distinguiu os dois: a etiqueta muda o som.';
  if (hits === ROUNDS - 1) return 'Quase. Acertar 5 ou mais no chute acontece em 11% das vezes: repita para confirmar.';
  return 'Não dá para separar do chute: neste teste, a etiqueta não mudou o som de forma audível.';
}

/**
 * `write(curve, tag)` grava no cabo e devolve se deu certo; `onEnd(rodadas)` roda ao fechar.
 * Devolve { start(curve), stop() }.
 */
export function createAbx(dialog, { write, onEnd }) {
  const $ = (name) => dialog.querySelector(`[data-abx="${name}"]`);
  const plays = ['a', 'b', 'x'].map($);
  const answers = ['isA', 'isB'].map($);
  let test;

  function render() {
    const done = test.rounds.length === ROUNDS;
    const hits = test.rounds.filter((r) => r.hit).length;
    $('progress').textContent = done ? `Resultado: ${hits} de ${ROUNDS} acertos` : `Rodada ${test.rounds.length + 1} de ${ROUNDS}`;
    $('message').textContent = done ? verdict(hits) : test.message;
    $('controls').hidden = done;
    for (const button of plays) {
      button.disabled = test.writing;
      button.setAttribute('aria-pressed', String(!test.writing && button.dataset.abx === test.playing));
    }
    for (const button of answers) button.disabled = test.writing || !test.heardX;
  }

  function nextRound() {
    test.xIsA = Boolean(coin());
    test.heardX = false;
    test.message = 'Ouça A, B e X quantas vezes quiser. Depois diga qual deles é o X.';
  }

  async function play(which) {
    const current = test;
    const isA = which === 'a' || (which === 'x' && test.xIsA);
    Object.assign(test, { writing: true, message: 'Gravando…' });
    render();
    const ok = await write(test.curve, isA ? SITE_TAG : test.curve.tag);
    if (current !== test || !dialog.open) return;
    test.writing = false;
    test.playing = ok ? which : null;
    if (ok && which === 'x') test.heardX = true;
    test.message = ok ? `No fone agora: ${which.toUpperCase()}` : 'A gravação falhou. Clique de novo; se persistir, feche e replugue o cabo.';
    render();
  }

  function answer(saidA) {
    test.rounds.push({ x: test.xIsA ? 'A' : 'B', answer: saidA ? 'A' : 'B', hit: saidA === test.xIsA });
    test.playing = null;
    nextRound();
    render();
  }

  for (const button of plays) button.addEventListener('click', () => play(button.dataset.abx));
  $('isA').addEventListener('click', () => answer(true));
  $('isB').addEventListener('click', () => answer(false));
  $('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => onEnd(test.rounds));

  return {
    start(curve) {
      test = { curve, rounds: [], writing: false, playing: null };
      nextRound();
      $('curve').textContent = curve.name;
      render();
      dialog.showModal();
    },
    stop: () => dialog.close(),
  };
}
