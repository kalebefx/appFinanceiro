import { expect, test } from 'vitest';
import { gerarHashSenha } from '../src/auth/senha';
import { trocarSenha } from '../src/auth/sessao';
import { lerArgumentos } from '../src/cli/definir-senha';
import { criarAppDeTeste, pedir } from './ajuda';

test('RNF13 senha trocada pelo terminal fecha todas as sessões', async () => {
  const { app, db, cookie } = await criarAppDeTeste();

  trocarSenha(db, await gerarHashSenha('uma-frase-nova-bem-longa'), null);

  expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie })).status).toBe(401);
});

test('o CLI da senha aceita só o caminho do .env como argumento', () => {
  expect(lerArgumentos([])).toEqual({ arquivoEnv: undefined });
  expect(lerArgumentos(['--env', '/opt/appfinanceiro/.env'])).toEqual({
    arquivoEnv: '/opt/appfinanceiro/.env',
  });
  // A senha nunca vai por argumento: ficaria no histórico do terminal.
  expect(() => lerArgumentos(['minha-senha-aqui'])).toThrow('não vai por argumento');
  expect(() => lerArgumentos(['--env'])).toThrow('--env');
});
