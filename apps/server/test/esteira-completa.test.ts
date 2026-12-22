// Esteira 3 da busca (Tarefa 8 da S02): lançado à mão, baixa automática, regra aprendida, categoria da Pluggy
// e a conferência de saldo (RF04, RF09, RF28, RN06, RN21, RN23, RN26). E o teste mais valioso do projeto:
// um mês inteiro de mentira, no formato da Pluggy, passando pela esteira toda.
// Tudo com o Meu Pluggy de mentira: nenhuma chamada sai do computador, nenhum dado real.
import { randomUUID } from 'node:crypto';
import type { DetalheMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Banco } from '../src/db/abrir';
import { erroDe, json, prepararComRelogio } from './ajuda';
import {
  contaFalsa,
  criarPluggyFalso,
  itemFalso,
  transacaoFalsa,
  type PluggyFalso,
  type TransacaoFalsa,
} from './pluggy-falso';

type Linha = Record<string, unknown>;

// O meio-dia de São Paulo (15h UTC) de um dia de janeiro de 2027.
const jan = (d: number) => new Date(Date.UTC(2027, 0, d, 15));
const carimbo = (d: number, mes = 1) => new Date(Date.UTC(2027, mes - 1, d, 15)).toISOString();

const CPF_DA_PESSOA = '12345678909';
const CPF_DO_LOCADOR = '98765432100';
const CNPJ_DA_EMPRESA = '11222333000181';

/**
 * Um app com o relógio em 20/01/2027 e um banco ligado em 01/01 com a conta corrente `conta-a`, a poupança
 * `conta-b` e o cartão `cartao-a`, com os lançamentos desde 01/01.
 */
