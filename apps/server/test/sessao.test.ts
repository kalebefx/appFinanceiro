import { describe, expect, test } from 'vitest';
import { criarApp } from '../src/app';
import { abrirBanco } from '../src/db/abrir';
import { sessao } from '../src/db/schema';
import { lerEnv } from '../src/env';
import { abrirSessaoDeTeste, criarAppDeTeste, erroDe, pedir } from './ajuda';

const DIA = 24 * 60 * 60 * 1000;

/** Relógio de teste: começa num dia fixo e anda quando o teste manda. */
function relogio() {
  let agora = new Date('2026-12-14T12:00:00.000Z');
  return {
    agora: () => agora,
    andar(ms: number) {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

function appSemSessao() {
  const db = abrirBanco(':memory:');
  return { db, app: criarApp(db) };
}

describe('sessão', () => {
  test('RNF13 não existe mais entrar nem trocar com senha: o login é só com o Google', async () => {
    const { app, db, cookie } = await criarAppDeTeste();
    const corpo = { senha: 'qualquer-coisa', aparelho: 'celular' };

    // Sem sessão, é uma rota como as outras: pede para entrar, e não abre nada.
    const deFora = await pedir(app, 'POST', '/api/v1/sessao', { corpo });
    expect(deFora.status).toBe(401);
    expect(deFora.headers.get('Set-Cookie')).toBeNull();

    // Com sessão, o caminho não existe.
    expect((await pedir(app, 'POST', '/api/v1/sessao', { corpo, cookie })).status).toBe(404);
    const troca = { senha_atual: 'qualquer-coisa', senha_nova: 'uma-frase-nova-bem-longa' };
    expect((await pedir(app, 'PUT', '/api/v1/senha', { corpo: troca, cookie })).status).toBe(404);
    expect(db.select().from(sessao).all()).toHaveLength(1);
  });

  test('RNF13 o banco guarda só o hash do token da sessão', async () => {
    const { db, cookie } = await criarAppDeTeste();
    const token = cookie.slice('sessao='.length);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(JSON.stringify(db.select().from(sessao).all())).not.toContain(token);
  });

  test('RNF13 sessão vencida dá NAO_AUTENTICADO', async () => {
    const tempo = relogio();
    const { app, cookie } = await criarAppDeTeste({ agora: tempo.agora });

    tempo.andar(91 * DIA);
    const resposta = await pedir(app, 'GET', '/api/v1/sessao', { cookie });

    expect(resposta.status).toBe(401);
    expect((await erroDe(resposta)).codigo).toBe('NAO_AUTENTICADO');
  });

  test('RNF13 usar a sessão renova para 90 dias', async () => {
    const tempo = relogio();
    const { app, db, cookie } = await criarAppDeTeste({ agora: tempo.agora });

    tempo.andar(60 * DIA);
    const resposta = await pedir(app, 'GET', '/api/v1/sessao', { cookie });

    const esperado = new Date(tempo.agora().getTime() + 90 * DIA).toISOString();
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toMatchObject({ expira_em: esperado });
    const linha = db.select().from(sessao).get();
    expect(linha?.expira_em).toBe(esperado);
    expect(linha?.ultimo_uso_em).toBe(tempo.agora().toISOString());
    // O cookie também é renovado, para o navegador não jogá-lo fora antes da hora.
    expect(resposta.headers.get('Set-Cookie')).toContain(`Max-Age=${90 * 24 * 60 * 60}`);

    // 60 dias depois do primeiro uso (120 depois do login), a sessão ainda vale.
    tempo.andar(60 * DIA);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie })).status).toBe(200);
  });

  test('RNF13 sair de todos os aparelhos fecha todas as sessões, inclusive a de quem pediu', async () => {
    const { app, db, cookie } = await criarAppDeTeste();
    const outra = abrirSessaoDeTeste(db);
    db.update(sessao).set({ push_assinatura_json: '{}' }).run();

    // Sem sessão, ninguém derruba os aparelhos do dono.
    expect((await pedir(app, 'DELETE', '/api/v1/sessoes')).status).toBe(401);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie: outra })).status).toBe(200);

    const saida = await pedir(app, 'DELETE', '/api/v1/sessoes', { cookie });

    expect(saida.status).toBe(204);
    expect(saida.headers.getSetCookie()).toEqual([
      'sessao=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    ]);
    // As assinaturas de notificação ficam na sessão: vão junto.
    expect(db.select().from(sessao).all()).toEqual([]);
    for (const c of [cookie, outra]) {
      expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie: c })).status).toBe(401);
    }
    // É estado de segurança: não vira operação, então não há o que desfazer.
    expect(db.$client.prepare('SELECT count(*) AS n FROM operacao').get()).toEqual({ n: 0 });
  });

  test('RNF13 sair fecha só esta sessão', async () => {
    const { app, db, cookie } = await criarAppDeTeste();
    const outra = abrirSessaoDeTeste(db);

    const saida = await pedir(app, 'DELETE', '/api/v1/sessao', { cookie });

    expect(saida.status).toBe(204);
    expect(saida.headers.getSetCookie()).toEqual([
      'sessao=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',
    ]);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie })).status).toBe(401);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie: outra })).status).toBe(200);
  });

  test('rota sem sessão dá 401 no formato de erro', async () => {
    const { app } = appSemSessao();

    for (const [metodo, caminho] of [
      ['GET', '/api/v1/sessao'],
      ['POST', '/api/v1/operacoes/1/desfazer'],
      ['GET', '/api/v1/rota-que-nao-existe'],
    ] as const) {
      const resposta = await pedir(app, metodo, caminho, { cookie: 'sessao=token-inventado' });
      expect(resposta.status).toBe(401);
      const erro = await erroDe(resposta);
      expect(erro.codigo).toBe('NAO_AUTENTICADO');
      expect(erro.mensagem).toBeTruthy();
    }
  });

  test('com sessão, a rota do Desfazer está montada e rota que não existe dá 404 no formato de erro', async () => {
    const { app, cookie } = await criarAppDeTeste();

    const desfazer = await pedir(app, 'POST', '/api/v1/operacoes/999/desfazer', { cookie, chave: 'chave-1' });
    expect(desfazer.status).toBe(404);
    expect((await erroDe(desfazer)).codigo).toBe('NAO_ENCONTRADO');

    const inexistente = await pedir(app, 'GET', '/api/v1/rota-que-nao-existe', { cookie });
    expect(inexistente.status).toBe(404);
    expect((await erroDe(inexistente)).codigo).toBe('NAO_ENCONTRADO');
  });

  test('dado errado no corpo explica em português, nunca com a mensagem em inglês do Zod', async () => {
    const { app, cookie } = await criarAppDeTeste();

    for (const corpo of [{ assinatura: 123 }, null, [1, 2]]) {
      const resposta = await pedir(app, 'PUT', '/api/v1/sessao/push', { corpo, cookie });
      expect(resposta.status).toBe(400);
      const erro = await erroDe(resposta);
      expect(erro.codigo).toBe('VALIDACAO');
      for (const mensagem of Object.values(erro.campos ?? {})) {
        expect(mensagem).not.toMatch(/invalid|expected|received/i);
      }
    }
  });

  test('corpo grande demais é recusado antes de ser lido, até sem sessão', async () => {
    const { app } = appSemSessao();

    const resposta = await app.request('/api/v1/mensagens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: 'x', lixo: 'x'.repeat(200 * 1024) }),
    });

    expect(resposta.status).toBe(400);
    const erro = await erroDe(resposta);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.mensagem).toBe('O pedido é grande demais.');
  });
});

