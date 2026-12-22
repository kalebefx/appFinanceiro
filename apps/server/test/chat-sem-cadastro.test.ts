// O chat de quem acabou de chegar (RF29, RNF11): sem saber o que entra, "cabe?" e "quanto sobra" não têm conta para
// mostrar. "Não cabe" ali pareceria uma resposta sobre a vida da pessoa, e é só falta de cadastro.
import { expect, test } from 'vitest';
import { chama, modeloFalso, preparar, semFim, TENIS, usa, type Passo } from './chat-falso';

const FALTA_O_QUE_ENTRA = {
  tipo: 'texto',
  texto:
    'Para responder, preciso saber o que entra. Cadastre o salário e as contas fixas em Novo, ou me conte aqui: "recebo 3000 de salário todo dia 5".',
};
const VER = usa(chama('ver_meses', { de: '2026-12', ate: '2027-02' }));
const CABE = usa(chama('cabe', TENIS));

/** O app sem nenhum cadastro da pessoa: só as categorias de começo e a sessão. */
async function vazio(...passos: Passo[]) {
  const p = await preparar(modeloFalso(...passos));
  p.db.$client.pragma('foreign_keys = OFF');
  for (const t of [
    'lancamento',
    'entrada',
    'conta_fixa_status',
    'conta_fixa',
    'divida',
    'desejo',
    'ajuste_sobra',
  ]) {
    p.db.$client.exec(`DELETE FROM ${t}`);
  }
  p.db.$client.pragma('foreign_keys = ON');
  return p;
}
const entrada = (certeza: string) => ({
  nome: 'Freela',
  tipo: 'freela',
  valor_centavos: 50000,
  certeza,
  recorrente: 0,
  mes: '2026-12',
});

test('RF29 "cabe?" sem nenhuma entrada certa pede o cadastro, sem cartão', async () => {
  const p = await vazio(CABE, CABE, CABE, CABE);
  expect(semFim(await p.conversar('cabe um tênis de 300?'))).toEqual([FALTA_O_QUE_ENTRA]);
  // O dinheiro que pode não vir não entra na conta (RN05): ainda não dá para responder.
  await p.enviar('POST', '/entradas', entrada('incerta'));
  expect(semFim(await p.conversar('cabe um tênis de 300?'))).toEqual([FALTA_O_QUE_ENTRA]);
  const certa = await p.enviar('POST', '/entradas', entrada('certa'));
  expect(semFim(await p.conversar('cabe um tênis de 300?')).map((e) => e.tipo)).toEqual(['cartao']);
  // Excluída, volta a faltar.
  const { item } = (await certa.json()) as { item: { id: number } };
  await p.enviar('DELETE', `/entradas/${item.id}`);
  expect(semFim(await p.conversar('cabe um tênis de 300?'))).toEqual([FALTA_O_QUE_ENTRA]);
});

test('"quanto sobra" com tudo zerado pede o cadastro; com um gasto, mostra a conta', async () => {
  const p = await vazio(VER, VER);
  expect(semFim(await p.conversar('quanto sobra?'))).toEqual([FALTA_O_QUE_ENTRA]);
  await p.enviar('POST', '/lancamentos', {
    sentido: 'sai',
    descricao: 'Mercado',
    valor_centavos: 3000,
    data: '2026-12-18',
    forma_pagamento: 'pix',
  });
  expect(semFim(await p.conversar('quanto sobra?')).map((e) => e.tipo)).toEqual(['cartao']);
});

test('a frase que o app ensina cadastra o salário de primeira', async () => {
  const frase = /"(.+)"/.exec(FALTA_O_QUE_ENTRA.texto)?.[1] ?? '';
  const dados = { nome: 'Salário', tipo: 'salario', valor_centavos: 300000, certeza: 'certa', dia_inicio: 5 };
  const p = await vazio(usa(chama('cadastrar', { tipo: 'entrada', dados })), CABE);
  expect(semFim(await p.conversar(frase)).map((e) => e.tipo)).toEqual(['operacao']);
  expect(p.db.$client.prepare('SELECT * FROM entrada').all()).toMatchObject([
    { nome: 'Salário', valor_centavos: 300000, recorrente: 1, dia_inicio: 5, dia_fim: 5 },
  ]);
  expect(semFim(await p.conversar('cabe um tênis de 300?')).map((e) => e.tipo)).toEqual(['cartao']);
});