async function preparar(agora = jan(20)) {
  const base = await prepararComRelogio(agora);
  const dados = {
    item: itemFalso('item-a', 'Banco de Mentira'),
    contas: [
      contaFalsa('conta-a', { nome: 'Conta Corrente', saldo_centavos: 100000 }),
      contaFalsa('conta-b', { nome: 'Poupança', saldo_centavos: 5000 }),
      contaFalsa('cartao-a', {
        tipo: 'cartao',
        nome: 'Cartão Roxo',
        saldo_centavos: 0,
        dia_fechamento: 3,
        dia_vencimento: 10,
      }),
    ],
    documento: CPF_DA_PESSOA,
  };
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  executarComando(
    base.db,
    comandoLigarBanco(dados, '2027-01-01', {
      agora: jan(1).toISOString(),
      hoje: '2027-01-01',
      mes: '2027-01',
    }),
    { item_id_pluggy: 'item-a', data_inicio: '2027-01-01' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  const buscar = (quando = agora) => buscarNoBanco(base.db, pluggy, quando, 'agenda');
  return { ...base, pluggy, buscar };
}

function transacao(t: Partial<TransacaoFalsa> & Pick<TransacaoFalsa, 'id' | 'data_hora'>) {
  return transacaoFalsa({ conta_id: 'conta-a', valor_centavos: -4500, ...t });
}

function chegam(pluggy: PluggyFalso, ...ts: ReturnType<typeof transacao>[]): void {
  pluggy.cenario.lancamentos.push(...ts);
}

function todos(db: Banco, sql: string, ...params: unknown[]): Linha[] {
  return db.$client.prepare(sql).all(...params) as Linha[];
}

function um(db: Banco, sql: string, ...params: unknown[]): Linha {
  const linha = db.$client.prepare(sql).get(...params) as Linha | undefined;
  if (!linha) throw new Error(`Nada em: ${sql}`);
  return linha;
}

const doBruto = (db: Banco, transacaoId: string) =>
  um(
    db,
    `SELECT l.* FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
     WHERE b.transacao_id_pluggy = ?`,
    transacaoId,
  );

const perguntas = (db: Banco, tipo: string) =>
  todos(db, 'SELECT * FROM pergunta WHERE tipo = ? ORDER BY id', tipo);

const operacao = (db: Banco, comando: string) =>
  um(db, 'SELECT * FROM operacao WHERE comando = ? ORDER BY id DESC', comando);

const categoria = (db: Banco, codigo: string) =>
  um(db, 'SELECT id FROM categoria WHERE codigo = ?', codigo)['id'] as number;

type Mudar = (metodo: string, caminho: string, corpo?: unknown) => Promise<Response>;

async function criar(mudar: Mudar, caminho: string, corpo: unknown): Promise<number> {
  const resposta = await mudar('POST', caminho, corpo);
  if (resposta.status !== 201) throw new Error(`${caminho} deu ${resposta.status}: ${await resposta.text()}`);
  return (await json<{ item: { id: number } }>(resposta)).item.id;
}

const fixa = (mudar: Mudar, campos: Linha) =>
  criar(mudar, '/api/v1/contas-fixas', { tipo: 'moradia', valor_varia: 0, ...campos });

const salario = (mudar: Mudar, campos: Linha = {}) =>
  criar(mudar, '/api/v1/entradas', {
    nome: 'Salário',
    tipo: 'salario',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 1,
    dia_fim: 5,
    documento: CNPJ_DA_EMPRESA,
    ...campos,
  });

async function detalhe(ler: (c: string) => Promise<Response>, mes: string): Promise<DetalheMes> {
  return json<DetalheMes>(await ler(`/api/v1/meses/${mes}`));
}

describe('esteira 3: baixa automática (RN23, RN06, RF04, RF09)', () => {
  test('RN23 aluguel de R$ 1.200 pago por Pix ao mesmo CPF no dia 9 dá baixa', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const aluguel = await fixa(mudar, {
      nome: 'Aluguel',
      valor_centavos: 120000,
      dia_vencimento: 10,
      documento: CPF_DO_LOCADOR,
    });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(9), valor_centavos: -120000, documento: CPF_DO_LOCADOR }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      conta_fixa_id: aluguel,
      ligacao_definida_por: 'regra',
      mes_caixa: '2027-01',
      estado: 'interpretado',
    });
    expect(operacao(db, 'baixa_automatica')).toMatchObject({
      quem: 'busca',
      descricao: 'Aluguel R$ 1.200: marquei como paga',
    });
  });

  test('RN23 luz de R$ 143 com o nome CEMIG dá baixa e conta 143', async () => {
    const { db, mudar, ler, pluggy, buscar } = await preparar();
    const luz = await fixa(mudar, {
      nome: 'Luz',
      valor_centavos: 13000,
      valor_varia: 1,
      dia_vencimento: 15,
      nome_extrato: 'Cemíg',
    });
    chegam(
      pluggy,
      transacao({
        id: 't1',
        data_hora: carimbo(14),
        valor_centavos: -14300,
        documento: null,
        descricao: 'Pagamento cemig distribuição',
      }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({ conta_fixa_id: luz, ligacao_definida_por: 'regra' });
    const linha = (await detalhe(ler, '2027-01')).linhas.find((l) => l.ligado_a === luz);
    expect(linha).toMatchObject({ tipo: 'conta_fixa', real_centavos: 14300, estado: 'real' });
  });

  test('RN23 duas linhas da Vivo com o mesmo CNPJ viram pergunta', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const vivo = { tipo: 'internet_telefone', dia_vencimento: 12, documento: '02558157000162' };
    await fixa(mudar, { ...vivo, nome: 'Vivo casa', valor_centavos: 9900 });
    await fixa(mudar, { ...vivo, nome: 'Vivo celular', valor_centavos: 9500 });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(12), valor_centavos: -9900, documento: '02558157000162' }),
    );

    await buscar();

    const l = doBruto(db, 't1');
    expect(l['conta_fixa_id']).toBeNull();
    const [p] = perguntas(db, 'ligacao');
    expect(p).toMatchObject({ lancamento_id: l['id'], mes: '2027-01', criada_por: 'busca' });
    expect(JSON.parse(String(p?.['opcoes_json']))).toEqual(['Vivo casa', 'Vivo celular', 'Nenhuma']);
  });

  test('RN23 fixa de valor fixo com 15% de diferença vira pergunta e ocupa a previsão', async () => {
    const { db, mudar, ler, pluggy, buscar } = await preparar();
    const internet = await fixa(mudar, {
      nome: 'Internet',
      tipo: 'internet_telefone',
      valor_centavos: 12000,
      dia_vencimento: 10,
      documento: CNPJ_DA_EMPRESA,
    });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(10), valor_centavos: -13800, documento: CNPJ_DA_EMPRESA }),
    );

    await buscar();

    const l = doBruto(db, 't1');
    expect(l['conta_fixa_id']).toBeNull();
    expect(perguntas(db, 'ligacao')).toEqual([
      expect.objectContaining({ lancamento_id: l['id'], conta_fixa_id: internet, resposta: null }),
    ]);
    // RN03: os R$ 138 ficam no lugar dos R$ 120 previstos, sem contar duas vezes.
    const linha = (await detalhe(ler, '2027-01')).linhas.find((x) => x.ligado_a === internet);
    expect(linha).toMatchObject({ real_centavos: 13800, estado: 'a_conferir' });
  });

  test('RN06 salário de fevereiro caído em 30/01 dá baixa em fevereiro', async () => {
    const { db, mudar, pluggy, buscar } = await preparar(jan(31));
    const entrada = await salario(mudar);
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(30), valor_centavos: 300000, documento: CNPJ_DA_EMPRESA }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      entrada_id: entrada,
      mes_caixa: '2027-02',
      data: '2027-01-30',
      ligacao_definida_por: 'regra',
    });
  });

  test('RN05 entrada com data nova dá baixa quando cai na data nova', async () => {
    const { db, mudar, pluggy, buscar } = await preparar(jan(25));
    const entrada = await salario(mudar);
    const excecao = await mudar('POST', `/api/v1/entradas/${entrada}/excecoes`, {
      mes: '2027-01',
      tipo: 'data_nova',
      data_nova: '2027-01-20',
    });
    expect(excecao.status).toBe(201);
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(20), valor_centavos: 300000, documento: CNPJ_DA_EMPRESA }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({ entrada_id: entrada, mes_caixa: '2027-01' });
  });

  test('RN20 a baixa que a pessoa deu no pendente passa para o confirmado', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const aluguel = await fixa(mudar, {
      nome: 'Aluguel',
      valor_centavos: 120000,
      dia_vencimento: 10,
      documento: CPF_DO_LOCADOR,
    });
    const pix = { valor_centavos: -120000, documento: CPF_DO_LOCADOR };
    chegam(pluggy, transacao({ id: 'pendente', data_hora: carimbo(9), pendente: true, ...pix }));
    await buscar(jan(9));
    // O pendente espera confirmar: a busca não dá baixa nele, mas a pessoa pode.
    const pendente = doBruto(db, 'pendente');
    expect(pendente['conta_fixa_id']).toBeNull();
    const baixa = await mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: aluguel,
      lancamento_id: pendente['id'],
    });
    expect(baixa.status).toBe(200);

    pluggy.cenario.lancamentos = [transacao({ id: 'confirmado', data_hora: carimbo(10), ...pix })];
    await buscar(jan(11));

    expect(doBruto(db, 'pendente')['estado']).toBe('juntado');
    expect(doBruto(db, 'confirmado')).toMatchObject({
      conta_fixa_id: aluguel,
      ligacao_definida_por: 'pessoa',
      mes_caixa: '2027-01',
    });
  });

  test('RF04 baixa automática na entrada aparece como operação da busca', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    await salario(mudar, { documento: null, nome_extrato: 'Empresa de Mentira' });
    chegam(
      pluggy,
      transacao({
        id: 't1',
        data_hora: carimbo(5),
        valor_centavos: 290000,
        documento: null,
        descricao: 'TED EMPRESA DE MENTIRA LTDA',
      }),
    );

    await buscar();

    const op = operacao(db, 'baixa_automatica');
    expect(op).toMatchObject({ quem: 'busca', descricao: 'Salário R$ 2.900: marquei como recebido' });
    const desfeito = await mudar('POST', `/api/v1/operacoes/${String(op['id'])}/desfazer`);
    expect(desfeito.status).toBe(200);
    expect(doBruto(db, 't1')).toMatchObject({
      entrada_id: null,
      ligacao_definida_por: null,
      mes_caixa: '2027-01',
    });
  });

  test('RN23 baixa não passa na conta fixa pausada nem na previsão que já tem baixa', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const aluguel = await fixa(mudar, {
      nome: 'Aluguel',
      valor_centavos: 120000,
      dia_vencimento: 10,
      documento: CPF_DO_LOCADOR,
    });
    const academia = await fixa(mudar, {
      nome: 'Academia',
      tipo: 'saude',
      valor_centavos: 9000,
      dia_vencimento: 8,
      documento: CNPJ_DA_EMPRESA,
    });
    // Pausar ainda não tem rota (RF68, outro card): o status muda direto, só para montar o cenário.
    db.$client
      .prepare("UPDATE conta_fixa_status SET status = 'pausada' WHERE conta_fixa_id = ?")
      .run(academia);
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(9), valor_centavos: -120000, documento: CPF_DO_LOCADOR }),
      transacao({ id: 't2', data_hora: carimbo(11), valor_centavos: -120000, documento: CPF_DO_LOCADOR }),
      transacao({ id: 't3', data_hora: carimbo(8), valor_centavos: -9000, documento: CNPJ_DA_EMPRESA }),
    );

    await buscar();

    expect(doBruto(db, 't1')['conta_fixa_id']).toBe(aluguel);
    // O segundo Pix igual no mesmo mês não ganha a mesma baixa: fica a conferir, sem ocupar nada.
    expect(doBruto(db, 't2')['conta_fixa_id']).toBeNull();
    // A academia pausada não espera pagamento (RN24): o Pix conta como gasto, sem baixa nem pergunta.
    expect(doBruto(db, 't3')['conta_fixa_id']).toBeNull();
    expect(perguntas(db, 'ligacao')).toEqual([]);
  });
});