describe('saúde', () => {
  test('saúde responde sem login', async () => {
    const { app } = appSemSessao();

    const resposta = await pedir(app, 'GET', '/api/v1/saude');

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ ok: true });
  });

  test('saúde dá 503 quando o banco não responde', async () => {
    const { app, db } = appSemSessao();
    db.$client.close();

    const resposta = await pedir(app, 'GET', '/api/v1/saude');

    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({ ok: false });
  });
});

describe('.env', () => {
  const COMPLETO = {
    PORTA: '3000',
    CAMINHO_BANCO: 'dados/financeiro.db',
    PASTA_BACKUPS: 'backups',
    RCLONE_DESTINO: 'backup:',
    RCLONE_CONFIG_BACKUP_PASSWORD: 'senha-so-de-teste',
  };

  test('falta de chave no .env diz qual', () => {
    expect(() => lerEnv({ ...COMPLETO, PORTA: undefined })).toThrow('Falta PORTA no .env');
    expect(() => lerEnv({ ...COMPLETO, CAMINHO_BANCO: '' })).toThrow('Falta CAMINHO_BANCO no .env');
    expect(() => lerEnv({ ...COMPLETO, RCLONE_DESTINO: ' ' })).toThrow('Falta RCLONE_DESTINO no .env');
    expect(() => lerEnv({ ...COMPLETO, RCLONE_CONFIG_BACKUP_PASSWORD: undefined })).toThrow(
      'Falta RCLONE_CONFIG_BACKUP_PASSWORD no .env',
    );
  });

  test('o .env completo vira a configuração do servidor', () => {
    expect(lerEnv(COMPLETO)).toEqual({
      PORTA: 3000,
      CAMINHO_BANCO: 'dados/financeiro.db',
      PASTA_BACKUPS: 'backups',
      RCLONE_DESTINO: 'backup:',
      pluggy: null,
      google: null,
      vapid: null,
      ia: null,
    });
    expect(() => lerEnv({ ...COMPLETO, PORTA: 'tres mil' })).toThrow('PORTA');
  });

  test('as chaves da Pluggy são opcionais: sem elas o banco fica desligado', () => {
    expect(lerEnv(COMPLETO).pluggy).toBeNull();
    expect(lerEnv({ ...COMPLETO, PLUGGY_CLIENT_ID: ' ', PLUGGY_CLIENT_SECRET: '' }).pluggy).toBeNull();
    expect(
      lerEnv({ ...COMPLETO, PLUGGY_CLIENT_ID: 'id-de-teste', PLUGGY_CLIENT_SECRET: 'segredo-de-teste' })
        .pluggy,
    ).toEqual({ clientId: 'id-de-teste', clientSecret: 'segredo-de-teste' });
  });

  test('as chaves VAPID são opcionais, mas vêm as três juntas', () => {
    const vapid = {
      VAPID_CHAVE_PUBLICA: 'publica',
      VAPID_CHAVE_PRIVADA: 'privada',
      VAPID_CONTATO: 'mailto:a@b.test',
    };
    expect(lerEnv({ ...COMPLETO, ...vapid }).vapid).toEqual({
      publica: 'publica',
      privada: 'privada',
      contato: 'mailto:a@b.test',
    });
    expect(() => lerEnv({ ...COMPLETO, ...vapid, VAPID_CONTATO: '' })).toThrow('Falta VAPID_CONTATO no .env');
  });

  test('a chave da IA é opcional: sem ela a revisão roda sem a IA; sem modelo, vale o padrão', () => {
    expect(lerEnv({ ...COMPLETO, GROQ_API_KEY: ' ' }).ia).toBeNull();
    expect(lerEnv({ ...COMPLETO, GROQ_API_KEY: 'chave-de-teste' }).ia).toEqual({
      chave: 'chave-de-teste',
      modelo: 'openai/gpt-oss-120b',
      pedidosDia: 1000,
    });
    expect(
      lerEnv({ ...COMPLETO, GROQ_API_KEY: 'chave-de-teste', GROQ_MODELO: 'outro-modelo' }).ia?.modelo,
    ).toBe('outro-modelo');
  });

  test('só uma das chaves da Pluggy: o servidor não sobe e diz qual falta', () => {
    expect(() => lerEnv({ ...COMPLETO, PLUGGY_CLIENT_ID: 'id-de-teste' })).toThrow(
      'Falta PLUGGY_CLIENT_SECRET no .env',
    );
    expect(() => lerEnv({ ...COMPLETO, PLUGGY_CLIENT_SECRET: 'segredo-de-teste' })).toThrow(
      'Falta PLUGGY_CLIENT_ID no .env',
    );
  });
});
