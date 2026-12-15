import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { desfazer } from '../src/comandos/desfazer';
import { executarComando, type Comando } from '../src/comandos/executar';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { categoria, operacao, operacao_item } from '../src/db/schema';
import { ErroApi, tratarErro } from '../src/erros';
import { rotasOperacoes } from '../src/rotas/operacoes';

// Comandos de teste. Os de verdade (lançar gasto, cadastrar entrada...) chegam nas tarefas 7 e 8.
const criarCategoria: Comando<{ nome: string }, { id: number }> = {
  nome: 'criar_categoria',
  esquema: z.object({ nome: z.string().min(1, 'escreva um nome') }),
  executar(reg, { nome }) {
    const id = reg.inserir('categoria', { nome, tipo: 'gasto', ordem: 8 });
    return { descricao: `Criou a categoria ${nome}`, resultado: { id } };
  },
};

const renomearCategoria: Comando<{ id: number; nome: string }, null> = {
  nome: 'renomear_categoria',
  esquema: z.object({ id: z.number().int().positive(), nome: z.string().min(1) }),
  executar(reg, { id, nome }) {
    reg.atualizar('categoria', id, { nome });
    return { descricao: `Renomeou a categoria para ${nome}`, resultado: null };
  },
};

// Um comando que muda várias coisas de uma vez, como "juntar repetidos".
const arrumarCategorias: Comando<{ apagar: number; renomear: number }, null> = {
  nome: 'arrumar_categorias',
  esquema: z.object({ apagar: z.number().int(), renomear: z.number().int() }),
  executar(reg, { apagar, renomear }) {
    reg.inserir('categoria', { nome: 'Pets', tipo: 'gasto', ordem: 9 });
    reg.atualizar('categoria', renomear, { nome: 'Mercado' });
    reg.apagar('categoria', apagar);
    return { descricao: 'Arrumou as categorias', resultado: null };
  },
};

const PESSOA = 'pessoa' as const;

function banco(): Banco {
  return abrirBanco(':memory:');
}

function categorias(db: Banco) {
  return db.select().from(categoria).orderBy(categoria.id).all();
}

function contar(db: Banco, tabela: typeof categoria | typeof operacao): number {
  return db.select().from(tabela).all().length;
}

function erroDe(fn: () => unknown): ErroApi {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof ErroApi) return erro;
    throw erro;
  }
  throw new Error('era para dar erro');
}

test('RN28 mesma chave duas vezes grava uma vez e devolve a mesma resposta', () => {
  const db = banco();
  const antes = contar(db, categoria);

  const primeira = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });
  // Segundo toque logo em seguida (a rede caiu e a tela reenviou): vale a primeira.
  const segunda = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });

  expect(segunda).toEqual(primeira);
  expect(contar(db, categoria)).toBe(antes + 1);
  expect(contar(db, operacao)).toBe(1);
});

test('RN28 a mesma chave com outro corpo dá CONFLITO e não grava nada', () => {
  const db = banco();
  executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });
  const antes = contar(db, categoria);

  const erro = erroDe(() =>
    executarComando(db, criarCategoria, { nome: 'Outra' }, { chave: 'k1', quem: PESSOA }),
  );

  expect(erro.codigo).toBe('CONFLITO');
  expect(erro.message).toBe('Essa chave já foi usada em outro pedido. Tente de novo.');
  expect(contar(db, categoria)).toBe(antes);
  expect(contar(db, operacao)).toBe(1);
});

test('RN28 a ordem das chaves do corpo não muda o pedido', () => {
  const db = banco();
  const primeira = executarComando(
    db,
    renomearCategoria,
    { id: 1, nome: 'Comida' },
    { chave: 'k1', quem: PESSOA },
  );
  const segunda = executarComando(
    db,
    renomearCategoria,
    { nome: 'Comida', id: 1 },
    { chave: 'k1', quem: PESSOA },
  );
  expect(segunda).toEqual(primeira);
});

test('RN28 a mesma chave noutro item do caminho dá CONFLITO', () => {
  const db = banco();
  const renomear = (id: number): Comando<{ nome: string }, null> => ({
    nome: 'renomear_categoria',
    alvo: id,
    esquema: z.object({ nome: z.string().min(1) }),
    executar(reg, { nome }) {
      reg.atualizar('categoria', id, { nome });
      return { descricao: `Renomeou a categoria para ${nome}`, resultado: null };
    },
  });
  executarComando(db, renomear(1), { nome: 'Comida' }, { chave: 'k1', quem: PESSOA });

  const erro = erroDe(() =>
    executarComando(db, renomear(2), { nome: 'Comida' }, { chave: 'k1', quem: PESSOA }),
  );

  expect(erro.codigo).toBe('CONFLITO');
  expect(categorias(db).find((c) => c.id === 2)?.nome).not.toBe('Comida');
});