describe('esteira 3: lançado à mão e depois vindo do banco (RN21)', () => {
  test('RN21 gastei 40 no lanche na sexta e o banco trouxe 40 no sábado: um gasto só, com a categoria da pessoa', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const lazer = categoria(db, 'lazer');
    const aMao = await criar(mudar, '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 4000,
      data: '2027-01-15',
      descricao: 'lanche',
      categoria_id: lazer,
      forma_pagamento: 'pix',
    });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(16), valor_centavos: -4000, categoria: 'Eating out' }),
    );

    await buscar();

    const doBanco = doBruto(db, 't1');
    expect(doBanco).toMatchObject({
      estado: 'interpretado',
      categoria_id: lazer,
      categoria_definida_por: 'pessoa',
      data: '2027-01-16',
      valor_centavos: 4000,
    });
    expect(um(db, 'SELECT * FROM lancamento WHERE id = ?', aMao)).toMatchObject({
      estado: 'juntado',
      juntado_com_id: doBanco['id'],
      estado_definido_por: 'regra',
    });
    expect(operacao(db, 'juntar_lancado_a_mao')['quem']).toBe('busca');
  });

  test.each([
    ['a categoria da Pluggy', false, 'pluggy'],
    ['a regra aprendida', true, 'regra'],
  ])(
    'RN26 %s vence a que a IA escolheu no chat, e o gasto conta uma vez só',
    async (_nome, comRegra, quem) => {
      const { db, mudar, pluggy, buscar } = await preparar();
      const aMao = await criar(mudar, '/api/v1/lancamentos', {
        sentido: 'sai',
        valor_centavos: 4000,
        data: '2027-01-15',
        descricao: 'lanche',
        categoria_id: categoria(db, 'lazer'),
        forma_pagamento: 'pix',
      });
      db.$client
        .prepare("UPDATE lancamento SET origem = 'chat', categoria_definida_por = 'ia' WHERE id = ?")
        .run(aMao);
      const saude = categoria(db, 'saude');
      if (comRegra) {
        db.$client
          .prepare(
            "INSERT INTO regra_aprendida (criado_em, tipo_chave, chave, categoria_id) VALUES ('2027-01-01', 'documento', ?, ?)",
          )
          .run(CNPJ_DA_EMPRESA, saude);
      }
      chegam(
        pluggy,
        transacao({
          id: 't1',
          data_hora: carimbo(16),
          valor_centavos: -4000,
          categoria: 'Eating out',
          documento: CNPJ_DA_EMPRESA,
        }),
      );

      await buscar();

      expect(um(db, 'SELECT estado FROM lancamento WHERE id = ?', aMao)['estado']).toBe('juntado');
      const doBanco = doBruto(db, 't1');
      expect(doBanco['categoria_definida_por']).toBe(quem);
      expect(doBanco['categoria_id']).not.toBe(categoria(db, 'lazer'));
      if (comRegra) expect(doBanco['categoria_id']).toBe(saude);
    },
  );

  test('RN21 a pessoa disse 40 e o banco trouxe 44: pergunta', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const aMao = await criar(mudar, '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 4000,
      data: '2027-01-15',
      descricao: 'lanche',
      forma_pagamento: 'pix',
    });
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(15), valor_centavos: -4400 }));

    await buscar();

    const doBanco = doBruto(db, 't1');
    expect(um(db, 'SELECT estado FROM lancamento WHERE id = ?', aMao)['estado']).toBe('interpretado');
    expect(perguntas(db, 'juntar')).toEqual([
      expect.objectContaining({ lancamento_id: doBanco['id'], texto: 'É o lanche de R$ 40?' }),
    ]);
  });

  test('RN21 o lançado à mão com baixa passa a ligação para o do banco', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const academia = await fixa(mudar, {
      nome: 'Academia',
      tipo: 'saude',
      valor_centavos: 9000,
      dia_vencimento: 8,
    });
    const baixa = await mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: academia,
      data: '2027-01-08',
      forma_pagamento: 'pix',
    });
    expect(baixa.status).toBe(201);
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(9), valor_centavos: -9000, documento: null }));

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      conta_fixa_id: academia,
      ligacao_definida_por: 'pessoa',
      mes_caixa: '2027-01',
    });
    expect(
      todos(db, "SELECT id FROM lancamento WHERE conta_fixa_id = ? AND estado = 'interpretado'", academia),
    ).toHaveLength(1);
  });
});

