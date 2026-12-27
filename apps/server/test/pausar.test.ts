// Pausar e reativar uma conta fixa (S04, card 4.5; RF68, RN24): cada mudança guarda o mês em que começa.
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { erroDe, json, prepararComRelogio } from './ajuda';

const DE_JANEIRO = new Date('2027-01-10T15:00:00.000Z');
type Mudou = { operacao_id: number; item: { id: number; status: unknown } };

/** A academia de R$ 90, criada em janeiro. */
async function preparar() {
  const p = await prepararComRelogio(DE_JANEIRO);
  const criada = await json<Mudou>(
    await p.mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Academia',
      tipo: 'saude',
      valor_centavos: 9000,
      valor_varia: 0,
      dia_vencimento: 8,
    }),
  );
  const { id } = criada.item;
  return {
    ...p,
    id,
    criada,
    status: (qual: 'pausar' | 'reativar', desde_mes: unknown) =>
      p.mudar('POST', `/api/v1/contas-fixas/${id}/${qual}`, { desde_mes }),
    fixas: async () =>
      (await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-01&ate=2027-05'))).map(
        (m) => m.fixas_centavos,
      ),
  };
}

test('RN24 pausada em março: sai de março em diante, e fevereiro não muda; reativada em maio, volta', async () => {
  const p = await preparar();
  const pausou = await p.status('pausar', '2027-03');
  expect(pausou.status).toBe(200);
  expect((await json<Mudou>(pausou)).item.status).toEqual([
    { status: 'ativa', desde_mes: '2027-01' },
    { status: 'pausada', desde_mes: '2027-03' },
  ]);
  expect(await p.fixas()).toEqual([9000, 9000, 0, 0, 0]);
  await p.status('reativar', '2027-05');
  expect(await p.fixas()).toEqual([9000, 9000, 0, 0, 9000]);
});

test('RN24 pausar no mesmo mês em que foi criada funciona, e o Desfazer volta', async () => {
  const p = await preparar();
  const { operacao_id, item } = await json<Mudou>(await p.status('pausar', '2027-01'));
  expect(item.status).toEqual([{ status: 'pausada', desde_mes: '2027-01' }]);
  expect(await p.fixas()).toEqual([0, 0, 0, 0, 0]);
  await p.mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(await p.fixas()).toEqual([9000, 9000, 9000, 9000, 9000]);
});

test('RN24 pausada com o mês já pago: o pago continua contando', async () => {
  const p = await preparar();
  await p.mudar('POST', '/api/v1/baixas', { tipo: 'conta_fixa', id: p.id, valor_centavos: 9500 });
  await p.status('pausar', '2027-01');
  expect(await p.fixas()).toEqual([9500, 0, 0, 0, 0]);
  const { linhas } = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-01'));
  expect(linhas.find((l) => l.tipo === 'conta_fixa')).toMatchObject({ estado: 'real', real_centavos: 9500 });
});

test('RN24 pausar duas vezes dá CONFLITO; reativar a ativa também', async () => {
  const p = await preparar();
  const ativa = await p.status('reativar', '2027-02');
  expect(ativa.status).toBe(409);
  await p.status('pausar', '2027-02');
  const outra = await p.status('pausar', '2027-03');
  expect(outra.status).toBe(409);
  expect((await erroDe(outra)).mensagem).toBe('Academia já está pausada em 03/2027.');
});

test('RN24 mês errado ou longe demais dá VALIDACAO; conta que não existe, NAO_ENCONTRADO', async () => {
  const p = await preparar();
  for (const mes of [undefined, '2027-13', '2090-01']) {
    const r = await p.status('pausar', mes);
    expect(r.status).toBe(400);
    expect((await erroDe(r)).campos).toHaveProperty('desde_mes');
  }
  expect((await p.mudar('POST', '/api/v1/contas-fixas/99/pausar', { desde_mes: '2027-01' })).status).toBe(
    404,
  );
});