test('RN28 operação gravada antes da impressão do pedido só confere o comando', () => {
  const db = banco();
  const primeira = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });
  db.update(operacao).set({ pedido_hash: null }).run();

  const segunda = executarComando(db, criarCategoria, { nome: 'Outra' }, { chave: 'k1', quem: PESSOA });

  expect(segunda).toEqual(primeira);
});

test('RN28 desfazer apaga o que foi criado', () => {
  const db = banco();
  const antes = categorias(db);
  const { operacao_id, resultado } = executarComando(
    db,
    criarCategoria,
    { nome: 'Pets' },
    { chave: 'k1', quem: PESSOA },
  );
  const item = db.select().from(operacao_item).where(eq(operacao_item.operacao_id, operacao_id)).get();
  expect(item).toMatchObject({ tabela: 'categoria', registro_id: resultado.id, versao: 1, antes_json: null });

  const desfeita = desfazer(db, operacao_id, { chave: 'k2', quem: PESSOA });

  expect(categorias(db)).toEqual(antes);
  const nova = db.select().from(operacao).where(eq(operacao.id, desfeita.operacao_id)).get();
  expect(nova?.desfaz_operacao_id).toBe(operacao_id);
});

test('RN28 desfazer depois de outra mudança no mesmo registro dá CONFLITO', () => {
  const db = banco();
  const criada = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: 'ia' });
  const renomeada = executarComando(
    db,
    renomearCategoria,
    { id: criada.resultado.id, nome: 'Bichos' },
    { chave: 'k2', quem: PESSOA },
  );

  const erro = erroDe(() => desfazer(db, criada.operacao_id, { chave: 'k3', quem: PESSOA }));
  expect(erro.codigo).toBe('CONFLITO');
  expect(erro.message).toBe('Isso mudou depois. Desfaça a mudança mais recente primeiro.');
  expect(categorias(db).at(-1)?.nome).toBe('Bichos');

  // Desfazendo a mais recente primeiro, a original passa.
  desfazer(db, renomeada.operacao_id, { chave: 'k4', quem: PESSOA });
  desfazer(db, criada.operacao_id, { chave: 'k5', quem: PESSOA });
  expect(categorias(db).some((c) => c.nome === 'Pets')).toBe(false);
});

test('RN28 mudança refeita pelo desfazer do desfazer continua dando CONFLITO', () => {
  const db = banco();
  const criada = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: 'ia' });
  const renomeada = executarComando(
    db,
    renomearCategoria,
    { id: criada.resultado.id, nome: 'Bichos' },
    { chave: 'k2', quem: PESSOA },
  );
  const voltou = desfazer(db, renomeada.operacao_id, { chave: 'k3', quem: PESSOA });
  desfazer(db, voltou.operacao_id, { chave: 'k4', quem: PESSOA }); // "Bichos" vale de novo

  const erro = erroDe(() => desfazer(db, criada.operacao_id, { chave: 'k5', quem: PESSOA }));
  expect(erro.codigo).toBe('CONFLITO');
  expect(categorias(db).at(-1)?.nome).toBe('Bichos');
});

test('RN28 comando com vários itens volta inteiro', () => {
  const db = banco();
  const antes = categorias(db);
  const [primeira, segunda] = antes;
  if (!primeira || !segunda) throw new Error('faltam as categorias da semente');

  const { operacao_id } = executarComando(
    db,
    arrumarCategorias,
    { apagar: primeira.id, renomear: segunda.id },
    { chave: 'k1', quem: 'busca' },
  );
  expect(categorias(db)).not.toEqual(antes);

  desfazer(db, operacao_id, { chave: 'k2', quem: PESSOA });
  expect(categorias(db)).toEqual(antes);
});

test('RN28 desfazer o desfazer volta ao estado anterior', () => {
  const db = banco();
  const criada = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });
  const depoisDeCriar = categorias(db);

  const desfeita = desfazer(db, criada.operacao_id, { chave: 'k2', quem: PESSOA });
  desfazer(db, desfeita.operacao_id, { chave: 'k3', quem: PESSOA });

  expect(categorias(db)).toEqual(depoisDeCriar);
});

test('erro no meio do comando não grava nada', () => {
  const db = banco();
  const antes = categorias(db);
  const quebra: Comando<{ nome: string }, null> = {
    nome: 'quebra',
    esquema: z.object({ nome: z.string() }),
    executar(reg, { nome }) {
      reg.inserir('categoria', { nome, tipo: 'gasto', ordem: 8 });
      throw new Error('falhou no fim');
    },
  };

  expect(() => executarComando(db, quebra, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA })).toThrow(
    'falhou no fim',
  );
  expect(categorias(db)).toEqual(antes);
  expect(contar(db, operacao)).toBe(0);
  expect(db.select().from(operacao_item).all()).toEqual([]);
});

