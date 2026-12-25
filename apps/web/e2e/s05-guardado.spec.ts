// O Guardado (RF47, RN16–RN18): dizer quanto há, guardar um desejo que só cabe com ele e ver o mês fechar em zero. No
// fim, o teste desfaz o que criou: o banco é o mesmo para todos, e com o Guardado os outros "não cabe" mudariam.
import { randomUUID } from 'node:crypto';
import { hojeEmSaoPaulo, mesDe, somarMeses } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';
import { entrar } from './entrar';

const NOME = 'Viagem do teste';

async function ler<T>(page: Page, caminho: string): Promise<T> {
  const resposta = await page.request.get(caminho);
  expect(resposta.ok()).toBe(true);
  return (await resposta.json()) as T;
}

/** O livre previsto do mês, em centavos. */
const livre = async (page: Page, mes: string) =>
  (await ler<{ livre_centavos: number }>(page, `/api/v1/meses/${mes}`)).livre_centavos;

/** Faz a ação na tela e devolve a operação que ela gravou. */
async function operacaoDe(page: Page, caminho: string, acao: () => Promise<void>): Promise<number> {
  const espera = page.waitForResponse(
    (r) => r.url().endsWith(caminho) && ['POST', 'PUT'].includes(r.request().method()),
  );
  await acao();
  const resposta = await espera;
  expect(resposta.ok()).toBe(true);
  return ((await resposta.json()) as { operacao_id: number }).operacao_id;
}

const desfazer = async (page: Page, id: number) =>
  expect(
    (
      await page.request.post(`/api/v1/operacoes/${id}/desfazer`, {
        headers: { 'Chave-Comando': randomUUID(), Origin: new URL(page.url()).origin },
      })
    ).ok(),
  ).toBe(true);

test('o desejo que só cabe com o Guardado: marcar, guardar e o mês fechar em zero', async ({ page }) => {
  const mes = somarMeses(mesDe(hojeEmSaoPaulo(new Date())), 5);
  await entrar(page);
  const telas = page.getByRole('navigation', { name: 'Telas' });
  await telas.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: /^Guardado/ }).click();
  const folha = page.getByRole('dialog', { name: 'Guardado' });
  await folha.getByLabel('Quanto você tinha (R$)').fill('5000');
  const inicial = await operacaoDe(page, '/guardado-inicial', () =>
    folha.getByRole('button', { name: 'Salvar' }).click(),
  );
  await expect(page.getByRole('button', { name: /^Guardado.*R\$ 5\.000/ })).toBeVisible();

  const antes = await livre(page, mes);
  // R$ 200 a mais do que sobra no mês.
  const preco = Math.max(antes, 0) + 20_000;
  await telas.getByRole('button', { name: 'Seu ano' }).click();
  await page.getByRole('button', { name: 'Adicionar desejo' }).click();
  const novo = page.getByRole('dialog', { name: 'Novo desejo' });
  await novo.getByLabel('O que você quer').fill(NOME);
  await novo.getByLabel('Preço (R$)').fill((preco / 100).toFixed(2).replace('.', ','));
  await novo.getByLabel('Mês').selectOption(mes);
  await novo.getByRole('checkbox', { name: /do Guardado$/ }).check();
  const guardar = await operacaoDe(page, '/desejos', () =>
    novo.getByRole('button', { name: 'Guardar desejo' }).click(),
  );
  await expect(page.getByText('Separado para cobrir este mês')).toBeVisible();
  expect(await livre(page, mes)).toBe(0);
  const { reservas } = await ler<{ reservas: { mes: string }[] }>(page, '/api/v1/guardado');
  expect(reservas.map((r) => r.mes)).toEqual([mes]);

  await desfazer(page, guardar);
  expect(await livre(page, mes)).toBe(antes);
  await desfazer(page, inicial);
  expect((await ler<{ valor_centavos: null }>(page, '/api/v1/guardado')).valor_centavos).toBeNull();
});
