// A entrada que não caiu (RF06, RN05): a busca pergunta na revisão do dia, e a resposta dá a baixa, espera mais
// 5 dias ou tira da conta. Tudo com o Meu Pluggy de mentira: nenhum dado real.
import { randomUUID } from 'node:crypto';
import type { DetalheMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Revisao } from '../src/revisao/montar';
import { rodarNotificacao } from '../src/rotinas/notificacao';
import { criarAppDeTeste, json, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

type Linha = Record<string, unknown>;

const CNPJ = '11222333000181';
/** Um dia de janeiro de 2027, ao meio-dia de São Paulo. */
const jan = (d: number, hora = 12) => new Date(Date.UTC(2027, 0, d, hora + 3));
const PERGUNTA = 'Salário, R$ 3.000: era para cair até 05/01 e não achei no banco.';

async function preparar(dataInicio = '2027-01-01') {
  const relogio = { agora: jan(1) };
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => relogio.agora });
  const dados = { item: itemFalso('item-a', 'Banco'), contas: [contaFalsa('conta-a')], documento: null };
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  executarComando(
    db,
    comandoLigarBanco(dados, dataInicio, { agora: jan(1).toISOString(), hoje: '2027-01-01', mes: '2027-01' }),
    { item_id_pluggy: 'item-a', data_inicio: dataInicio },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, caminho, { cookie, chave: randomUUID(), ...(corpo === undefined ? {} : { corpo }) });
  const ler = async <T>(caminho: string) => json<T>(await pedir(app, 'GET', caminho, { cookie }));
  return {
    db,
    pluggy,
    mudar,
    /** A busca do dia, com o relógio do app no mesmo dia. */
    async buscar(quando: Date) {
      relogio.agora = quando;
      return buscarNoBanco(db, pluggy, quando, 'agenda');
    },
    /** O salário certo de R$ 3.000, do dia 1 ao 5, cadastrado em 01/01. Devolve o id. */
    async salario(campos: Linha = {}, criadoEm = jan(1)) {
      const corpo = {
        nome: 'Salário',
        tipo: 'salario',
        valor_centavos: 300000,
        certeza: 'certa',
        recorrente: 1,
        dia_inicio: 1,
        dia_fim: 5,
        documento: CNPJ,
        ...campos,
      };
      const r = await json<{ item: { id: number } }>(await mudar('POST', '/api/v1/entradas', corpo));
      db.$client
        .prepare('UPDATE entrada SET criado_em = ? WHERE id = ?')
        .run(criadoEm.toISOString(), r.item.id);
      return r.item.id;
    },
    perguntas: async () => (await ler<Revisao>('/api/v1/revisao')).perguntas,
    mes: (mes = '2027-01') => ler<DetalheMes>(`/api/v1/meses/${mes}`),
    async responder(id: number, resposta: string) {
      const r = await mudar('POST', `/api/v1/perguntas/${id}/responder`, { resposta });
      expect(r.status).toBe(200);
      return (await json<{ operacao_id: number }>(r)).operacao_id;
    },
    irPara(quando: Date) {
      relogio.agora = quando;
    },
  };
}

type Preparo = Awaited<ReturnType<typeof preparar>>;

async function atrasada(p: Preparo) {
  await p.salario();
  await p.buscar(jan(6));
  const [pergunta] = await p.perguntas();
  if (!pergunta) throw new Error('A busca não perguntou.');
  return pergunta;
}

const deposito = (
  id: string,
  dia: number,
  extra: { documento?: string | null; valor_centavos?: number } = {},
) =>
  transacaoFalsa({
    id,
    conta_id: 'conta-a',
    data_hora: jan(dia).toISOString(),
    valor_centavos: 300000,
    documento: CNPJ,
    ...extra,
  });

test('RN05 salário não caiu até o dia 5: a busca do dia 6 pergunta, e a do dia 7 não repete', async () => {
  const p = await preparar();
  await p.salario();
  await p.buscar(jan(5));
  expect(await p.perguntas()).toEqual([]);

  await p.buscar(jan(6));
  expect(await p.perguntas()).toMatchObject([
    { tipo: 'entrada_atrasada', texto: PERGUNTA, opcoes: ['Já recebi', 'Ainda vem', 'Não vai vir'] },
  ]);
  await p.buscar(jan(7));
  expect(await p.perguntas()).toHaveLength(1);
});

test('RN05 entrada incerta, com data nova no futuro ou marcada "não vai vir" não gera pergunta', async () => {
  const p = await preparar();
  await p.salario({ nome: 'Freela', certeza: 'incerta' });
  const nova = await p.salario({ nome: 'Com data nova' });
  const naoVem = await p.salario({ nome: 'Não vem' });
  await p.mudar('POST', `/api/v1/entradas/${nova}/excecoes`, {
    mes: '2027-01',
    tipo: 'data_nova',
    data_nova: '2027-01-15',
  });
  await p.mudar('POST', `/api/v1/entradas/${naoVem}/excecoes`, { mes: '2027-01', tipo: 'nao_vai_vir' });
  await p.buscar(jan(6));
  expect(await p.perguntas()).toEqual([]);

  // Passou a data nova também: agora pergunta, com ela.
  await p.buscar(jan(16));
  expect((await p.perguntas()).map((q) => q.texto)).toEqual([
    'Com data nova, R$ 3.000: era para cair até 15/01 e não achei no banco.',
  ]);
});

test('RN05 a entrada continua contando enquanto a pergunta está aberta', async () => {
  const p = await preparar();
  await p.salario();
  const antes = (await p.mes()).livre_centavos;
  await p.buscar(jan(6));
  expect(await p.perguntas()).toHaveLength(1);
  expect((await p.mes()).livre_centavos).toBe(antes);
});