test('Zod inválido vira VALIDACAO com o campo', () => {
  const db = banco();
  const erro = erroDe(() => executarComando(db, criarCategoria, { nome: '' }, { chave: 'k1', quem: PESSOA }));
  expect(erro.codigo).toBe('VALIDACAO');
  expect(erro.campos).toEqual({ nome: 'escreva um nome' });
  expect(contar(db, operacao)).toBe(0);
});

test('desfazer operação que não existe dá NAO_ENCONTRADO', () => {
  const erro = erroDe(() => desfazer(banco(), 999, { chave: 'k1', quem: PESSOA }));
  expect(erro.codigo).toBe('NAO_ENCONTRADO');
});

test('rota de desfazer usa a Chave-Comando e responde no formato de erro', async () => {
  const db = banco();
  const app = rotasOperacoes(db);
  app.onError(tratarErro);
  const criada = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'k1', quem: PESSOA });
  const pedir = (id: number | string, chave?: string) =>
    app.request(`/${id}/desfazer`, {
      method: 'POST',
      headers: chave ? { 'Chave-Comando': chave } : {},
    });

  const semChave = await pedir(criada.operacao_id);
  expect(semChave.status).toBe(400);
  expect(await semChave.json()).toMatchObject({ erro: { codigo: 'VALIDACAO' } });

  const ok = await pedir(criada.operacao_id, 'k2');
  expect(ok.status).toBe(200);
  const corpo = (await ok.json()) as { operacao_id: number };
  expect(corpo.operacao_id).toBeGreaterThan(criada.operacao_id);

  // O mesmo toque de novo devolve a mesma resposta, sem CONFLITO.
  const deNovo = await pedir(criada.operacao_id, 'k2');
  expect(await deNovo.json()).toEqual(corpo);

  const naoExiste = await pedir(999, 'k3');
  expect(naoExiste.status).toBe(404);
  expect(await naoExiste.json()).toMatchObject({ erro: { codigo: 'NAO_ENCONTRADO' } });
});

// ---- Revisão da S01: Desfazer com chaves estrangeiras ----

const criarEntradaComExcecao: Comando<Record<string, never>, { id: number }> = {
  nome: 'criar_entrada_com_excecao',
  esquema: z.object({}),
  executar(reg) {
    const id = reg.inserir('entrada', {
      nome: 'Freela',
      tipo: 'freela',
      valor_centavos: 50000,
      certeza: 'certa',
      recorrente: 1,
      dia_inicio: 5,
      dia_fim: 10,
    });
    reg.inserir('excecao_mes', { entrada_id: id, mes: '2027-01', tipo: 'nao_vai_vir' });
    return { descricao: 'Criou o freela', resultado: { id } };
  },
};

const apagarEntrada: Comando<{ id: number }, null> = {
  nome: 'apagar_entrada',
  esquema: z.object({ id: z.number().int().positive() }),
  executar(reg, { id }) {
    reg.apagar('entrada', id);
    return { descricao: 'Apagou a entrada', resultado: null };
  },
};

const lancarNaCategoria: Comando<{ categoria_id: number }, null> = {
  nome: 'lancar_na_categoria',
  esquema: z.object({ categoria_id: z.number().int().positive() }),
  executar(reg, { categoria_id }) {
    reg.inserir('lancamento', {
      origem: 'tela',
      sentido: 'sai',
      valor_centavos: 3000,
      data: '2026-12-13',
      mes_caixa: '2026-12',
      descricao: 'Ração',
      categoria_id,
      categoria_definida_por: 'pessoa',
      forma_pagamento: 'pix',
      conferido: 1,
    });
    return { descricao: 'Lançou a ração', resultado: null };
  },
};

test('RN28 desfazer o apagar de uma entrada devolve também as exceções dela', () => {
  const db = banco();
  const { resultado } = executarComando(db, criarEntradaComExcecao, {}, { chave: 'e1', quem: PESSOA });
  const apagou = executarComando(db, apagarEntrada, { id: resultado.id }, { chave: 'e2', quem: PESSOA });
  expect(db.$client.prepare('SELECT count(*) AS n FROM excecao_mes').get()).toEqual({ n: 0 });

  desfazer(db, apagou.operacao_id, { chave: 'e3', quem: PESSOA });

  expect(db.$client.prepare('SELECT entrada_id, mes, tipo FROM excecao_mes').all()).toEqual([
    { entrada_id: resultado.id, mes: '2027-01', tipo: 'nao_vai_vir' },
  ]);
});

