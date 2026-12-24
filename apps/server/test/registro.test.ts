// O registro por pedido (docs/seguranca-e-operacao.md, bloco 4, item 1): diz qual rota, o resultado e o tempo, e
// nada da vida da pessoa. Todo dado aqui é de mentira.
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { criarAppDeTeste } from './ajuda';

let linhas: string[];
let noConsole: string[];
beforeEach(() => {
  linhas = [];
  noConsole = [];
  for (const nivel of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, nivel).mockImplementation((...partes: unknown[]) => {
      noConsole.push(partes.map(String).join(' '));
    });
  }
});
afterEach(() => vi.restoreAllMocks());

const preparar = () => criarAppDeTeste({ registrar: (linha) => linhas.push(linha) });
/** As linhas sem a duração, que muda a cada vez. */
const semTempo = () => linhas.map((l) => l.replace(/ \d+ ms$/, ''));

test('RNF11 cada pedido vira uma linha com o método, o padrão da rota, o código e a duração', async () => {
  const { app, cookie } = await preparar();
  const pedir = (metodo: string, caminho: string, headers: Record<string, string> = { Cookie: cookie }) =>
    app.request(caminho, { method: metodo, headers });

  await pedir('GET', '/api/v1/entradas');
  await pedir('GET', '/api/v1/entradas/987654');
  await pedir('GET', '/api/v1/lancamentos/somas?categoria_id=xyz');
  await pedir('GET', '/api/v1/entradas/987654', {});
  await pedir('DELETE', '/api/v1/entradas/987654', { Cookie: cookie, Origin: 'https://outro.example' });
  await pedir('GET', '/api/v1/banco/conexoes/987654/renovar');
  await pedir('GET', '/api/v1/segredo-no-caminho');
  await pedir('GET', '/segredo-no-caminho');

  expect(semTempo()).toEqual([
    'GET /api/v1/entradas 200',
    'GET /api/v1/entradas/:id 404',
    'GET /api/v1/lancamentos/somas 400',
    'GET /api/v1/entradas/:id 401',
    'DELETE /api/v1/entradas/:id 403',
    'GET /api/v1/banco/* 502',
    'GET /api/v1/* 404',
    'GET /* 404',
  ]);
  for (const linha of linhas) expect(linha).toMatch(/ \d+ ms$/);
});

test('a saúde, que o UptimeRobot chama a cada 5 minutos, não vira linha', async () => {
  const { app } = await preparar();

  expect((await app.request('/api/v1/saude')).status).toBe(200);
  await app.request('/api/v1/saude?x=1', { method: 'HEAD' });

  expect(linhas).toEqual([]);
});

test('nada do que a pessoa manda vai para o log: corpo, consulta, id, cookie, e-mail ou token', async () => {
  const { app, cookie } = await preparar();
  const mudar = (caminho: string, corpo: string) =>
    app.request(caminho, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'Chave-Comando': `chave-secreta-${randomUUID()}`,
        'User-Agent': 'aparelho-secreto',
      },
      body: corpo,
    });

  const gasto = {
    sentido: 'sai',
    valor_centavos: 7654321,
    data: '2026-12-15',
    descricao: 'Descrição secreta',
    forma_pagamento: 'pix',
  };
  await mudar('/api/v1/lancamentos', JSON.stringify(gasto));
  await mudar('/api/v1/lancamentos', JSON.stringify({ ...gasto, valor_centavos: 'Descrição secreta' }));
  await mudar('/api/v1/lancamentos', '{"descricao": "Descrição secreta');
  await mudar('/api/v1/mensagens', JSON.stringify({ texto: 'mensagem secreta' }));
  await app.request('/api/v1/lancamentos?busca=busca-secreta', { headers: { Cookie: cookie } });
  await app.request('/api/v1/sessao/google/retorno?code=codigo-secreto&state=estado-secreto', {
    headers: { Cookie: 'login_google=token-secreto; email=dono@example.com' },
  });

  expect(linhas).toHaveLength(6);
  const tudo = [...linhas, ...noConsole].join('\n');
  expect(tudo).not.toMatch(/secret|7654321|dono@|\?/i);
  expect(tudo).not.toContain(cookie.slice('sessao='.length));
});
