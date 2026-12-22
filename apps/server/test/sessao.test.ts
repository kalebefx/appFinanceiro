import { describe, expect, test } from 'vitest';
import { criarApp } from '../src/app';
import { conferirSenha, gerarHashSenha } from '../src/auth/senha';
import { abrirBanco } from '../src/db/abrir';
import { sessao } from '../src/db/schema';
import { ErroApi } from '../src/erros';
import { lerEnv } from '../src/env';
import { SENHA_DE_TESTE, cookieDaResposta, criarAppDeTeste, gravarSenhaDeTeste, pedir } from './ajuda';

const DIA = 24 * 60 * 60 * 1000;
const MINUTO = 60 * 1000;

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

async function appSemSessao(agora?: () => Date) {
  const db = abrirBanco(':memory:');
  await gravarSenhaDeTeste(db);
  return { db, app: criarApp(db, agora ? { agora } : {}) };
}

function entrar(app: Parameters<typeof pedir>[0], senha: string) {
  return pedir(app, 'POST', '/api/v1/sessao', { corpo: { senha, aparelho: 'celular' } });
}

function entrarComAparelho(app: Parameters<typeof pedir>[0], senha: string, aparelho: string) {
  return pedir(app, 'POST', '/api/v1/sessao', { corpo: { senha, aparelho: 'celular' }, cookie: aparelho });
}

/** O par `aparelho=<token>` do Set-Cookie do login. */
function cookieDoAparelho(resposta: Response): string {
  const par = /aparelho=[^;]+/.exec(resposta.headers.get('Set-Cookie') ?? '')?.[0];
  if (!par) throw new Error('O login não trouxe o cookie do aparelho.');
  return par;
}

async function corpoDeErro(resposta: Response) {
  return (
    (await resposta.json()) as { erro: { codigo: string; mensagem: string; campos?: Record<string, string> } }
  ).erro;
}

