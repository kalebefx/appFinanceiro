// Contas futuras (RF15, RN12): o IPVA de março derruba março no Seu ano desde já, e pago hoje passa para este mês. No
// fim, o teste tira o que criou: o banco é o mesmo para todos.
import { hojeEmSaoPaulo, mesDe, somarMeses } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';
import { entrar } from './entrar';

const NOME = 'IPVA do teste';

async function futuras(page: Page, mes: string): Promise<number> {
  const resposta = await page.request.get(`/api/v1/meses/${mes}`);
  expect(resposta.ok()).toBe(true);
  return ((await resposta.json()) as { futuras_centavos: number }).futuras_centavos;
}

test('cadastrar o IPVA, ver o mês dele cair e marcar como pago', async ({ page }) => {
  const atual = mesDe(hojeEmSaoPaulo(new Date()));
  const daqui3 = somarMeses(atual, 3);
  await entrar(page);
  await page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: 'Seu ano' }).click();

  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  await page.getByRole('button', { name: 'Conta futura' }).click();
  await page.getByLabel('O que é').fill(NOME);
  await page.getByLabel('Valor (R$)').fill('900');
  await page.getByLabel('Vence em').fill(`${daqui3}-15`);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Conta futura salva')).toBeVisible();
  expect(await futuras(page, daqui3)).toBe(90_000);

  // Este mês não muda; a conta está em Ajustes e no mês dela.
  expect(await futuras(page, atual)).toBe(0);
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: /^Entradas e contas/ }).click();
  await page.getByRole('button', { name: new RegExp(NOME) }).click();
  const folha = page.getByRole('dialog', { name: NOME });
  await folha.getByRole('button', { name: 'Paguei' }).click();
  await folha.getByLabel('Valor (R$)').fill('870');
  await folha.getByRole('button', { name: 'Marcar como paga' }).click();
  await expect(page.getByText(`${NOME}: marcada como paga`)).toBeVisible();
  expect(await futuras(page, atual)).toBe(87_000);
  expect(await futuras(page, daqui3)).toBe(0);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  expect(await futuras(page, daqui3)).toBe(90_000);
  await page.getByRole('button', { name: new RegExp(NOME) }).click();
  await folha.getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByText(`${NOME}: conta futura excluída`)).toBeVisible();
  expect(await futuras(page, daqui3)).toBe(0);
});
