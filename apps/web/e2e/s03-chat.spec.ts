// S03, o Chat quando a IA cai (a frase "A IA caiu" da IA de mentira): a mensagem vai pelo fluxo, o app diz que ela
// está em pausa, e a pessoa anota pelo formulário (RF26, RF62). O histórico volta igual depois de recarregar.
import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test('S03: mandar uma mensagem com a IA em pausa, e o histórico guarda a conversa', async ({ page }) => {
  await entrar(page);
  const campo = page.getByRole('textbox', { name: 'Mensagem' });
  const pausa = page.getByText('A IA está em pausa. Você pode anotar pelo formulário.');

  await campo.fill('A IA caiu');
  await campo.press('Enter');

  await expect(page.getByText('A IA caiu', { exact: true }).last()).toBeVisible();
  await expect(pausa).toBeVisible();
  // O foco fica no campo, vazio, para a próxima mensagem.
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('');

  await page.reload();
  await expect(pausa).toBeVisible();
  await page.getByRole('button', { name: 'Abrir formulário' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo' })).toBeVisible();
});
