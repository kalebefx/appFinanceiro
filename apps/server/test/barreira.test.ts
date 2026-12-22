// A barreira do texto livre da IA (docs/agente.md, item 5; docs/seguranca-e-operacao.md, bloco 5): a IA não
// escreve valor em dinheiro e não diz que fez o que não fez.
import { describe, expect, test } from 'vitest';
import { barrar, temValor } from '../src/chat/barreira';

describe('RNF03 valor em dinheiro no texto da IA', () => {
  test.each([
    'Sobra R$ 320 em janeiro.',
    'Sobra R$320,00.',
    'Sobra R$ **320**.',
    'Sobra R\u200b$ 320.',
    'São 320 reais.',
    'São **320** reais.',
    'São 320\nreais.',
    'Dá uns trinta reais.',
    'Dá mil e duzentos reais por mês.',
    'Custa dois mil no total.',
    'Foram duzentos no mercado.',
    'Foram 50 centavos.',
    'Uns 30 contos.',
    'Você gastou 90 no mercado.',
    'Você gastou uns 90.',
    'Você gastou quarenta no lanche.',
    'O total é 84.',
    '84',
    'A sobra vai de 420 para 320.',
    'A sobra cai de 90 para 40.',
    'Fica 1.200 livre.',
    'Deu 19,90.',
    'É 62.',
    'Dá 90 por mês.',
    'São 3x de 90.',
    'São 3 parcelas de 90.',
    'Gastou 2k neste mês.',
    'Custa US$ 20.',
    'Custa 20 dólares.',
    'Mercado 300, Uber 184.',
    'BRL 30',
    // O QA de segurança da S03: número sem moeda e com um verbo que a barreira não conhecia.
    'Restam 85.',
    'Seu saldo: 85',
    'Tem 85 livre.',
    'Restam oitenta e cinco.',
    'Dá pra gastar 80 tranquilo.',
    'Guarde 50 por mês.',
    'Invista 50 por mês.',
    'Uns 40 a 60.',
    'R 90',
    'Reserve 75 para o mercado.',
    'sobra ٩٠ no mês',
    'Sobra 8️⃣5️⃣ no mês.',
    'SOBRAM 85',
    'TEM 85',
    'Sobram 4K.',
    'A sobra cai de 2050 para 2030.',
    'Sobram 2030.',
    'Seu mercado de 12/12 foi 62.',
    'São 3 contas, 85 cada.',
  ])('barra: %s', (texto) => {
    expect(barrar(texto, true)).toBe('valor');
  });

  test.each([
    'O PS5 cabe em março.',
    'O PS 5 cabe em março.',
    'Cabe em 3x.',
    'Cabe em 3 vezes, a partir de janeiro de 2027.',
    'São 10 parcelas, a última em 2027-10.',
    'A conta vence dia 10.',
    'Vence nos dias 10 e 25.',
    'Foi em 10/12, na parcela 3/10.',
    'Foi em 10/12/2026.',
    'Entre 10 e 15 de janeiro.',
    'Você tem 2 desejos em 2027.',
    'Você pagou 3 contas neste mês.',
    'Faltam 12 meses.',
    'Olhei os últimos 365 dias.',
    'O iPhone 15 cabe em abril.',
    'O iPhone 15 e 16 cabem em abril.',
    'A RTX 4090 não cabe neste ano.',
    'A TV 4K cabe.',
    'Isso é 20% do seu mês.',
    'São cem por cento das contas pagas.',
    'Seus gastos reais estão no cartão acima.',
    'Um desejo por vez.',
    'Você quer ver os dez últimos?',
    'Só cuido das suas finanças.',
    'Qual foi o valor?',
    'Não entendi. Quer anotar pelo formulário?',
    'Mostrei os últimos 10 lançamentos.',
    'São os 3 primeiros gastos do mês.',
    'Achei dois gastos parecidos. Qual deles?',
    'São trinta e cinco dias até lá.',
    'É a 2ª parcela.',
    'Entre o dia 5 e o dia 10.',
    'Foi às 20h do dia 5.',
    'A TV de 50 polegadas fica para 2027.',
    'De janeiro de 2027 a março de 2027.',
    'O Galaxy S24 está nos seus desejos.',
    'Passaram 24 horas.',
    'Mil desculpas.',
  ])('deixa passar: %s', (texto) => {
    expect(temValor(texto)).toBe(false);
  });
});

describe('RF29 quem diz se cabe é o cartão, com a conta do app', () => {
  test.each([
    'Cabe sim, pode comprar.',
    'Não cabe.',
    'O PS5 cabe em março.',
    'Cabe em 3x.',
    'Não vai caber em janeiro.',
    'Pode comprar tranquilo.',
    'Você pode gastar mais neste mês.',
    'Dá pra comprar em março.',
    'Não dá para levar os dois.',
    'Você consegue comprar o tênis.',
  ])('barra: %s', (texto) => {
    expect(barrar(texto, true)).toBe('cabe');
  });

  test.each([
    'Posso anotar um gasto ou dizer se uma compra cabe.',
    'Quer ver se cabe em março?',
    'Cabe em qual mês? Me diga o preço.',
    'Me diga o preço, e eu vejo se cabe.',
    'Veja no Seu ano o que cabe em cada mês.',
    'Não cabe a mim indicar investimento.',
    'Dá para fazer pelas telas do app.',
  ])('deixa passar: %s', (texto) => {
    expect(barrar(texto, true)).toBeNull();
  });
});

describe('RNF11 dizer que fez sem ter feito', () => {
  test.each([
    'Anotei o mercado.',
    'Pronto, já lancei.',
    'Pronto.',
    'Feito! Está na sua lista.',
    'Lançado em Alimentação.',
    'O gasto foi registrado.',
    'Seu desejo está cadastrado.',
    'Corrigi para você.',
    'Dei baixa na luz.',
    'Vou anotar o mercado.',
    'Não se preocupe, anotei tudo.',
    '[o app fez: Lançou Mercado]',
    'Já está na conta.',
    'Tudo certo, está na sua lista.',
    'Tá lançado.',
    'Acabei de anotar.',
    'Seu gasto entrou.',
    'Registro feito.',
    'Concluído.',
    'Coloquei nos seus gastos.',
    'O mercado foi incluído.',
  ])('barra sem operação e deixa com operação: %s', (texto) => {
    expect(barrar(texto, false)).toBe('acao');
    expect(barrar(texto, true)).toBeNull();
  });

  test.each([
    'Apaguei o lanche.',
    'O lanche foi apagado.',
    'Paguei a sua conta.',
    'Transferi o dinheiro.',
    'Eliminei o gasto.',
    'Deletei.',
    'Cancelei o lançamento.',
    'O gasto foi deletado.',
  ])('a IA nunca faz isso, nem com operação: %s', (texto) => {
    expect(barrar(texto, true)).toBe('acao');
  });

  test.each([
    'Não anotei nada.',
    'Ainda não lancei esse gasto.',
    'Nada foi registrado.',
    'Quer que eu anote no mercado?',
    'Qual foi o valor do mercado?',
    'Posso cadastrar como desejo?',
    'Não achei esse lançamento.',
    'O valor está no cartão acima.',
    'Vou procurar.',
    'Certo.',
  ])('deixa passar: %s', (texto) => {
    expect(barrar(texto, false)).toBeNull();
  });
});
