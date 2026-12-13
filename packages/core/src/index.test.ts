import { expect, test } from 'vitest';
import { NOME_DO_PRODUTO } from './index';

test('o pacote core pode ser importado', () => {
  expect(NOME_DO_PRODUTO).toBe('appFinanceiro');
});
