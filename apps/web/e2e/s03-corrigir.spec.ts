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

/** Cadastra direto na API, com a sessão da página: aqui o que se testa é a correção. */
async function cadastrar(page: Page, recurso: string, corpo: object) {
  const status = await page.evaluate(
    async ([caminho, dados]) => {
      const resposta = await fetch(caminho, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Chave-Comando': crypto.randomUUID() },
        body: dados,
      });
      return resposta.status;
    },
    [`/api/v1/${recurso}`, JSON.stringify(corpo)] as const,
  );
  expect(status).toBe(201);
}

const irPara = (page: Page, tela: string) =>
  page.getByRole('navigation', { name: 'Telas' }).getByRole('button', { name: tela }).click();

test('não vai vir, outra data, recebi com outro valor, e corrigir o lançamento', async ({ page }) => {
  const bico = 'Bico do conserto';
  await entrar(page);
  const antes = await sobra(page);
  await cadastrar(page, 'entradas', {
    nome: bico,
    tipo: 'extra',
    valor_centavos: 50_000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 1,
    dia_fim: 28,
  });
  await irPara(page, 'Seu ano');
  const linha = page.getByRole('button', { name: new RegExp(`^${bico}`) });
  const folha = page.getByRole('dialog', { name: bico });

  await linha.click();
  await folha.getByRole('button', { name: 'Não vai vir neste mês' }).click();
  await expect(linha).toBeHidden();
  await expect.poll(() => sobra(page)).toBe(antes);

  // Fora do mês, a entrada continua em Ajustes, e de lá ela volta.
  await irPara(page, 'Ajustes');
  await page.getByRole('button', { name: /^Entradas e contas fixas/ }).click();
  await linha.click();
  await folha.getByRole('button', { name: 'Vai vir neste mês' }).click();
  await expect.poll(() => sobra(page)).toBe(antes + 50_000);

  const [hoje] = (await (await page.request.get('/api/v1/meses')).json()) as { mes: string }[];
  await linha.click();
  await folha.getByRole('button', { name: 'Vem em outra data' }).click();
  await folha.getByLabel('Quando vem').fill(`${hoje?.mes}-28`);
  await folha.getByRole('button', { name: 'Salvar a data' }).click();
  await expect(page.getByText(new RegExp(`^${bico}: vem em 28 de `))).toBeVisible();
  await expect.poll(() => sobra(page)).toBe(antes + 50_000);

  await linha.click();
  await expect(folha.getByText(/vem em 28 de /)).toBeVisible();
  await folha.getByRole('button', { name: 'Recebi' }).click();
  await folha.getByLabel('Valor (R$)').fill('450');
  await folha.getByRole('button', { name: 'Marcar como recebida' }).click();
  await expect(page.getByText(`${bico}: marcada como recebida`)).toBeVisible();
  await expect.poll(() => sobra(page)).toBe(antes + 45_000);

  await irPara(page, 'Lançamentos');
  await page.getByRole('button', { name: new RegExp(`^${bico}`) }).click();
  const doLancamento = page.getByRole('dialog', { name: bico });
  await doLancamento.getByRole('button', { name: 'Editar' }).click();
  await doLancamento.getByLabel('Valor (R$)').fill('419.90');
  await doLancamento.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(/^Lançamento corrigido/)).toBeVisible();
  await expect.poll(() => sobra(page)).toBe(antes + 41_990);
});

test('paguei a conta fixa, e o dia a dia e a folga mudam a conta e voltam com o Desfazer', async ({
  page,
}) => {
  const conta = 'Luz do conserto';
  await entrar(page);
  const antes = await sobra(page);
  await cadastrar(page, 'contas-fixas', {
    nome: conta,
    tipo: 'moradia',
    valor_centavos: 13_000,
    valor_varia: 1,
    dia_vencimento: 10,
  });
  await irPara(page, 'Seu ano');
  await page.getByRole('button', { name: new RegExp(`^${conta}`) }).click();
  const folha = page.getByRole('dialog', { name: conta });
  await folha.getByRole('button', { name: 'Paguei' }).click();
  await folha.getByLabel('Valor (R$)').fill('131,50');
  await folha.getByRole('button', { name: 'Marcar como paga' }).click();
  await expect(page.getByText(`${conta}: marcada como paga`)).toBeVisible();
  await expect.poll(() => sobra(page)).toBe(antes - 13_150);

  await irPara(page, 'Ajustes');
  await page.getByRole('button', { name: /^Dia a dia e folga/ }).click();
  const ajustes = page.getByRole('dialog', { name: 'Dia a dia e folga' });
  // Bem acima do que os outros testes gastaram: o que pesa é o maior entre o reservado e o gasto (RN04).
  await ajustes.getByLabel('Dia a dia, por mês (R$)').fill('90.000');
  await ajustes.getByLabel('Folga mínima (R$)').fill('19.90');
  await ajustes.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Dia a dia e folga salvos')).toBeVisible();
  await expect(
    page.getByText(`${formatarReais(9_000_000)} por mês · folga de ${formatarReais(1_990)}`),
  ).toBeVisible();
  await expect.poll(() => sobra(page)).toBeLessThan(antes - 13_150);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  await expect.poll(() => sobra(page)).toBe(antes - 13_150);
});
