// Corrigir o que já foi cadastrado (RF01, RF03): o salário errado se conserta pela linha do Seu ano, e excluir tem
// Desfazer. No fim, o teste tira o que criou: o banco é o mesmo para todos.
import { formatarReais, paraCentavos } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';
import { entrar } from './entrar';

const NOME = 'Salário do conserto';

async function abrirSeuAno(page: Page) {
  await entrar(page);
  await page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: 'Seu ano' }).click();
}

/** A sobra do mês de hoje, direto do servidor. */
async function sobra(page: Page): Promise<number> {
  const resposta = await page.request.get('/api/v1/meses');
  expect(resposta.ok()).toBe(true);
  const [hoje] = (await resposta.json()) as { livre_centavos: number }[];
  return hoje?.livre_centavos ?? NaN;
}

/** A mesma sobra, como a tela mostra: "faltam" é negativo. */
async function sobraNaTela(page: Page): Promise<number> {
  const valor = paraCentavos(await page.locator('.grande').innerText());
  return (await page.getByText('faltam neste mês').isVisible()) ? -valor : valor;
}

test('corrigir o salário errado pela linha, ver a sobra certa, excluir e desfazer', async ({ page }) => {
  await abrirSeuAno(page);
  const antes = await sobra(page);

  // Um zero a mais.
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  await page.getByRole('button', { name: 'Entrada', exact: true }).click();
  await page.getByLabel('Nome').fill(NOME);
  await page.getByLabel('Valor (R$)').fill('30.000');
  await page.getByLabel('Cai do dia').fill('1');
  await page.getByLabel('Até o dia').fill('5');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Entrada salva')).toBeVisible();
  await expect.poll(() => sobraNaTela(page)).toBe(antes + 3_000_000);

  const linha = page.getByRole('button', { name: new RegExp(`^${NOME}`) });
  await linha.click();
  const folha = page.getByRole('dialog', { name: NOME });
  await folha.getByRole('button', { name: 'Editar' }).click();
  await folha.getByLabel('Valor (R$)').fill('3.000');
  await folha.getByRole('button', { name: 'Salvar' }).click();
  await expect(folha).toBeHidden();
  await expect(linha).toContainText(formatarReais(300_000));
  await expect.poll(() => sobraNaTela(page)).toBe(antes + 300_000);
  await expect(linha).toBeFocused();

  const excluir = async () => {
    await linha.click();
    await folha.getByRole('button', { name: 'Excluir', exact: true }).click();
    await expect(folha.getByRole('heading', { name: `Excluir ${NOME}?` })).toBeVisible();
    await folha.getByRole('button', { name: 'Excluir', exact: true }).click();
    await expect(page.getByText(`${NOME}: entrada excluída`)).toBeVisible();
    await expect(linha).toBeHidden();
    await expect.poll(() => sobra(page)).toBe(antes);
  };
  await excluir();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  await expect(linha).toBeVisible();
  await expect.poll(() => sobraNaTela(page)).toBe(antes + 300_000);

  await excluir();
});

test('o "voltar" do celular no Novo volta ao menu e guarda o que foi digitado', async ({ page }) => {
  await abrirSeuAno(page);
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const folha = page.getByRole('dialog', { name: 'Novo' });
  await folha.getByRole('button', { name: 'Gasto' }).click();
  await folha.getByLabel('O que foi').fill('Mercado');

  await page.goBack();
  await folha.getByRole('button', { name: 'Gasto' }).click();
  await expect(folha.getByLabel('O que foi')).toHaveValue('Mercado');

  await page.goBack();
  await page.goBack();
  await expect(folha).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Seu ano' })).toBeVisible();
});
