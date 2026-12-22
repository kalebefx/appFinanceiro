// S02, cartões de ponta a ponta: entrar → cadastrar um cartão → lançar um gasto no cartão em 25/01 → o gasto
// aparece no mês da fatura (RN08), não no mês da compra. Com o servidor real e o banco temporário.
import { hojeEmSaoPaulo, listaMeses, mesDaFatura, mesDe } from '@appfinanceiro/core';
import { expect, test } from '@playwright/test';

const CARTAO = { dia_fechamento: 20, dia_vencimento: 28 };

test('S02: cadastrar cartão e ver o gasto no cartão no mês da fatura', async ({ page }) => {
  const senha = process.env.E2E_SENHA;
  if (!senha) throw new Error('Falta E2E_SENHA: o e2e/preparar.ts sorteia a senha da rodada.');
  // O 25 de janeiro que vem: depois do fechamento (dia 20), a compra cai na fatura de fevereiro.
  const hoje = hojeEmSaoPaulo(new Date());
  const dataDaCompra = `${Number(hoje.slice(0, 4)) + 1}-01-25`;
  const mesDaCompra = mesDe(dataDaCompra);
  const mesEsperado = mesDaFatura(dataDaCompra, CARTAO);
  expect(mesEsperado).not.toBe(mesDaCompra);

  await page.goto('/');
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();

  // Mais › Cartões › Adicionar
  await page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: /^Cartões/ }).click();
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await page.getByLabel('Apelido').fill('Cartão do e2e');
  await page.getByLabel('Fecha dia').fill(String(CARTAO.dia_fechamento));
  await page.getByLabel('Vence dia').fill(String(CARTAO.dia_vencimento));
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Cartão do e2e salvo')).toBeVisible();
  await expect(page.getByText('Fecha dia 20 · vence dia 28')).toBeVisible();

  // Lançamentos › Novo › Gasto no cartão
  await page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: 'Lançamentos' }).click();
  await page.getByRole('button', { name: 'Novo' }).click();
  await page.getByRole('dialog', { name: 'Novo' }).getByRole('button', { name: 'Gasto' }).click();
  await page.getByLabel('O que foi').fill('Farmácia do e2e');
  await page.getByLabel('Valor (R$)').fill('30');
  await page.getByLabel('Forma de pagamento').selectOption('cartao');
  await page.getByRole('combobox', { name: 'Cartão', exact: true }).selectOption({ label: 'Cartão do e2e' });
  await page.getByLabel('Data da compra').fill(dataDaCompra);
  await page.getByRole('button', { name: 'Anotar' }).click();
  await expect(page.getByText('Gasto anotado')).toBeVisible();

  // No mês da compra ele não está; no mês da fatura, está.
  const meses = listaMeses(mesDe(hoje), mesEsperado);
  for (const mes of meses.slice(1)) {
    // Espera a lista do mês chegar antes de conferir, para o "não está" valer de verdade.
    const lista = page.waitForResponse((r) => r.url().includes(`/api/v1/lancamentos?mes=${mes}`) && r.ok());
    await page.getByRole('button', { name: 'Próximo mês' }).click();
    await lista;
    const gasto = page.getByText('Farmácia do e2e');
    if (mes === mesEsperado) await expect(gasto).toBeVisible();
    else await expect(gasto).toBeHidden();
  }
  await expect(page.getByText(/Cartão do e2e · anotado à mão/)).toBeVisible();
});
