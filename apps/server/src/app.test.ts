import { expect, test } from 'vitest';
import { criarApp } from './app';

test('o servidor sobe e responde 404 para rota que não existe', async () => {
  const resposta = await criarApp().request('/api/v1/nao-existe');
  expect(resposta.status).toBe(404);
});
