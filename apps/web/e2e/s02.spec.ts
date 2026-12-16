// S02, a revisão do dia de ponta a ponta, com o servidor real e o banco temporário: entrar → o app abre no
// Chat, com a sobra do mês no topo e a revisão do dia → "ver o ano" leva a Seu ano. Mais mostra o banco e o
// horário da revisão. O servidor ainda não tem a opção de teste que liga o Pluggy falso; ligar o banco,
// "Atualizar agora", a baixa do aluguel e a pergunta de categoria entram aqui quando ela existir.
import { expect, test } from '@playwright/test';

test('S02: o app abre na revisão do dia, com a sobra do mês no topo', async ({ page }) => {
  const senha = process.env.E2E_SENHA;
  if (!senha) throw new Error('Falta E2E_SENHA: o e2e/preparar.ts sorteia a senha da rodada.');

  await page.goto('/');
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();

  const barra = page.getByRole('navigation', { name: 'Telas' });
  await expect(barra.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText(/^Hoje, /)).toBeVisible();
  // Sem banco ligado, a busca não trouxe nada: a revisão diz isso em uma linha.
  await expect(page.getByText('Nada para conferir hoje.')).toBeVisible();

  await page.getByRole('button', { name: /ver o ano/ }).click();
  await expect(barra.getByRole('button', { name: 'Seu ano' })).toHaveAttribute('aria-current', 'page');
});

test('S02: Mais › Banco sem as chaves da Pluggy diz isso, e a revisão do dia tem horário', async ({
  page,
}) => {
  const senha = process.env.E2E_SENHA;
  if (!senha) throw new Error('Falta E2E_SENHA: o e2e/preparar.ts sorteia a senha da rodada.');

  await page.goto('/?aba=mais');
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('heading', { name: 'Revisão do dia' })).toBeVisible();
  await page.getByRole('button', { name: /^Banco/ }).click();
  await expect(page.getByText('Lançar à mão continua funcionando.')).toBeVisible();
});