describe('login e sessão', () => {
  test('RNF13 senha certa abre sessão com cookie HttpOnly, Secure e SameSite=Strict', async () => {
    const { app } = await appSemSessao();

    const resposta = await entrar(app, SENHA_DE_TESTE);

    expect(resposta.status).toBe(204);
    const setCookie = resposta.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(/^sessao=[A-Za-z0-9_-]{40,};/);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/');

    const eu = await pedir(app, 'GET', '/api/v1/sessao', { cookie: cookieDaResposta(resposta) });
    expect(eu.status).toBe(200);
    expect(await eu.json()).toMatchObject({ aparelho: 'celular' });
  });

  test('RNF13 senha errada dá NAO_AUTENTICADO', async () => {
    const { app } = await appSemSessao();

    const resposta = await entrar(app, 'outra-senha-qualquer');

    expect(resposta.status).toBe(401);
    expect(resposta.headers.get('Set-Cookie')).toBeNull();
    expect((await corpoDeErro(resposta)).codigo).toBe('NAO_AUTENTICADO');
  });

  test('RNF13 cinco senhas erradas bloqueiam por 15 minutos', async () => {
    const tempo = relogio();
    const { app } = await appSemSessao(tempo.agora);

    for (let i = 1; i <= 4; i++) expect((await entrar(app, `errada-numero-${i}-xx`)).status).toBe(401);
    const quinta = await entrar(app, 'errada-numero-5-xx');
    expect(quinta.status).toBe(429);
    expect((await corpoDeErro(quinta)).codigo).toBe('BLOQUEADO');

    // 6ª tentativa, mesmo com a senha certa: continua bloqueado.
    const sexta = await entrar(app, SENHA_DE_TESTE);
    expect(sexta.status).toBe(429);
    expect((await corpoDeErro(sexta)).codigo).toBe('BLOQUEADO');

    tempo.andar(14 * MINUTO);
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(429);

    tempo.andar(2 * MINUTO);
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(204);

    // O acerto zera a contagem: uma nova senha errada não bloqueia de novo.
    expect((await entrar(app, 'errada-de-novo-xxxx')).status).toBe(401);
  });

  test('RNF13 quem erra senha de fora não fecha o login do aparelho onde o dono já entrou', async () => {
    const tempo = relogio();
    const { app } = await appSemSessao(tempo.agora);

    // O dono entra uma vez pelo celular: a resposta traz o cookie do aparelho, com as mesmas travas.
    const primeira = await entrar(app, SENHA_DE_TESTE);
    expect(primeira.status).toBe(204);
    const aparelho = cookieDoAparelho(primeira);
    const setCookie = primeira.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toMatch(
      /aparelho=[A-Za-z0-9_-]{40,}; Max-Age=34560000; Path=\/; HttpOnly; Secure; SameSite=Strict/,
    );

    // Alguém de fora erra 5 senhas: o login de aparelho novo fecha.
    for (let i = 1; i <= 5; i++) await entrar(app, `errada-de-fora-${i}-xx`);
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(429);

    // O celular do dono, com o cookie do aparelho, continua entrando, e não ganha outro cookie.
    const doDono = await entrarComAparelho(app, SENHA_DE_TESTE, aparelho);
    expect(doDono.status).toBe(204);
    expect(doDono.headers.get('Set-Cookie')).not.toContain('aparelho=');
  });

  test('RNF13 cinco senhas erradas no aparelho conhecido fecham só esse aparelho', async () => {
    const tempo = relogio();
    const { app } = await appSemSessao(tempo.agora);
    const aparelho = cookieDoAparelho(await entrar(app, SENHA_DE_TESTE));

    for (let i = 1; i <= 4; i++) {
      expect((await entrarComAparelho(app, `errada-${i}-xxxxxx`, aparelho)).status).toBe(401);
    }
    expect((await entrarComAparelho(app, 'errada-5-xxxxxx', aparelho)).status).toBe(429);
    expect((await entrarComAparelho(app, SENHA_DE_TESTE, aparelho)).status).toBe(429);

    // A contagem geral, de aparelho novo, não foi tocada.
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(204);

    tempo.andar(16 * MINUTO);
    expect((await entrarComAparelho(app, SENHA_DE_TESTE, aparelho)).status).toBe(204);
  });

  test('RNF13 cookie de aparelho que não existe conta como aparelho novo', async () => {
    const { app } = await appSemSessao();
    for (let i = 1; i <= 5; i++) await entrar(app, `errada-de-fora-${i}-xx`);
    expect((await entrarComAparelho(app, SENHA_DE_TESTE, 'aparelho=inventado')).status).toBe(429);
  });

  test('RNF13 cinco tentativas ao mesmo tempo não passam do bloqueio', async () => {
    const { app } = await appSemSessao();

    const respostas = await Promise.all(
      Array.from({ length: 8 }, (_, i) => entrar(app, `errada-paralela-${i}-xx`)),
    );

    const status = respostas.map((r) => r.status).sort();
    // Só 5 senhas chegam a ser conferidas; as outras já encontram o bloqueio.
    expect(status.filter((s) => s === 401)).toHaveLength(4);
    expect(status.filter((s) => s === 429)).toHaveLength(4);
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(429);
  });

  test('RNF13 sessão vencida dá NAO_AUTENTICADO', async () => {
    const tempo = relogio();
    const { app, cookie } = await criarAppDeTeste({ agora: tempo.agora });

    tempo.andar(91 * DIA);
    const resposta = await pedir(app, 'GET', '/api/v1/sessao', { cookie });

    expect(resposta.status).toBe(401);
    expect((await corpoDeErro(resposta)).codigo).toBe('NAO_AUTENTICADO');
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

  test('RNF13 trocar a senha fecha as outras sessões', async () => {
    const { app, cookie } = await criarAppDeTeste();
    const outra = cookieDaResposta(await entrar(app, SENHA_DE_TESTE));
    const senhaNova = 'uma-frase-nova-bem-longa';

    const troca = await pedir(app, 'PUT', '/api/v1/senha', {
      cookie,
      corpo: { senha_atual: SENHA_DE_TESTE, senha_nova: senhaNova },
    });

    expect(troca.status).toBe(204);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie })).status).toBe(200);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie: outra })).status).toBe(401);
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(401);
    expect((await entrar(app, senhaNova)).status).toBe(204);
  });

  test('RNF13 trocar a senha com a senha atual errada dá NAO_AUTENTICADO', async () => {
    const { app, cookie } = await criarAppDeTeste();

    const troca = await pedir(app, 'PUT', '/api/v1/senha', {
      cookie,
      corpo: { senha_atual: 'nao-e-a-senha-atual', senha_nova: 'uma-frase-nova-bem-longa' },
    });

    expect(troca.status).toBe(401);
    expect((await corpoDeErro(troca)).codigo).toBe('NAO_AUTENTICADO');
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(204);
  });

  test('RNF13 sair de todos os aparelhos fecha todas as sessões, inclusive a de quem pediu', async () => {
    const { app, db, cookie } = await criarAppDeTeste();
    const outra = cookieDaResposta(await entrar(app, SENHA_DE_TESTE));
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
    expect((await entrar(app, SENHA_DE_TESTE)).status).toBe(204);
  });

  test('RNF13 sair fecha só esta sessão', async () => {
    const { app, cookie } = await criarAppDeTeste();
    const outra = cookieDaResposta(await entrar(app, SENHA_DE_TESTE));

    const saida = await pedir(app, 'DELETE', '/api/v1/sessao', { cookie });

    expect(saida.status).toBe(204);
    expect(saida.headers.get('Set-Cookie')).toMatch(/^sessao=;/);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie })).status).toBe(401);
    expect((await pedir(app, 'GET', '/api/v1/sessao', { cookie: outra })).status).toBe(200);
  });

  test('rota sem sessão dá 401 no formato de erro', async () => {
    const { app } = await appSemSessao();

    for (const [metodo, caminho] of [
      ['GET', '/api/v1/sessao'],
      ['POST', '/api/v1/operacoes/1/desfazer'],
      ['GET', '/api/v1/rota-que-nao-existe'],
    ] as const) {
      const resposta = await pedir(app, metodo, caminho, { cookie: 'sessao=token-inventado' });
      expect(resposta.status).toBe(401);
      const erro = await corpoDeErro(resposta);
      expect(erro.codigo).toBe('NAO_AUTENTICADO');
      expect(erro.mensagem).toBeTruthy();
    }
  });

  test('com sessão, a rota do Desfazer está montada e rota que não existe dá 404 no formato de erro', async () => {
    const { app, cookie } = await criarAppDeTeste();

    const desfazer = await pedir(app, 'POST', '/api/v1/operacoes/999/desfazer', { cookie, chave: 'chave-1' });
    expect(desfazer.status).toBe(404);
    expect((await corpoDeErro(desfazer)).codigo).toBe('NAO_ENCONTRADO');

    const inexistente = await pedir(app, 'GET', '/api/v1/rota-que-nao-existe', { cookie });
    expect(inexistente.status).toBe(404);
    expect((await corpoDeErro(inexistente)).codigo).toBe('NAO_ENCONTRADO');
  });

  test('login sem a senha no corpo dá VALIDACAO', async () => {
    const { app } = await appSemSessao();

    const resposta = await pedir(app, 'POST', '/api/v1/sessao', { corpo: { aparelho: 'celular' } });

    expect(resposta.status).toBe(400);
    const erro = await corpoDeErro(resposta);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.campos).toHaveProperty('senha');
  });

  test('dado errado no corpo explica em português, nunca com a mensagem em inglês do Zod', async () => {
    const { app } = await appSemSessao();

    for (const corpo of [{ senha: 123 }, null, [1, 2]]) {
      const resposta = await pedir(app, 'POST', '/api/v1/sessao', { corpo });
      expect(resposta.status).toBe(400);
      const erro = await corpoDeErro(resposta);
      expect(erro.codigo).toBe('VALIDACAO');
      for (const mensagem of Object.values(erro.campos ?? {})) {
        expect(mensagem).not.toMatch(/invalid|expected|received/i);
      }
    }
  });

  test('corpo grande demais é recusado antes de ser lido, até no login sem sessão', async () => {
    const { app } = await appSemSessao();

    const resposta = await app.request('/api/v1/sessao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senha: 'x', lixo: 'x'.repeat(200 * 1024) }),
    });

    expect(resposta.status).toBe(400);
    const erro = await corpoDeErro(resposta);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.mensagem).toBe('O pedido é grande demais.');
  });

  test('sem senha criada, o login explica como criar', async () => {
    const app = criarApp(abrirBanco(':memory:'));

    const resposta = await entrar(app, SENHA_DE_TESTE);

    expect(resposta.status).toBe(401);
    expect((await corpoDeErro(resposta)).mensagem).toContain('terminal do servidor');
  });
});