test('RN05 "Não vai vir" tira da conta, e o Desfazer volta a entrada e a pergunta', async () => {
  const p = await preparar();
  const pergunta = await atrasada(p);
  const operacao = await p.responder(pergunta.id, 'Não vai vir');
  expect((await p.mes()).entradas_certas_centavos).toBe(0);
  expect(await p.perguntas()).toEqual([]);

  expect((await p.mudar('POST', `/api/v1/operacoes/${operacao}/desfazer`)).status).toBe(200);
  expect((await p.mes()).entradas_certas_centavos).toBe(300000);
  expect(await p.perguntas()).toHaveLength(1);
});

test('RN05 "Ainda vem" some da revisão e volta 5 dias depois', async () => {
  const p = await preparar();
  const pergunta = await atrasada(p);
  await p.responder(pergunta.id, 'Ainda vem');
  expect(await p.perguntas()).toEqual([]);
  expect((await p.mes()).entradas_certas_centavos).toBe(300000);
  await p.buscar(jan(10));
  expect(await p.perguntas()).toEqual([]);
  await p.buscar(jan(11));
  expect((await p.perguntas()).map((q) => q.id)).toEqual([pergunta.id]);
});

test('RN05 "Já recebi" dá baixa com o valor previsto', async () => {
  const p = await preparar();
  const pergunta = await atrasada(p);
  await p.responder(pergunta.id, 'Já recebi');
  const mes = await p.mes();
  expect(mes.entradas_certas_centavos).toBe(300000);
  expect(mes.linhas.find((l) => l.tipo === 'entrada')).toMatchObject({
    estado: 'real',
    real_centavos: 300000,
  });
});

test('RN03 "Já recebi" liga o depósito que o banco trouxe sem reconhecer, sem contar duas vezes', async () => {
  const p = await preparar();
  await p.salario({ documento: null });
  p.pluggy.cenario.lancamentos.push(deposito('t1', 5, { valor_centavos: 290000 }));
  await p.buscar(jan(6));
  const pergunta = (await p.perguntas()).find((q) => q.tipo === 'entrada_atrasada');
  await p.responder(pergunta?.id ?? 0, 'Já recebi');
  expect((await p.mes()).entradas_certas_centavos).toBe(290000);
});

test('RN05 o depósito chega com a pergunta aberta: a baixa automática fecha a pergunta', async () => {
  const p = await preparar();
  await atrasada(p);
  p.pluggy.cenario.lancamentos.push(deposito('t1', 8));
  await p.buscar(jan(8));
  expect((await p.perguntas()).filter((q) => q.tipo === 'entrada_atrasada')).toEqual([]);
  expect((await p.mes()).entradas_certas_centavos).toBe(300000);
});

test('RN05 "Recebi" e "outra data" na tela do mês também fecham a pergunta', async () => {
  const p = await preparar();
  const id = await p.salario();
  await p.buscar(jan(6));
  const excecao = { mes: '2027-01', tipo: 'data_nova', data_nova: '2027-01-15' };
  await p.mudar('POST', `/api/v1/entradas/${id}/excecoes`, excecao);
  expect(await p.perguntas()).toEqual([]);

  await p.buscar(jan(16));
  expect(await p.perguntas()).toHaveLength(1);
  await p.mudar('POST', '/api/v1/baixas', { tipo: 'entrada', id, mes: '2027-01' });
  expect(await p.perguntas()).toEqual([]);
});

test('RN05 entrada cadastrada depois do fim da janela não gera pergunta naquele mês', async () => {
  const p = await preparar();
  await p.salario({}, jan(6));
  await p.buscar(jan(7));
  expect(await p.perguntas()).toEqual([]);
});

test('RN05 banco ligado sem os dias da janela não pergunta: o depósito pode ter caído antes', async () => {
  const p = await preparar('2027-01-04');
  await p.salario();
  await p.buscar(jan(6));
  expect(await p.perguntas()).toEqual([]);
});

test('RN05 a busca que falhou não pergunta', async () => {
  const p = await preparar();
  await p.salario();
  p.pluggy.cenario.fora = true;
  await p.buscar(jan(6));
  expect(await p.perguntas()).toEqual([]);
});

test('RN05 a janela que acaba no último dia do mês é perguntada no começo do mês seguinte', async () => {
  const p = await preparar();
  await p.salario({ dia_inicio: 28, dia_fim: 31 });
  await p.buscar(jan(32));
  expect((await p.perguntas()).map((q) => q.texto)).toEqual([
    'Salário, R$ 3.000: era para cair até 31/01 e não achei no banco.',
  ]);
});

test('RN27 às 22h de São Paulo, a pergunta marcada para amanhã ainda não conta na notificação', async () => {
  const p = await preparar();
  const pergunta = await atrasada(p);
  await p.responder(pergunta.id, 'Ainda vem'); // volta em 11/01
  const enviados: string[] = [];
  const enviar = (_a: object, c: { corpo: string }) => {
    enviados.push(c.corpo);
    return Promise.resolve('ok' as const);
  };
  p.db.$client.prepare("UPDATE sessao SET push_assinatura_json = '{}', expira_em = '2028-01-01'").run();
  const terminou = (quando: Date) =>
    p.db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado)
         VALUES (?, 'revisao', 'agenda', ?, ?, 'ok')`,
      )
      .run(quando.toISOString(), quando.toISOString(), quando.toISOString());
  terminou(jan(10, 9));
  await rodarNotificacao(p.db, enviar, jan(10, 22));
  expect(enviados.filter((c) => c.includes('para conferir'))).toEqual([]);
  terminou(jan(11, 9));
  await rodarNotificacao(p.db, enviar, jan(11, 10));
  expect(enviados.filter((c) => c.includes('para conferir'))).toEqual(['1 coisa para conferir.']);
});
