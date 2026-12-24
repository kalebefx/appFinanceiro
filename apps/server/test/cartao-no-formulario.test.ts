// RF16: o número de cartão digitado num formulário é mascarado antes de gravar, em todo texto livre dos comandos.
// Números de cartão de teste, sem dado real.
import { describe, expect, test } from 'vitest';
import { texto } from '../src/comandos/cadastro';
import { json, prepararComRelogio } from './ajuda';

const AGORA = new Date('2026-12-14T15:00:00.000Z');
const CARTAO = '4111 1111 1111 1111';

const CADASTROS: [string, string[], Record<string, unknown>][] = [
  [
    'lancamentos',
    ['descricao'],
    { sentido: 'sai', valor_centavos: 3000, data: '2026-12-14', forma_pagamento: 'pix' },
  ],
  ['categorias', ['nome'], { tipo: 'gasto' }],
  ['cartoes', ['apelido'], { dia_fechamento: 25, dia_vencimento: 5 }],
  [
    'contas-fixas',
    ['nome', 'nome_extrato'],
    { tipo: 'outro', valor_centavos: 9000, valor_varia: 0, dia_vencimento: 10, documento: '12345678000195' },
  ],
  [
    'entradas',
    ['nome'],
    { tipo: 'salario', valor_centavos: 300000, certeza: 'certa', recorrente: 1, dia_inicio: 1, dia_fim: 5 },
  ],
  [
    'compras-parceladas',
    ['descricao'],
    { numero_parcelas: 3, total_centavos: 9000, primeiro_mes: '2027-01' },
  ],
  [
    'dividas',
    ['pessoa', 'descricao', 'motivo'],
    { numero_parcelas: 2, total_centavos: 9000, primeiro_mes: '2027-01' },
  ],
  ['desejos', ['descricao'], { total_centavos: 9000, mes: '2027-01' }],
];

describe('RF16 cartão digitado no formulário', () => {
  test.each(CADASTROS)('%s: criar e editar gravam ****', async (recurso, campos, resto) => {
    const { mudar, db } = await prepararComRelogio(AGORA);
    const escritos = Object.fromEntries(campos.map((c) => [c, `Loja ${CARTAO}`]));

    const criado = await mudar('POST', `/api/v1/${recurso}`, { ...resto, ...escritos });
    const corpo = await json<{ item: Record<string, unknown> }>(criado);
    expect(criado.status, JSON.stringify(corpo)).toBe(201);
    for (const campo of campos) expect(corpo.item[campo]).toBe('Loja ****');
    if ('documento' in resto) expect(corpo.item['documento']).toBe(resto['documento']);

    const editado = await mudar('PATCH', `/api/v1/${recurso}/${String(corpo.item['id'])}`, {
      [campos[0] ?? '']: `Outra 4111-1111-1111-1111`,
    });
    expect(editado.status).toBe(200);

    // Nem na linha, nem no antes e depois do Desfazer, nem na descrição da operação.
    const guardado = JSON.stringify([
      db.$client.prepare('SELECT * FROM operacao').all(),
      db.$client.prepare('SELECT * FROM operacao_item').all(),
    ]);
    expect(guardado).toContain('Outra ****');
    expect(guardado).not.toMatch(/4111/);
  });

  test.each([
    'Aluguel 1234',
    'Mercado R$ 1.234,56',
    'Ligar (11) 98765-4321',
    'Pix 123.456.789-09',
    'Empresa 12.345.678/0001-95',
    'Presente 25/12/2026',
    'Pedido 1234567890123456',
  ])('texto comum com número fica igual: %s', (escrito) => {
    expect(texto.parse(escrito)).toBe(escrito);
  });

  test('número escondido por caractere invisível continua recusado', () => {
    expect(texto.safeParse('4111\u200b1111 1111 1111').success).toBe(false);
  });
});
