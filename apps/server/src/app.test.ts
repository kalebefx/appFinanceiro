import { expect, test } from 'vitest';
import { criarApp } from './app';
import { abrirBanco } from './db/abrir';

test('o servidor sobe e responde a rota de saúde', async () => {
  const resposta = await criarApp(abrirBanco(':memory:')).request('/api/v1/saude');
  expect(resposta.status).toBe(200);
});
