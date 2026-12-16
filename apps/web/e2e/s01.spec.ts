// S01 de ponta a ponta: entrar → cadastrar salário de R$ 3.000 → lançar gasto de R$ 40 → o livre cai R$ 40
// → Desfazer → volta. Com o servidor real e um banco temporário (playwright.config.ts).
import { paraCentavos } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';

async function livre(page: Page): Promise<number> {
  const texto = await page.locator('.grande').innerText();
  return paraCentavos(texto);
}

test('S01: entrar, cadastrar salário, lançar gasto e desfazer', async ({ page }) => {
  const senha = process.env.E2E_SENHA;
  if (!senha) throw new Error('Falta E2E_SENHA: o e2e/preparar.ts sorteia a senha da rodada.');

  await page.goto('/');
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // O app abre no Chat; a tela do mês fica em Seu ano.
  await page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: 'Seu ano' }).click();

  await page.getByRole('button', { name: 'Novo' }).click();
  await page.getByRole('button', { name: 'Entrada' }).click();
  await page.getByLabel('Nome').fill('Salário');
  await page.getByLabel('Valor (R$)').fill('3.000');
  await page.getByLabel('Cai do dia').fill('1');
  await page.getByLabel('Até o dia').fill('5');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Entrada salva')).toBeVisible();
  await expect(page.locator('.grande')).toBeVisible();
  const antes = await livre(page);

  await page.getByRole('button', { name: 'Novo' }).click();
  await page.getByRole('button', { name: 'Gasto' }).click();
  await page.getByLabel('O que foi').fill('Mercado');
  await page.getByLabel('Valor (R$)').fill('40');
  await page.getByRole('button', { name: 'Anotar' }).click();
  await expect(page.getByText('Gasto anotado')).toBeVisible();
  await expect.poll(() => livre(page)).toBe(antes - 4000);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  await expect.poll(() => livre(page)).toBe(antes);
});
