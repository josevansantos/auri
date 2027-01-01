// Aparece no console da página da extensão (Cmd+Option+J).
const enabled = 'window' in globalThis; // silencioso nos testes
let muted = false;

export const log = (message) => {
  if (enabled && !muted) console.log(`${new Date().toLocaleTimeString('pt-BR')} ${message}`);
};

/** Roda a tarefa sem registrar nada: no teste cego, o console entregaria a resposta. */
export async function withoutLogs(task) {
  muted = true;
  try {
    return await task();
  } finally {
    muted = false;
  }
}

export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