describe('esteira 3: desejo comprado e parcela de dívida vindos do banco (RN20, RN21, foco da revisão 1 da S03)', () => {
  test('RN21 a compra do banco junta no desejo comprado e continua como desejo', async () => {
    const { db, mudar, ler, pluggy, buscar } = await preparar();
    const tv = await criar(mudar, '/api/v1/desejos', {
      descricao: 'TV',
      valor_parcela_centavos: 200000,
      mes: '2027-01',
    });
    const comprou = await mudar('POST', `/api/v1/desejos/${tv}/comprar`, {
      data: '2027-01-15',
      forma_pagamento: 'pix',
    });
    expect(comprou.status).toBe(200);
    const antes = await detalhe(ler, '2027-01');
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(16), valor_centavos: -200000 }));

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      estado: 'interpretado',
      desejo_id: tv,
      ligacao_definida_por: 'pessoa',
      mes_caixa: '2027-01',
    });
    const depois = await detalhe(ler, '2027-01');
    // A TV não cai no dia a dia: continua um desejo de R$ 2.000, uma vez só.
    expect(depois.desejos_centavos).toBe(200000);
    expect(depois.dia_a_dia_centavos).toBe(antes.dia_a_dia_centavos);
    expect(depois.linhas.filter((l) => l.tipo === 'desejo')).toEqual([
      expect.objectContaining({ descricao: 'TV', real_centavos: 200000 }),
    ]);
  });

  test('RN21 a parcela da dívida paga à mão passa a ligação para a do banco', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const divida = await criar(mudar, '/api/v1/dividas', {
      pessoa: 'Tia Rosa',
      descricao: 'Geladeira',
      total_centavos: 18000,
      numero_parcelas: 2,
      primeiro_mes: '2027-01',
    });
    const baixa = await mudar('POST', '/api/v1/baixas', {
      tipo: 'divida',
      id: divida,
      data: '2027-01-08',
      forma_pagamento: 'pix',
    });
    expect(baixa.status).toBe(201);
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(9), valor_centavos: -9000, documento: null }));

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      divida_id: divida,
      numero_parcela: 1,
      ligacao_definida_por: 'pessoa',
      mes_caixa: '2027-01',
    });
    expect(
      todos(db, "SELECT id FROM lancamento WHERE divida_id = ? AND estado = 'interpretado'", divida),
    ).toHaveLength(1);
  });

  test('RF20 ligar à dívida um gasto com pergunta de ligação aberta fecha a pergunta no mesmo comando', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    await fixa(mudar, {
      nome: 'Internet',
      tipo: 'internet_telefone',
      valor_centavos: 12000,
      dia_vencimento: 10,
      documento: CNPJ_DA_EMPRESA,
    });
    const divida = await criar(mudar, '/api/v1/dividas', {
      pessoa: 'Loja',
      descricao: 'Celular',
      valor_parcela_centavos: 13800,
      numero_parcelas: 2,
      primeiro_mes: '2027-01',
    });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(10), valor_centavos: -13800, documento: CNPJ_DA_EMPRESA }),
    );
    await buscar();
    const l = doBruto(db, 't1');
    expect(perguntas(db, 'ligacao')).toEqual([expect.objectContaining({ resposta: null })]);

    const ligou = await mudar('POST', '/api/v1/baixas', {
      tipo: 'divida',
      id: divida,
      lancamento_id: l['id'],
    });
    expect(ligou.status).toBe(200);
    expect(perguntas(db, 'ligacao')).toEqual([
      expect.objectContaining({ resposta: 'Ligado a Celular (1/2)' }),
    ]);

    // O Desfazer leva a baixa e reabre a pergunta.
    const { operacao_id } = await json<{ operacao_id: number }>(ligou);
    expect((await mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`)).status).toBe(200);
    expect(perguntas(db, 'ligacao')).toEqual([expect.objectContaining({ resposta: null })]);
  });

  test('RN22 a parcela da dívida que o banco cancelou sai da conta e avisa', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const divida = await criar(mudar, '/api/v1/dividas', {
      pessoa: 'Tia Rosa',
      descricao: 'Geladeira',
      valor_parcela_centavos: 9000,
      numero_parcelas: 2,
      primeiro_mes: '2027-01',
    });
    chegam(
      pluggy,
      transacao({ id: 'cancelada', data_hora: carimbo(18), pendente: true, valor_centavos: -9000 }),
    );
    await buscar(jan(18));
    const l = doBruto(db, 'cancelada');
    expect(
      (await mudar('POST', '/api/v1/baixas', { tipo: 'divida', id: divida, lancamento_id: l['id'] })).status,
    ).toBe(200);

    pluggy.cenario.lancamentos = [];
    await buscar(jan(20));

    expect(doBruto(db, 'cancelada')['estado']).toBe('sumiu');
    expect(perguntas(db, 'aviso')).toEqual([
      expect.objectContaining({
        lancamento_id: l['id'],
        texto: 'A compra de R$ 90 foi cancelada pelo banco.',
      }),
    ]);
  });

  test('RN20 o pendente com a parcela da dívida passa a ligação para o confirmado', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const divida = await criar(mudar, '/api/v1/dividas', {
      pessoa: 'Tia Rosa',
      descricao: 'Geladeira',
      valor_parcela_centavos: 9000,
      numero_parcelas: 2,
      primeiro_mes: '2027-01',
    });
    const pix = { valor_centavos: -9000, documento: CPF_DO_LOCADOR };
    chegam(pluggy, transacao({ id: 'pendente', data_hora: carimbo(9), pendente: true, ...pix }));
    await buscar(jan(9));
    const ligou = await mudar('POST', '/api/v1/baixas', {
      tipo: 'divida',
      id: divida,
      lancamento_id: doBruto(db, 'pendente')['id'],
    });
    expect(ligou.status).toBe(200);

    pluggy.cenario.lancamentos = [transacao({ id: 'confirmado', data_hora: carimbo(10), ...pix })];
    await buscar(jan(11));

    expect(doBruto(db, 'pendente')['estado']).toBe('juntado');
    expect(doBruto(db, 'confirmado')).toMatchObject({
      divida_id: divida,
      numero_parcela: 1,
      ligacao_definida_por: 'pessoa',
      mes_caixa: '2027-01',
    });
  });
});

describe('esteira 3: regra aprendida e quem definiu (RN26, RF28)', () => {
  test('RN26 a pessoa mudou para Lanche e a busca seguinte não muda', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const lanche = await criar(mudar, '/api/v1/categorias', { nome: 'Lanche', tipo: 'gasto' });
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(10), descricao: 'JOAO S.', categoria: 'Groceries' }),
    );
    await buscar(jan(11));
    const l = doBruto(db, 't1');
    expect(l).toMatchObject({ categoria_id: categoria(db, 'alimentacao'), categoria_definida_por: 'pluggy' });

    expect(
      (await mudar('PATCH', `/api/v1/lancamentos/${String(l['id'])}`, { categoria_id: lanche })).status,
    ).toBe(200);
    // A busca seguinte relê a mesma transação, agora com outra categoria da Pluggy.
    pluggy.cenario.lancamentos[0]!.categoria = 'Transfers';
    await buscar(jan(12));

    expect(doBruto(db, 't1')).toMatchObject({ categoria_id: lanche, categoria_definida_por: 'pessoa' });
  });

  test('RN26 regra pelo documento vem antes da regra pela descrição', async () => {
    const { db, pluggy, buscar } = await preparar();
    const saude = categoria(db, 'saude');
    const compras = categoria(db, 'compras');
    const regra = db.$client.prepare(
      "INSERT INTO regra_aprendida (criado_em, tipo_chave, chave, categoria_id) VALUES ('2027-01-01', ?, ?, ?)",
    );
    regra.run('documento', '11122233344', saude);
    regra.run('descricao', 'FARMACIA', compras);
    chegam(
      pluggy,
      transacao({
        id: 't1',
        data_hora: carimbo(10),
        descricao: 'Farmácia',
        documento: '11122233344',
        valor_centavos: -3000,
      }),
      transacao({
        id: 't2',
        data_hora: carimbo(10),
        descricao: ' farmácia ',
        documento: '55566677788',
        categoria: 'Pharmacy',
      }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({ categoria_id: saude, categoria_definida_por: 'regra' });
    // A regra é mais forte que a categoria da Pluggy (Pharmacy seria Saúde).
    expect(doBruto(db, 't2')).toMatchObject({ categoria_id: compras, categoria_definida_por: 'regra' });
    expect(
      todos(db, "SELECT descricao FROM operacao WHERE comando = 'categoria_por_regra' ORDER BY id"),
    ).toEqual([
      { descricao: 'Farmácia R$ 30: lancei em Saúde' },
      { descricao: 'farmácia R$ 45: lancei em Compras' },
    ]);
  });

  test('RF28 corrigir a categoria de um lançamento do banco ensina a regra, e o Desfazer leva as duas', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const lazer = categoria(db, 'lazer');
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(10), documento: '55566677788' }));
    await buscar(jan(11));
    const l = doBruto(db, 't1');

    const resposta = await mudar('PATCH', `/api/v1/lancamentos/${String(l['id'])}`, { categoria_id: lazer });
    const { operacao_id } = await json<{ operacao_id: number }>(resposta);
    expect(todos(db, 'SELECT tipo_chave, chave, categoria_id FROM regra_aprendida')).toEqual([
      { tipo_chave: 'documento', chave: '55566677788', categoria_id: lazer },
    ]);

    // O próximo do mesmo documento já chega com a categoria.
    chegam(pluggy, transacao({ id: 't2', data_hora: carimbo(11), documento: '55566677788' }));
    await buscar(jan(12));
    expect(doBruto(db, 't2')).toMatchObject({ categoria_id: lazer, categoria_definida_por: 'regra' });

    // Desfazer a correção leva a regra junto (a categoria do t2 fica: veio de outra operação).
    expect((await mudar('POST', `/api/v1/operacoes/${String(operacao_id)}/desfazer`)).status).toBe(200);
    expect(todos(db, 'SELECT * FROM regra_aprendida')).toEqual([]);
    expect(doBruto(db, 't1')).toMatchObject({ categoria_id: null, categoria_definida_por: null });
  });

  test('RF28 sem documento, a regra é pela descrição normalizada', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const lazer = categoria(db, 'lazer');
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(10), documento: null, descricao: 'Pão  de Açúcar' }),
    );
    await buscar(jan(11));

    await mudar('PATCH', `/api/v1/lancamentos/${String(doBruto(db, 't1')['id'])}`, { categoria_id: lazer });

    expect(todos(db, 'SELECT tipo_chave, chave FROM regra_aprendida')).toEqual([
      { tipo_chave: 'descricao', chave: 'PAO DE ACUCAR' },
    ]);
  });

  test('RN26 mudar um lançamento só não muda a regra que já existe', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    const lazer = categoria(db, 'lazer');
    const compras = categoria(db, 'compras');
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(10), documento: '55566677788' }));
    await buscar(jan(11));
    const id = String(doBruto(db, 't1')['id']);

    await mudar('PATCH', `/api/v1/lancamentos/${id}`, { categoria_id: lazer });
    await mudar('PATCH', `/api/v1/lancamentos/${id}`, { categoria_id: compras });

    expect(doBruto(db, 't1')['categoria_id']).toBe(compras);
    expect(todos(db, 'SELECT categoria_id FROM regra_aprendida')).toEqual([{ categoria_id: lazer }]);
  });

  test('a categoria da Pluggy entra traduzida, e a sem tradução fica para a IA', async () => {
    const { db, pluggy, buscar } = await preparar();
    chegam(
      pluggy,
      transacao({ id: 't1', data_hora: carimbo(10), categoria: 'Gas stations' }),
      transacao({ id: 't2', data_hora: carimbo(10), categoria: 'Categoria que não existe' }),
      transacao({ id: 't3', data_hora: carimbo(10), valor_centavos: 5000, categoria: 'Groceries' }),
    );

    await buscar();

    expect(doBruto(db, 't1')).toMatchObject({
      categoria_id: categoria(db, 'transporte'),
      categoria_definida_por: 'pluggy',
    });
    expect(doBruto(db, 't2')['categoria_id']).toBeNull();
    // As 8 categorias da tradução são de gasto: a entrada fica sem.
    expect(doBruto(db, 't3')['categoria_id']).toBeNull();
    expect(todos(db, "SELECT id FROM operacao WHERE comando = 'categoria_por_regra'")).toEqual([]);
  });
});

describe('conferir um lançamento (RN03)', () => {
  test('RN03 conferir marca o lançamento do banco como conferido, com Desfazer', async () => {
    const { db, mudar, pluggy, buscar } = await preparar();
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(10) }));
    await buscar();
    const id = String(doBruto(db, 't1')['id']);

    const resposta = await mudar('POST', `/api/v1/lancamentos/${id}/conferir`);
    expect(resposta.status).toBe(200);
    const { operacao_id, item } = await json<{ operacao_id: number; item: Linha }>(resposta);
    expect(item).toMatchObject({ conferido: 1 });

    const deNovo = await mudar('POST', `/api/v1/lancamentos/${id}/conferir`);
    expect(deNovo.status).toBe(409);
    expect((await erroDe(deNovo)).mensagem).toBe('Esse lançamento já foi conferido.');

    expect((await mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`)).status).toBe(200);
    expect(doBruto(db, 't1')['conferido']).toBe(0);
    expect((await mudar('POST', '/api/v1/lancamentos/9999/conferir')).status).toBe(404);
  });
});