test('RN28 desfazer a criação de algo que já está em uso avisa em vez de dar erro interno', () => {
  const db = banco();
  const criou = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'f1', quem: PESSOA });
  executarComando(db, lancarNaCategoria, { categoria_id: criou.resultado.id }, { chave: 'f2', quem: PESSOA });

  const erro = erroDe(() => desfazer(db, criou.operacao_id, { chave: 'f3', quem: PESSOA }));

  expect(erro.codigo).toBe('CONFLITO');
  expect(erro.message).toBe('Isso já está em uso. Desfaça antes o que usa este item.');
  expect(categorias(db).some((c) => c.nome === 'Pets')).toBe(true);
});

test('RN28 depois de desfazer o desfazer, a mudança pode ser desfeita de novo', () => {
  const db = banco();
  const criou = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'g1', quem: PESSOA });
  const desfez = desfazer(db, criou.operacao_id, { chave: 'g2', quem: PESSOA });
  desfazer(db, desfez.operacao_id, { chave: 'g3', quem: PESSOA });
  expect(categorias(db).some((c) => c.nome === 'Pets')).toBe(true);

  desfazer(db, criou.operacao_id, { chave: 'g4', quem: PESSOA });

  expect(categorias(db).some((c) => c.nome === 'Pets')).toBe(false);
  // E desfazer outra vez, agora sim, já foi desfeito.
  expect(erroDe(() => desfazer(db, criou.operacao_id, { chave: 'g5', quem: PESSOA })).message).toBe(
    'Isso já foi desfeito.',
  );
});

test('erro inesperado vai para o log com um código curto, que também aparece para a pessoa', async () => {
  const app = new Hono();
  app.onError(tratarErro);
  app.get('/quebra', () => {
    throw new Error('falha interna');
  });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  const resposta = await app.request('/quebra');
  const corpo = (await resposta.json()) as { erro: { codigo: string; mensagem: string } };

  expect(resposta.status).toBe(500);
  const codigo = /código ([a-z0-9]{8})/.exec(corpo.erro.mensagem)?.[1];
  expect(codigo).toBeDefined();
  expect(log).toHaveBeenCalledWith(expect.stringContaining(codigo ?? 'nada'), expect.any(Error));
  log.mockRestore();
});

// ---- QA da S01: falhas achadas tentando quebrar o app ----

const apagarCategoria: Comando<{ id: number }, null> = {
  nome: 'apagar_categoria',
  esquema: z.object({ id: z.number().int().positive() }),
  executar(reg, { id }) {
    reg.apagar('categoria', id);
    return { descricao: 'Apagou a categoria', resultado: null };
  },
};

test('RN28 a mesma chave num comando diferente dá CONFLITO, sem fingir que deu certo', () => {
  const db = banco();
  executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'q1', quem: PESSOA });

  const erro = erroDe(() =>
    executarComando(db, renomearCategoria, { id: 1, nome: 'Bichos' }, { chave: 'q1', quem: PESSOA }),
  );

  expect(erro.codigo).toBe('CONFLITO');
  expect(categorias(db).find((c) => c.id === 1)?.nome).not.toBe('Bichos');
  expect(contar(db, operacao)).toBe(1);
});

test('RN28 desfazer com a chave de outro comando dá CONFLITO e não desfaz nada', () => {
  const db = banco();
  const criou = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'q2', quem: PESSOA });

  const erro = erroDe(() => desfazer(db, criou.operacao_id, { chave: 'q2', quem: PESSOA }));

  expect(erro.codigo).toBe('CONFLITO');
  expect(categorias(db).some((c) => c.nome === 'Pets')).toBe(true);
});

test('RN28 desfazer o desfazer de um gasto cuja categoria foi apagada avisa em vez de dar erro interno', () => {
  const db = banco();
  const criou = executarComando(db, criarCategoria, { nome: 'Pets' }, { chave: 'q3', quem: PESSOA });
  const lancou = executarComando(
    db,
    lancarNaCategoria,
    { categoria_id: criou.resultado.id },
    { chave: 'q4', quem: PESSOA },
  );
  const desfez = desfazer(db, lancou.operacao_id, { chave: 'q5', quem: PESSOA });
  executarComando(db, apagarCategoria, { id: criou.resultado.id }, { chave: 'q6', quem: PESSOA });

  const erro = erroDe(() => desfazer(db, desfez.operacao_id, { chave: 'q7', quem: PESSOA }));

  expect(erro.codigo).toBe('CONFLITO');
  expect(erro.message).toBe('Algo que isso usa foi excluído. Desfaça antes a exclusão.');
  expect(db.$client.prepare('SELECT count(*) AS n FROM lancamento').get()).toEqual({ n: 0 });
});
