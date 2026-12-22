// S03, o Chat com o servidor real, que no e2e não tem a chave da IA: a mensagem vai pelo fluxo, a IA responde que
// está em pausa, e a pessoa anota pelo formulário (RF26, RF62). O histórico volta igual depois de recarregar.
import { expect, test } from '@playwright/test';
import { entrar } from './entrar';

test('S03: mandar uma mensagem com a IA em pausa, e o histórico guarda a conversa', async ({ page }) => {
  await entrar(page);
  const campo = page.getByRole('textbox', { name: 'Mensagem' });
  const pausa = page.getByText('A IA está em pausa. Você pode anotar pelo formulário.');

  await campo.fill('Gastei 30 no mercado');
  await campo.press('Enter');

  await expect(page.getByText('Gastei 30 no mercado', { exact: true }).last()).toBeVisible();
  await expect(pausa).toBeVisible();
  // O foco fica no campo, vazio, para a próxima mensagem.
  await expect(campo).toBeFocused();
  await expect(campo).toHaveValue('');

  await page.reload();
  await expect(pausa).toBeVisible();
  await page.getByRole('button', { name: 'Abrir formulário' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo' })).toBeVisible();
});