describe('saúde', () => {
  test('saúde responde sem login', async () => {
    const { app } = await appSemSessao();

    const resposta = await pedir(app, 'GET', '/api/v1/saude');

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ ok: true });
  });

  test('saúde dá 503 quando o banco não responde', async () => {
    const { app, db } = await appSemSessao();
    db.$client.close();

    const resposta = await pedir(app, 'GET', '/api/v1/saude');

    expect(resposta.status).toBe(503);
    expect(await resposta.json()).toEqual({ ok: false });
  });
});

describe('senha', () => {
  test('senha com menos de 12 caracteres é recusada', async () => {
    await expect(gerarHashSenha('curta-11chr')).rejects.toBeInstanceOf(ErroApi);

    const { app, cookie } = await criarAppDeTeste();
    const troca = await pedir(app, 'PUT', '/api/v1/senha', {
      cookie,
      corpo: { senha_atual: SENHA_DE_TESTE, senha_nova: 'curta-11chr' },
    });
    expect(troca.status).toBe(400);
    const erro = await corpoDeErro(troca);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.campos).toHaveProperty('senha_nova');
  });

  test('o hash é Argon2id e confere só a senha certa', async () => {
    const hash = await gerarHashSenha('uma-frase-bem-comprida');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await conferirSenha(hash, 'uma-frase-bem-comprida')).toBe(true);
    expect(await conferirSenha(hash, 'uma-frase-bem-comprid')).toBe(false);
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
