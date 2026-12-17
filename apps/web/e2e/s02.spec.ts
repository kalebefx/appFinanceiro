// S02, o banco de ponta a ponta, com o servidor real, o banco temporário e o Meu Pluggy de mentira
// (apps/server/test/e2e/servidor.ts): entrar → ligar o banco → "Atualizar agora" → a revisão mostra a baixa do
// aluguel e a pergunta da transferência → responder "Foi gasto" → o livre do mês muda → Desfazer volta.
// Os testes dividem o mesmo banco e rodam na ordem do arquivo: o primeiro vê a revisão antes do banco ligado.
import { randomUUID } from 'node:crypto';
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';

/** Os mesmos do servidor do e2e (apps/server/test/e2e/servidor.ts). */
const ITEM_DO_E2E = 'item-e2e';
const CPF_DO_LOCADOR = '98765432100';
const PERGUNTA = 'A transferência de R$ 300 foi para outra conta sua?';

async function entrar(page: Page, caminho = '/'): Promise<void> {
  const senha = process.env.E2E_SENHA;
  if (!senha) throw new Error('Falta E2E_SENHA: o e2e/preparar.ts sorteia a senha da rodada.');
  await page.goto(caminho);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test.describe.configure({ mode: 'serial' });

test('S02: o app abre na revisão do dia, com a sobra do mês no topo', async ({ page }) => {
  await entrar(page);

  const barra = page.getByRole('navigation', { name: 'Telas' });
  await expect(barra.getByRole('button', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText(/^Hoje, /)).toBeVisible();
  // Sem banco ligado, a busca não trouxe nada: a revisão diz isso em uma linha.
  await expect(page.getByText('Nada para conferir hoje.')).toBeVisible();

  await page.getByRole('button', { name: /ver o ano/ }).click();
  await expect(barra.getByRole('button', { name: 'Seu ano' })).toHaveAttribute('aria-current', 'page');
});

test('S02: ligar o banco, Atualizar agora, responder a revisão e desfazer', async ({ page }) => {
  await entrar(page, '/?aba=mais');
  await expect(page.getByRole('heading', { name: 'Revisão do dia' })).toBeVisible();

  // O aluguel que o Pix ao locador vai pagar: vence hoje, para cair na janela da baixa (RN23).
  const dia = Number(hojeEmSaoPaulo(new Date()).slice(8, 10));
  const fixa = await page.request.post('/api/v1/contas-fixas', {
    headers: { 'Chave-Comando': randomUUID() },
    data: {
      nome: 'Aluguel',
      tipo: 'moradia',
      valor_centavos: 120000,
      valor_varia: 0,
      dia_vencimento: dia,
      documento: CPF_DO_LOCADOR,
    },
  });
  expect(fixa.status()).toBe(201);

  // Mais › Banco › Ligar um banco
  await page.getByRole('button', { name: /^Banco/ }).click();
  await page.getByRole('button', { name: 'Ligar um banco' }).first().click();
  await page.getByLabel('Id do banco no Meu Pluggy').fill(ITEM_DO_E2E);
  await page.getByRole('button', { name: 'Ligar', exact: true }).click();
  await expect(page.getByText('Banco de Teste ligado')).toBeVisible();

  // Atualizar agora: a busca roda no servidor, e a tela acompanha pelo GET /estado.
  await page.getByRole('button', { name: 'Atualizar agora' }).click();
  await expect(page.getByText('Buscando no banco')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeEnabled({ timeout: 15_000 });

  // A revisão do dia, no Chat: a baixa do aluguel e a pergunta da transferência.
  await page.goto('/');
  await expect(page.getByText(/^Aluguel R\$ 1\.200: marquei como paga$/)).toBeVisible();
  const pergunta = page.getByRole('group', { name: PERGUNTA });
  await expect(pergunta).toBeVisible();

  const sobra = page.getByRole('button', { name: /ver o ano/ });
  await expect(sobra).toContainText(/R\$/);
  const antes = (await sobra.textContent()) ?? '';

  // "Foi gasto": os R$ 300 voltam a contar, e o livre do mês cai.
  await pergunta.getByRole('button', { name: 'Foi gasto' }).click();
  await expect(page.getByText('Anotado: Foi gasto')).toBeVisible();
  await expect(pergunta).toHaveCount(0);
  await expect(sobra).not.toHaveText(antes);

  // Desfazer volta tudo: o livre e a pergunta.
  await page.getByRole('status').getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect(sobra).toHaveText(antes);
  await expect(page.getByRole('group', { name: PERGUNTA })).toBeVisible();
});
