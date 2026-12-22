// S03 de ponta a ponta: o chat lança e responde "cabe?", o desejo aparece no Seu ano, muda de mês e é comprado, e a
// dívida pesa nos meses dela (RF12, RF20–RF25, RF29). A IA é a de mentira (apps/server/test/e2e/modelo-falso.ts); os
// números são os do servidor de verdade. Cada teste compara o antes e o depois.
import { formatarReais, paraCentavos } from '@appfinanceiro/core';
import { expect, test, type Page } from '@playwright/test';
import { entrar } from './entrar';

const irPara = (page: Page, aba: 'Chat' | 'Seu ano' | 'Ajustes') =>
  page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: aba, exact: true }).click();

/** O número do topo do Chat, em centavos: "faltam" é negativo. */
async function sobraNoChat(page: Page): Promise<number> {
  const texto = await page.locator('.chat-top .etq').innerText();
  const valor = paraCentavos(texto.replace(/sobram|faltam/, '').trim());
  return texto.includes('faltam') ? -valor : valor;
}

/** Os 12 meses, direto do servidor: a mesma leitura que as barras usam. */
async function meses(page: Page): Promise<{ mes: string; livre_centavos: number }[]> {
  const resposta = await page.request.get('/api/v1/meses');
  expect(resposta.ok()).toBe(true);
  return (await resposta.json()) as { mes: string; livre_centavos: number }[];
}

async function mandar(page: Page, texto: string) {
  const campo = page.getByRole('textbox', { name: 'Mensagem' });
  await campo.fill(texto);
  await campo.press('Enter');
}

/** Uma entrada que folga todos os meses, para o "cabe?" ter o que responder. */
async function cadastrarSalario(page: Page, nome: string) {
  await irPara(page, 'Seu ano');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  await page.getByRole('button', { name: 'Entrada' }).click();
  await page.getByLabel('Nome').fill(nome);
  await page.getByLabel('Valor (R$)').fill('5.000');
  await page.getByLabel('Cai do dia').fill('1');
  await page.getByLabel('Até o dia').fill('5');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Entrada salva')).toBeVisible();
}

test('S03: lançar pelo chat, ver a sobra mudar e desfazer', async ({ page }) => {
  await entrar(page);
  await expect(page.locator('.chat-top .etq')).toBeVisible();
  const antes = await sobraNoChat(page);

  await mandar(page, 'Gastei 45 no mercado');
  const desfazer = page.getByRole('button', { name: /^Desfazer: .*Mercado/ }).last();
  await expect(desfazer).toBeVisible();
  await expect.poll(() => sobraNoChat(page)).toBe(antes - 4500);

  await desfazer.click();
  await expect(page.getByText('Desfeito').last()).toBeVisible();
  await expect.poll(() => sobraNoChat(page)).toBe(antes);
});

test('S03: "cabe?" no chat, guardar como desejo e ver o desejo no Seu ano', async ({ page }) => {
  await entrar(page);
  await cadastrarSalario(page, 'Salário do cabe');
  await irPara(page, 'Chat');

  await mandar(page, 'Cabe um tênis de 250?');
  const cartao = page.getByRole('group', { name: 'Cabe? Tênis' }).last();
  await expect(cartao.getByText('Cabe', { exact: true })).toBeVisible();
  const antes = await meses(page);

  await cartao.getByRole('button', { name: /^Guardar como desejo em / }).click();
  await expect(cartao.getByText(/^Guardado em /)).toBeVisible();
  const depois = await meses(page);
  const mudou = depois.filter((m, i) => m.livre_centavos !== antes[i]?.livre_centavos);
  expect(mudou).toHaveLength(1);
  expect(mudou[0]?.livre_centavos).toBe(
    (antes.find((m) => m.mes === mudou[0]?.mes)?.livre_centavos ?? 0) - 25_000,
  );

  await cartao.getByRole('button', { name: 'Ver no ano' }).click();
  await expect(page.getByRole('button', { name: /^Tênis/ })).toContainText(formatarReais(25_000));
});

test('S03: mudar o desejo de mês e marcar como comprado', async ({ page }) => {
  await entrar(page);
  await cadastrarSalario(page, 'Salário do desejo');

  await page.getByRole('button', { name: 'Adicionar desejo' }).click();
  await page.getByLabel('O que você quer').fill('Cadeira');
  await page.getByLabel('Preço (R$)').fill('180');
  // O "primeiro mês em que cabe" vem do servidor enquanto a pessoa digita.
  await expect(page.getByRole('dialog', { name: 'Novo desejo' }).getByText(/^Cabe em /)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar desejo' }).click();
  await expect(page.getByText(/^Cadeira: guardado em /)).toBeVisible();
  const guardado = await meses(page);

  const item = page.getByRole('button', { name: /^Cadeira/ });
  await item.click();
  const folha = page.getByRole('dialog', { name: 'Cadeira' });
  await folha.getByRole('button', { name: 'Mudar de mês' }).click();
  await folha.getByRole('button').filter({ hasText: /cabe/ }).last().click();
  await expect(page.getByText(/^Cadeira foi para /)).toBeVisible();
  // O último dos 12 meses passa a carregar o preço.
  await expect
    .poll(async () => (await meses(page)).at(-1)?.livre_centavos)
    .toBe((guardado.at(-1)?.livre_centavos ?? 0) - 18_000);

  await item.click();
  await folha.getByRole('button', { name: 'Comprei' }).click();
  await folha.getByRole('button', { name: 'Marcar como comprado' }).click();
  await expect(page.getByText('Cadeira: comprado')).toBeVisible();
  await expect(item).toHaveCount(0);
  // Comprado hoje: sai do último mês e conta no mês atual.
  await expect
    .poll(async () => (await meses(page)).at(-1)?.livre_centavos)
    .toBe(guardado.at(-1)?.livre_centavos);
});

test('S03: uma dívida nova pesa nos meses dela', async ({ page }) => {
  await entrar(page);
  const antes = await meses(page);
  await irPara(page, 'Ajustes');
  await page.getByRole('button', { name: /^Dívidas/ }).click();
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await page.getByLabel('A quem você deve').fill('Ana');
  await page.getByLabel('O que é').fill('Geladeira');
  await page.getByLabel(/^(Total|Cada parcela) \(R\$\)$/).fill('300');
  await page.getByLabel('Parcelas', { exact: true }).fill('3');
  await page.getByLabel('Mês da 1ª parcela').fill(antes[1]?.mes ?? '');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('button', { name: /^Geladeira/ })).toBeVisible();

  const depois = await meses(page);
  const pesou = depois.map((m, i) => (antes[i]?.livre_centavos ?? 0) - m.livre_centavos);
  expect(pesou).toEqual([0, 10_000, 10_000, 10_000, 0, 0, 0, 0, 0, 0, 0, 0]);
});