describe('esteira 3: conferência de saldo', () => {
  test('saldo que não bate vira aviso uma vez', async () => {
    const { db, pluggy, buscar } = await preparar();
    const conta = pluggy.cenario.itens['item-a']!.contas[0]!;
    chegam(pluggy, transacao({ id: 't1', data_hora: carimbo(5), valor_centavos: -4500 }));
    conta.saldo_centavos = 95500;
    await buscar(jan(6));
    // Na primeira busca, o saldo inicial sai do saldo de hoje menos o que entrou desde a data de início.
    expect(
      um(db, "SELECT saldo_inicial_centavos FROM conta_banco WHERE conta_id_pluggy = 'conta-a'"),
    ).toEqual({
      saldo_inicial_centavos: 100000,
    });

    chegam(pluggy, transacao({ id: 't2', data_hora: carimbo(7), valor_centavos: -2000 }));
    conta.saldo_centavos = 93500;
    await buscar(jan(8));
    expect(perguntas(db, 'aviso')).toEqual([]);

    // Faltou um lançamento de R$ 55: o banco diz 88.000, e a soma dá 93.500.
    conta.saldo_centavos = 88000;
    await buscar(jan(9));
    await buscar(jan(10));
    expect(perguntas(db, 'aviso')).toEqual([
      expect.objectContaining({
        chave: expect.stringMatching(/^saldo:\d+:-5500$/) as unknown,
        texto:
          'No Conta Corrente, o saldo do banco e os lançamentos não batem por R$ 55. Pode faltar lançamento.',
        opcoes_json: JSON.stringify(['Ok']),
      }),
    ]);
  });
});

