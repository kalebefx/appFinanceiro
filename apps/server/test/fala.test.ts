// RNF03, RN26: o dia e a categoria que a IA manda são conferidos com o que a pessoa escreveu.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { categoriaDita, diaFoiDito, lerFala } from '../src/chat/fala';
import type { EventoDoChat } from '../src/chat/eventos';
import type { Banco } from '../src/db/abrir';
import { chama, modeloFalso, preparar, semFim, usa, type Passo } from './chat-falso';

type Linha = Record<string, unknown>;
// Sexta-feira, 18/12/2026: o dia dos testes do chat.
const HOJE = '2026-12-18';
const fala = (texto: string, ...antes: { texto: string; dia: string }[]) =>
  lerFala(antes, { texto, dia: HOJE });

describe('o dia que a pessoa disse', () => {
  test.each([
    ['gastei 30 no mercado', '2026-12-18', true],
    ['gastei 30 no mercado', '2026-12-17', false],
    ['ontem gastei 30', '2026-12-17', true],
    ['ontem gastei 30', '2026-12-16', false],
    // A IA esqueceu o "ontem": ia para hoje, calado.
    ['ontem gastei 30', '2026-12-18', false],
    ['30 ontem no mercado e 20 hoje no lanche', '2026-12-18', true],
    ['anteontem', '2026-12-16', true],
    ['anteontem', '2026-12-17', false],
    ['há três dias', '2026-12-15', true],
    ['faz 3 dias', '2026-12-14', false],
    ['3 dias atrás', '2026-12-15', true],
    ['foi dia 5', '2026-12-05', true],
    ['foi dia 5', '2026-12-06', false],
    ['foi dia 20', '2026-11-20', true],
    ['foi dia 5', '2026-10-05', false],
    ['no dia primeiro', '2026-12-01', true],
    ['5 de novembro', '2026-11-05', true],
    ['em 05/11', '2026-11-05', true],
    ['em 05/11/2025', '2025-11-05', true],
    ['em 05/11/25', '2026-11-05', false],
    ['na segunda', '2026-12-14', true],
    ['na segunda-feira', '2026-12-15', false],
    ['sexta passada', '2026-12-11', true],
    ['semana passada', '2026-12-09', true],
    ['semana passada', '2026-11-09', false],
    ['mês passado', '2026-11-20', true],
    ['em outubro', '2026-10-31', true],
    // Conta que vence não é o dia do gasto: hoje continua valendo.
    ['paguei a luz do dia 10', '2026-12-18', true],
    ['５ de novembro', '2026-11-05', true],
    ['31/02 gastei 30', '2026-02-28', false],
  ])('"%s" e %s: %s', (texto, dia, esperado) => {
    expect(diaFoiDito(fala(texto), dia, HOJE)).toBe(esperado);
  });

  test('o "ontem" de uma mensagem antiga é a véspera dela', () => {
    const f = fala('e 20 no lanche', { texto: 'ontem gastei 30', dia: '2026-12-16' });
    expect(diaFoiDito(f, '2026-12-15', HOJE)).toBe(true);
    expect(diaFoiDito(f, '2026-12-17', HOJE)).toBe(false);
    expect(diaFoiDito(f, HOJE, HOJE)).toBe(true);
  });
});

const MERCADO = { sentido: 'sai', descricao: 'Mercado', valor_centavos: 3000 };
const lancar = (...itens: Linha[]) => usa(chama('lancar', { itens }));
const doChat = (db: Banco) =>
  db.$client.prepare("SELECT * FROM lancamento WHERE origem = 'chat' ORDER BY id").all() as Linha[];
