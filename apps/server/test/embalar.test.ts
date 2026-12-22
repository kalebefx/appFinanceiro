// O CPF e o CNPJ não saem do servidor em nenhum formato (docs/seguranca-e-operacao.md, bloco 5, item 3). Os números
// são os de exemplo, de mentira.
import { describe, expect, test } from 'vitest';
import { embalar, mascararNoTexto } from '../src/ia/embalar';

const CPF = '***.456.789-**';
const CNPJ = '**.345.678/0001-**';

describe('o documento vai mascarado em qualquer formato', () => {
  test.each([
    ['meu cpf 123.456.789-09', `meu cpf ${CPF}`],
    ['meu cpf 12345678909', `meu cpf ${CPF}`],
    ['meu cpf 123 456 789 09', `meu cpf ${CPF}`],
    ['meu cpf 123.456.789 09', `meu cpf ${CPF}`],
    ['meu cpf 123456789/09', `meu cpf ${CPF}`],
    ['meu cpf 123456789-09', `meu cpf ${CPF}`],
    ['meu cpf 123-456-789-09', `meu cpf ${CPF}`],
    ['meu cpf 123 . 456 . 789 - 09', `meu cpf ${CPF}`],
    ['meu cpf 123\u00a0456\u00a0789\u00a009', `meu cpf ${CPF}`],
    ['PIX CPF12345678909', `PIX CPF${CPF}`],
    ['PIX 12345678909JOAO', `PIX ${CPF}JOAO`],
    ['cpf:123.456.789-09.', `cpf:${CPF}.`],
    // Um dígito trocado continua sendo quase o documento inteiro: com ponto, traço ou tudo junto, mascara igual.
    ['meu cpf 123.456.789-00', `meu cpf ${CPF}`],
    ['cnpj 12.345.678/0001-90', `cnpj ${CNPJ}`],
    ['cnpj 12345678000190', `cnpj ${CNPJ}`],
    ['cnpj 12 345 678 0001 90', `cnpj ${CNPJ}`],
    ['cnpj 12.345.678 0001-90', `cnpj ${CNPJ}`],
    ['CNPJ12345678/0001-90', `CNPJ${CNPJ}`],
    // O que não aparece na tela não pode esconder o documento da máscara.
    ['meu cpf 123\u200b456\u200b789\u200b09', `meu cpf ${CPF}`],
    ['meu cpf 123.\u200b456.\u2060789-\u00ad09', `meu cpf ${CPF}`],
    ['meu cpf １２３.４５６.７８９-０９', `meu cpf ${CPF}`],
  ])('%s', (texto, mascarado) => {
    expect(mascararNoTexto(texto)).toBe(mascarado);
    expect(embalar(texto)).toBe(mascarado);
  });

  test.each([
    'me liga no (11) 98765-4321',
    'me liga no 11 98765-4321',
    'me liga no 11 98765 4321',
    'me liga no +55 11 98765-4321',
    'me liga no 5511987654321',
    'ligar 0800 123 4567',
    'gastei 100 200 300 50 nos quatro dias',
    'gastei 100\n200\n300\n50',
    'R$ 1.234.567,89 e R$ 123.456.789,09',
    'de 10/12/2026 a 18/12/2026',
    'boleto 34191790010104351004791020150008291070026000',
    'pedido 123456789',
    'almoço 👨‍👩‍👧 com 3 pessoas, 1️⃣ dia',
  ])('não mascara à toa: %s', (texto) => {
    expect(mascararNoTexto(texto)).toBe(texto);
  });
});