describe('esteira completa', () => {
  test('o mês inteiro de mentira passa pela esteira com a sobra certa', async () => {
    const { db, mudar, ler, pluggy, buscar } = await preparar(jan(1));
    const [contaCorrente, poupanca] = pluggy.cenario.itens['item-a']!.contas;
    const cartaoBanco = um(db, "SELECT id FROM conta_banco WHERE conta_id_pluggy = 'cartao-a'")['id'];
    await criar(mudar, '/api/v1/cartoes', {
      apelido: 'Roxo',
      dia_fechamento: 3,
      dia_vencimento: 10,
      conta_banco_id: cartaoBanco,
    });
    await salario(mudar);
    await fixa(mudar, {
      nome: 'Aluguel',
      valor_centavos: 120000,
      dia_vencimento: 10,
      documento: CPF_DO_LOCADOR,
    });
    await fixa(mudar, {
      nome: 'Luz',
      valor_centavos: 13000,
      valor_varia: 1,
      dia_vencimento: 15,
      nome_extrato: 'CEMIG',
    });
    await criar(mudar, '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 6200,
      data: '2027-01-12',
      descricao: 'mercado',
      categoria_id: categoria(db, 'alimentacao'),
      forma_pagamento: 'debito',
    });

    // Primeira quinzena: a conta corrente tinha R$ 500 em 01/01.
    chegam(
      pluggy,
      transacao({ id: 'salario', data_hora: carimbo(5), valor_centavos: 300000, documento: CNPJ_DA_EMPRESA }),
      transacao({ id: 'aluguel', data_hora: carimbo(9), valor_centavos: -120000, documento: CPF_DO_LOCADOR }),
      transacao({
        id: 'fatura',
        data_hora: carimbo(10),
        valor_centavos: -20000,
        documento: null,
        descricao: 'PAGAMENTO FATURA CARTAO',
        categoria: 'Credit card payment',
      }),
      transacao({ id: 'mercado', data_hora: carimbo(12), valor_centavos: -6200, categoria: 'Groceries' }),
      transacao({
        id: 'luz',
        data_hora: carimbo(14),
        valor_centavos: -14300,
        documento: null,
        descricao: 'CEMIG',
      }),
      transacao({ id: 'pendente', data_hora: carimbo(15), valor_centavos: -4500, pendente: true }),
      transacaoFalsa({
        id: 'parcela',
        conta_id: 'cartao-a',
        data_hora: carimbo(6),
        valor_centavos: -10000,
        descricao: 'LOJA PARCELADA',
        cartao: { parcela: { numero: 1, total: 3 } },
      }),
      transacaoFalsa({
        id: 'fatura-no-cartao',
        conta_id: 'cartao-a',
        data_hora: carimbo(10),
        valor_centavos: 20000,
        descricao: 'PAGAMENTO RECEBIDO',
        categoria: 'Credit card payment',
        cartao: {},
      }),
    );
    contaCorrente!.saldo_centavos = 189500;
    poupanca!.saldo_centavos = 10000;
    await buscar(jan(15));

    // Segunda quinzena: o pendente volta confirmado com outro id, e R$ 500 vão para a poupança.
    pluggy.cenario.lancamentos = pluggy.cenario.lancamentos.filter((t) => t.id !== 'pendente');
    chegam(
      pluggy,
      transacao({ id: 'confirmado', data_hora: carimbo(16), valor_centavos: -4500 }),
      transacao({
        id: 'transferencia',
        data_hora: carimbo(18),
        valor_centavos: -50000,
        documento: CPF_DA_PESSOA,
      }),
      transacaoFalsa({
        id: 'transferencia-chegou',
        conta_id: 'conta-b',
        data_hora: carimbo(18),
        valor_centavos: 50000,
        documento: CPF_DA_PESSOA,
      }),
    );
    contaCorrente!.saldo_centavos = 135000;
    poupanca!.saldo_centavos = 60000;
    await buscar(new Date(Date.UTC(2027, 1, 1, 15)));

    // Nada órfão: todo bruto tem exatamente um lançamento, em um dos quatro estados.
    expect(
      todos(
        db,
        `SELECT b.id FROM lancamento_bruto b LEFT JOIN lancamento l ON l.lancamento_bruto_id = b.id
          GROUP BY b.id HAVING count(l.id) <> 1`,
      ),
    ).toEqual([]);
    expect(todos(db, 'SELECT estado, count(*) AS n FROM lancamento GROUP BY estado ORDER BY estado')).toEqual(
      [
        { estado: 'fora_da_conta', n: 4 },
        { estado: 'interpretado', n: 6 },
        { estado: 'juntado', n: 2 },
      ],
    );
    // O saldo bate nas duas contas: nenhum aviso.
    expect(perguntas(db, 'aviso').filter((p) => String(p['chave']).startsWith('saldo:'))).toEqual([]);

    // A sobra de janeiro, à mão: salário 3.000 − aluguel 1.200 − luz 143 − (mercado 62 + compra 45 +
    // fatura sem compras registradas 200) = 1.350. A parcela da loja cai na fatura de fevereiro.
    const [janeiro] = await json<{ livre_centavos: number }[]>(
      await ler('/api/v1/meses?de=2027-01&ate=2027-01'),
    );
    expect(janeiro?.livre_centavos).toBe(300000 - 120000 - 14300 - (6200 + 4500 + 20000));
  });
});
