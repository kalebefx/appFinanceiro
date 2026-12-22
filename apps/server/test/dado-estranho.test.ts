// O que a Pluggy manda errado não derruba a busca (RNF11), e o número de cartão nunca é gravado (RF16;
// docs/seguranca-e-operacao.md, bloco 5). Meu Pluggy de mentira e números de cartão de teste, sem dado real.
import { randomUUID } from 'node:crypto';
import type { Transaction } from 'pluggy-sdk';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { paraLancamento, type LancamentoPluggy } from '../src/banco/cliente';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { mascararCartao } from '../src/texto';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

const AGORA = new Date('2026-12-15T15:00:00.000Z');
const CARTAO = '4111 1111 1111 1111';

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const todos = (db: Banco, sql: string) => db.$client.prepare(sql).all() as Record<string, unknown>[];
const avisos = (db: Banco) => todos(db, "SELECT texto FROM pergunta WHERE tipo = 'aviso' ORDER BY id");
const descricoes = (db: Banco) =>
  todos(db, 'SELECT descricao FROM lancamento ORDER BY id').map((l) => l['descricao']);
const execucoes = (db: Banco) =>
  todos(db, "SELECT resultado, novos FROM execucao WHERE rotina = 'busca' ORDER BY id");

const certa = (extra: Partial<LancamentoPluggy> = {}): LancamentoPluggy => ({
  ...transacaoFalsa({
    id: 'boa',
    conta_id: 'conta-a',
    data_hora: '2026-12-14T15:00:00.000Z',
    valor_centavos: -4500,
    descricao: 'Padaria',
  }),
  ...extra,
});

