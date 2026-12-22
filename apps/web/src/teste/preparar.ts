// Roda antes de cada arquivo de teste da tela: limpa a tela e os falsos entre um teste e outro.
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

/**
 * Um localStorage novo por teste. O TanStack grava o cache com até 1 s de atraso; com um armazenamento só,
 * a gravação atrasada de um teste caía no seguinte e ele lia dados que não eram dele.
 */
class ArmazenamentoDeTeste implements Storage {
  #dados = new Map<string, string>();
  get length() {
    return this.#dados.size;
  }
  clear() {
    this.#dados.clear();
  }
  getItem(chave: string) {
    return this.#dados.get(chave) ?? null;
  }
  key(indice: number) {
    return [...this.#dados.keys()][indice] ?? null;
  }
  removeItem(chave: string) {
    this.#dados.delete(chave);
  }
  setItem(chave: string, valor: string) {
    this.#dados.set(chave, String(valor));
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new ArmazenamentoDeTeste());
  vi.stubGlobal('sessionStorage', new ArmazenamentoDeTeste());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.dispatchEvent(new Event('online'));
  window.history.replaceState(null, '', '/');
});
