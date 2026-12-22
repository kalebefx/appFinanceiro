// As defesas da porta do servidor, achadas no QA de segurança da S03 (docs/seguranca-e-operacao.md, bloco 1).
import { serve } from '@hono/node-server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { OpcoesApp } from '../src/app';
import type { Env } from '../src/env';
import { iniciarServidor } from '../src/iniciar';
import { iniciarAgendador } from '../src/rotinas/agendador';
import { criarAppDeTeste, erroDe, json, pedir } from './ajuda';
import { criarGoogleFalso } from './google-falso';

vi.mock('@hono/node-server', () => ({ serve: vi.fn() }));
vi.mock('../src/rotinas/agendador', () => ({ iniciarAgendador: vi.fn(() => () => undefined) }));

afterEach(() => vi.restoreAllMocks());

const CATEGORIA = { nome: 'Pets', tipo: 'gasto' };

test('o servidor só escuta no próprio computador: quem vem de fora passa pelo Caddy', () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const antes = { int: process.listeners('SIGINT'), term: process.listeners('SIGTERM') };
  const env: Env = {
    PORTA: 3100,
    CAMINHO_BANCO: ':memory:',
    PASTA_BACKUPS: '.',
    RCLONE_DESTINO: 'backup:',
    pluggy: null,
    google: null,
    ia: null,
    vapid: null,
  };
  iniciarServidor(env);
  expect(vi.mocked(iniciarAgendador)).toHaveBeenCalledOnce();
  expect(vi.mocked(serve).mock.calls[0]?.[0]).toMatchObject({ port: 3100, hostname: '127.0.0.1' });
  for (const f of process.listeners('SIGINT')) if (!antes.int.includes(f)) process.off('SIGINT', f);
  for (const f of process.listeners('SIGTERM')) if (!antes.term.includes(f)) process.off('SIGTERM', f);
});

describe('a origem do pedido que muda dado', () => {
  const APP = criarGoogleFalso().login.urlDoApp;

  async function criar(origem: string | undefined, opcoes: OpcoesApp, host = 'localhost:3000') {
    const { app, cookie } = await criarAppDeTeste(opcoes);
    return app.request('/api/v1/categorias', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Host: host,
        'Chave-Comando': 'k',
        'Content-Type': 'text/plain',
        ...(origem === undefined ? {} : { Origin: origem }),
      },
      body: JSON.stringify(CATEGORIA),
    });
  }

  test.each(['https://outro.exemplo.com', 'null', 'http://localhost:5173', `${APP}.outro.com`])(
    'no ar, de %s: 403 e nada muda, mesmo com a sessão',
    async (origem) => {
      const resposta = await criar(origem, { google: criarGoogleFalso().login });
      expect(resposta.status).toBe(403);
      expect((await erroDe(resposta)).codigo).toBe('ORIGEM_RECUSADA');
    },
  );

  test('no ar, a tela do app passa; e o pedido sem Origin também (não é de um navegador)', async () => {
    expect((await criar(APP, { google: criarGoogleFalso().login })).status).toBe(201);
    expect((await criar(undefined, { google: criarGoogleFalso().login })).status).toBe(201);
  });

  test('no PC e no e2e, a tela em localhost passa em qualquer porta; outro site, não', async () => {
    // O Vite troca o Host pelo do servidor e deixa a Origin da tela.
    expect((await criar('http://localhost:5310', {})).status).toBe(201);
    const local = { ...criarGoogleFalso().login, urlDoApp: 'http://localhost:5173' };
    expect((await criar('http://localhost:5174', { google: local })).status).toBe(201);
    expect((await criar('http://app.exemplo.com', {}, 'app.exemplo.com')).status).toBe(201);
    expect((await criar('https://outro.exemplo.com', {})).status).toBe(403);
    expect((await criar('https://outro.exemplo.com', { google: local })).status).toBe(403);
  });

  test('ler não muda nada: a Origin não é conferida', async () => {
    const { app } = await criarAppDeTeste();
    const resposta = await app.request('/api/v1/saude', { headers: { Origin: 'https://outro.exemplo.com' } });
    expect(resposta.status).toBe(200);
  });
});

describe('o que chega estranho', () => {
  test('RN28 o Desfazer usa a mesma regra de chave das outras rotas: comprida demais é VALIDACAO', async () => {
    const { app, cookie } = await criarAppDeTeste();
    const criada = await pedir(app, 'POST', '/api/v1/categorias', { corpo: CATEGORIA, cookie, chave: 'a' });
    const { operacao_id } = await json<{ operacao_id: number }>(criada);
    const caminho = `/api/v1/operacoes/${operacao_id}/desfazer`;
    const comprida = await pedir(app, 'POST', caminho, { cookie, chave: 'k'.repeat(129) });
    expect(comprida.status).toBe(400);
    expect((await erroDe(comprida)).campos).toHaveProperty('Chave-Comando');
    expect((await pedir(app, 'POST', caminho, { cookie, chave: 'k'.repeat(128) })).status).toBe(200);
  });

  test.each([
    ['listas', '['.repeat(40_000) + ']'.repeat(40_000)],
    ['objetos', '{"a":'.repeat(15_000) + '1' + '}'.repeat(15_000)],
  ])('JSON com %s demais, uma dentro da outra, é VALIDACAO, não erro interno', async (_nome, corpo) => {
    const { app, cookie } = await criarAppDeTeste();
    const resposta = await app.request('/api/v1/categorias', {
      method: 'POST',
      headers: { Cookie: cookie, 'Chave-Comando': 'k', 'Content-Type': 'application/json' },
      body: corpo,
    });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).codigo).toBe('VALIDACAO');
  });

  test.each([
    ['espaço sem largura', '\u200b'],
    ['espaço sem largura no meio', 'Pe\u200bts'],
    ['texto de trás para a frente', '\u202eabc'],
    ['marca de direção', 'abc\u200e'],
    ['controle do bloco C1', 'a\u0085b'],
    ['separador de linha', 'a\u2028b'],
    ['preenchimento coreano, que parece vazio', '\u3164'],
    ['juntador solto entre letras', 'a\u200db'],
    ['metade de um emoji', 'a\ud83d'],
  ])('nome com %s é recusado', async (_nome, nome) => {
    const { app, cookie } = await criarAppDeTeste();
    const corpo = { ...CATEGORIA, nome };
    const resposta = await pedir(app, 'POST', '/api/v1/categorias', { corpo, cookie, chave: 'k' });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos).toHaveProperty('nome');
  });

  test.each(['Pets 🐶', 'Família 👨‍👩‍👧', 'Amor ❤️', 'Casal 👩🏽‍❤️‍👨🏻', 'Viagem 🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Time 🏳️‍🌈', 'Ônibus e pão'])(
    'emoji composto e acento continuam valendo: %s',
    async (nome) => {
      const { app, cookie } = await criarAppDeTeste();
      const corpo = { ...CATEGORIA, nome };
      expect((await pedir(app, 'POST', '/api/v1/categorias', { corpo, cookie, chave: 'k' })).status).toBe(
        201,
      );
    },
  );
});