async function buscar(lancamentos: LancamentoPluggy[]) {
  const db = abrirBanco(':memory:');
  const dados = {
    item: itemFalso('item-a', 'Banco de Mentira'),
    contas: [contaFalsa('conta-a')],
    documento: '12345678909',
  };
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  // O de verdade filtra pela data na Pluggy; aqui a data ruim precisa chegar.
  pluggy.lancamentos = () => Promise.resolve(pluggy.cenario.lancamentos.map((l) => structuredClone(l)));
  executarComando(
    db,
    comandoLigarBanco(dados, '2026-12-01', {
      agora: '2026-12-01T15:00:00.000Z',
      hoje: '2026-12-01',
      mes: '2026-12',
    }),
    { item_id_pluggy: 'item-a', data_inicio: '2026-12-01' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  pluggy.cenario.lancamentos = lancamentos;
  const deNovo = (agora = AGORA) => buscarNoBanco(db, pluggy, agora, 'agenda');
  await deNovo();
  return { db, pluggy, deNovo };
}

describe('RNF11 uma transação ruim não derruba a busca', () => {
  test.each<[string, Partial<LancamentoPluggy>, string]>([
    ['valor que não é número', { valor_centavos: NaN }, 'Uber, de 14/12'],
    ['valor infinito', { valor_centavos: Infinity }, 'Uber, de 14/12'],
    ['valor enorme', { valor_centavos: 1e300 }, 'Uber, de 14/12'],
    ['meio centavo', { valor_centavos: 10.5 }, 'Uber, de 14/12'],
    ['data que não existe', { data_hora: 'ontem' }, 'Uber'],
    ['sem data', { data_hora: '' }, 'Uber'],
    ['data de outro século', { data_hora: '9999-12-31T00:00:00.000Z' }, 'Uber, de 31/12'],
    ['sem id', { id: null as unknown as string }, 'Uber, de 14/12'],
  ])('%s: a boa entra, a ruim é pulada e a pessoa sabe', async (_nome, ruim, qual) => {
    const { db, deNovo } = await buscar([certa({ id: 'ruim', descricao: 'Uber', ...ruim }), certa()]);
    expect(descricoes(db)).toEqual(['Padaria']);
    expect(execucoes(db)).toEqual([{ resultado: 'ok', novos: 1 }]);
    expect(avisos(db)).toEqual([
      {
        texto: `O Banco de Mentira mandou um lançamento que não consegui ler: ${qual}. Confira no extrato e anote aqui se faltar.`,
      },
    ]);
    // O log conta quantas, sem descrição nem valor.
    expect(log.mock.calls.flat()).toEqual([
      'Busca no banco 1: 1 lançamento pulado, sem id, data ou valor certo.',
    ]);

    // A mesma transação ruim na busca seguinte não avisa de novo.
    await deNovo(new Date(AGORA.getTime() + 60 * 60 * 1000));
    expect(avisos(db)).toHaveLength(1);
  });

  test('sem descrição não é ruim: entra com o nome de quem recebeu, ou um nome nosso', async () => {
    const { db } = await buscar([
      certa({ id: 'a', descricao: null as unknown as string, nome_contraparte: 'Maria' }),
      certa({ id: 'b', descricao: undefined as unknown as string }),
    ]);
    expect(descricoes(db)).toEqual(['Maria', 'Lançamento do banco']);
    expect(avisos(db)).toEqual([]);
  });

  test('muitas ruins de uma vez viram um aviso só por dia', async () => {
    const ruins = Array.from({ length: 30 }, (_, i) => certa({ id: `r${i}`, valor_centavos: NaN }));
    const { db, deNovo } = await buscar([...ruins, certa()]);
    await deNovo(new Date(AGORA.getTime() + 60 * 60 * 1000));
    expect(descricoes(db)).toEqual(['Padaria']);
    expect(avisos(db)).toEqual([
      {
        texto:
          'O Banco de Mentira mandou 30 lançamentos que não consegui ler. Confira no extrato e anote aqui o que faltar.',
      },
    ]);
  });

  test('a que já estava gravada e agora veio ruim continua na conta, não vira "sumiu"', async () => {
    const { db, pluggy, deNovo } = await buscar([certa()]);
    pluggy.cenario.lancamentos = [certa({ valor_centavos: NaN })];
    await deNovo(new Date(AGORA.getTime() + 60 * 60 * 1000));
    expect(todos(db, 'SELECT estado, valor_centavos FROM lancamento')).toEqual([
      { estado: 'interpretado', valor_centavos: 4500 },
    ]);
  });

  test('o cliente de verdade entrega a data ruim em vez de estourar na leitura', () => {
    const ruim = { id: 't', accountId: 'c', type: 'DEBIT', amount: 30, date: 'xx', description: null };
    expect(paraLancamento(ruim as unknown as Transaction)).toMatchObject({
      data_hora: '',
      valor_centavos: -3000,
      descricao: '',
    });
  });
});

describe('RF16 o número do cartão nunca é gravado', () => {
  test.each([
    [`meu cartão é ${CARTAO}, cvv 123`, 'meu cartão é ****, cvv ***'],
    ['4111111111111111', '****'],
    ['4111-1111-1111-1111', '****'],
    ['4111.1111.1111.1111', '****'],
    ['41111111 11111111', '****'],
    ['amex 3782 822463 10005 cvc: 1234', 'amex **** cvc: ***'],
    [`cartão ${CARTAO} 12/28 123`, 'cartão **** ***'],
    [
      `cartão ${CARTAO} validade 12/28 código de segurança 987`,
      'cartão **** validade 12/28 código de segurança ***',
    ],
    [`${CARTAO} 123`, '**** ***'],
    [`gastei 30 ${CARTAO}`, 'gastei 30 ****'],
    ['4111 1111\u200b 1111 1111', '****'],
    [`passei 300 reais no ${CARTAO}, no mercado`, 'passei 300 reais no ****, no mercado'],
    [`paguei no ${CARTAO} 300 reais`, 'paguei no **** 300 reais'],
    ['COMPRA CARTAO 5555555555554444 MERCADO', 'COMPRA CARTAO **** MERCADO'],
  ])('%s', (texto, mascarado) => {
    expect(mascararCartao(texto)).toBe(mascarado);
  });

  test.each([
    'gastei 30 no mercado',
    'pedido 4111111111111112', // não passa na conta do cartão
    'boleto 34191790010104351004791020150008291070026000',
    'boleto 34191.79001 01043.510047 91020.150008 8 29107002600000',
    'me liga no +55 11 98765-4321',
    'me liga no 5511987654321',
    'CNPJ 12.345.678/0001-90 e CPF 123.456.789-09',
    'gastei 100 200 300 500 200 nos cinco dias',
    'R$ 1.234.567.890.123,00',
    'id 3f2504e0-4f89-11d3-9a0c-0305e82c3301',
    'comprei 4 coisas\n1111 1111 1111',
  ])('não mascara à toa: %s', (texto) => {
    expect(mascararCartao(texto)).toBe(texto);
  });

  test('o que vem do banco perde o número antes de gravar, no lançamento e no bruto', async () => {
    const suja = transacaoFalsa({
      id: 'suja',
      conta_id: 'conta-a',
      data_hora: '2026-12-14T15:00:00.000Z',
      valor_centavos: -4500,
      descricao: `Compra ${CARTAO}\u0000 <b>Loja</b>\u202e`,
      nome: 'Loja 4111111111111111',
    });
    const { db } = await buscar([suja]);
    expect(descricoes(db)).toEqual(['Compra **** <b>Loja</b>']);
    const tudo = JSON.stringify([
      todos(db, 'SELECT * FROM lancamento_bruto'),
      todos(db, 'SELECT * FROM lancamento'),
      todos(db, 'SELECT * FROM operacao'),
      todos(db, 'SELECT * FROM operacao_item'),
    ]);
    expect(tudo.replace(/\D/g, '')).not.toContain('4111111111111111');
    // O id e o documento continuam inteiros: é por eles que a busca reconhece o lançamento.
    expect(todos(db, 'SELECT transacao_id_pluggy, documento_contraparte FROM lancamento_bruto')).toEqual([
      { transacao_id_pluggy: 'suja', documento_contraparte: '12345678000190' },
    ]);
  });

  test('a descrição comprida demais entra cortada, como a da tela', async () => {
    const { db } = await buscar([certa({ descricao: 'x'.repeat(1_000_000) })]);
    expect(String(descricoes(db)[0])).toHaveLength(200);
  });
});