const simples = (t: string) => t.replace(/\s/g, ' ');
function perguntaDe(eventos: EventoDoChat[]): { texto: string; sim: string } {
  const [e] = semFim(eventos);
  if (e?.tipo !== 'pergunta') throw new Error(`Não perguntou: ${JSON.stringify(e)}`);
  return { texto: simples(e.texto), sim: e.opcoes[0] ?? '' };
}
const categoria = (db: Banco, nome: string) =>
  db.$client.prepare('SELECT id FROM categoria WHERE nome = ?').pluck().get(nome) as number;

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe('RNF03 o dia errado vira pergunta', () => {
  test('a IA esquece o "ontem": pergunta com o dia certo, e a opção anota nele', async () => {
    const p = await preparar(modeloFalso(lancar(MERCADO), lancar({ ...MERCADO, data: '2026-12-17' })));
    const { texto, sim } = perguntaDe(await p.conversar('ontem gastei 30 no mercado'));
    expect(texto).toBe('Anotar Mercado de R$ 30, dia 17/12?');
    expect(doChat(p.db)).toEqual([]);

    expect(semFim(await p.conversar(sim)).map((e) => e.tipo)).toEqual(['operacao']);
    expect(doChat(p.db)).toMatchObject([{ data: '2026-12-17' }]);
  });

  test('dois itens: a opção diz o dia de cada um, e não entra em laço', async () => {
    const lanche = { ...MERCADO, descricao: 'Lanche', valor_centavos: 2000 };
    const itens = [{ ...MERCADO, data: '2026-12-10' }, lanche];
    const p = await preparar(modeloFalso(lancar(...itens), lancar(...itens)));
    const { texto, sim } = perguntaDe(await p.conversar('30 no mercado e 20 no lanche'));
    expect(texto).toBe('Anotar Mercado de R$ 30, dia 10/12 e Lanche de R$ 20, hoje?');
    expect(semFim(await p.conversar(sim)).map((e) => e.tipo)).toEqual(['operacao', 'operacao']);
    expect(doChat(p.db).map((l) => l['data'])).toEqual(['2026-12-10', HOJE]);
  });

  test('tocar no cartão da pergunta não esquece o "ontem" da frase', async () => {
    const compra = { ...MERCADO, forma_pagamento: 'cartao' };
    const passos: Passo[] = [lancar({ ...compra, data: 'ontem' })];
    const p = await preparar(modeloFalso(...[0, 1].map((n) => () => passos[n] as Extract<Passo, unknown[]>)));
    for (const apelido of ['Nubank', 'Inter']) {
      await p.enviar('POST', '/cartoes', { apelido, dia_fechamento: 10, dia_vencimento: 17 });
    }
    const cartao_id = p.db.$client.prepare("SELECT id FROM cartao WHERE apelido = 'Nubank'").pluck().get();
    passos.push(lancar({ ...compra, cartao_id }));
    await p.conversar('ontem gastei 30 no mercado no crédito');
    expect(perguntaDe(await p.conversar('Nubank')).texto).toBe('Anotar Mercado de R$ 30, dia 17/12?');
  });

  test('corrigir e dar baixa também conferem o dia', async () => {
    const passos: Passo[] = [lancar(MERCADO)];
    const p = await preparar(
      modeloFalso(...[0, 1, 2].map((n) => () => passos[n] as Extract<Passo, unknown[]>)),
    );
    await p.conversar('gastei 30 no mercado');
    const lancamento_id = doChat(p.db)[0]?.['id'];
    const conta = p.db.$client.prepare('SELECT id, nome FROM conta_fixa ORDER BY id LIMIT 1').get() as Linha;
    passos.push(
      usa(chama('corrigir_lancamento', { lancamento_id, valor_centavos: 3000, data: '2026-12-02' })),
      usa(chama('dar_baixa', { tipo: 'conta_fixa', id: conta['id'] })),
    );
    expect(perguntaDe(await p.conversar('aquele mercado foi outro dia')).texto).toBe(
      'Mudar Mercado para dia 02/12?',
    );
    expect(perguntaDe(await p.conversar('ontem paguei essa conta')).sim).toBe(
      `Paguei ${String(conta['nome'])}, dia 17/12`,
    );
  });
});

describe('RN26 a categoria', () => {
  test('a que a pessoa disse vale mais que a da IA', async () => {
    const p = await preparar(modeloFalso(lancar({ ...MERCADO, categoria_id: 1 })));
    const nomes = p.db.$client
      .prepare("SELECT nome FROM categoria WHERE tipo = 'gasto' AND id <> 1 ORDER BY id")
      .pluck()
      .all() as string[];
    const nome = nomes[0] ?? '';
    await p.conversar(`gastei 30 no mercado, categoria ${nome.toLowerCase()}`);
    expect(doChat(p.db)).toMatchObject([{ categoria_id: categoria(p.db, nome) }]);
    // Sem a palavra "categoria", o nome solto pode ser outra coisa: "fui para casa de uber".
    expect(categoriaDita(p.db, fala(`gastei 30 em ${nome}`), 'sai')).toBeUndefined();
  });

  test('RF56 a que a pessoa corrigiu antes vale para a mesma descrição', async () => {
    const p = await preparar(
      modeloFalso(lancar({ ...MERCADO, categoria_id: 1 }), lancar({ ...MERCADO, categoria_id: 1 })),
    );
    await p.conversar('gastei 30 no mercado');
    await p.enviar('PATCH', `/lancamentos/${String(doChat(p.db)[0]?.['id'])}`, { categoria_id: 2 });
    await p.conversar('gastei 30 no mercado');
    expect(doChat(p.db).map((l) => l['categoria_id'])).toEqual([2, 2]);
  });
});
