// A pessoa de mentira, só para o banco do PC (conferir a tela e o Postman com dados parecidos com os de
// verdade): salário, freela incerto, aluguel, luz que varia, academia, dia a dia de R$ 1.000, alguns gastos,
// uma dívida com a tia e um desejo para daqui a três meses.
// Tudo passa pela camada de comandos, como se a pessoa tivesse cadastrado pela tela.
//
// No PC: pnpm --filter @appfinanceiro/server seed      (lê o .env da raiz do repositório)
//
// Não entra no build (dist/) que vai para o servidor, e só roda num banco sem nenhum cadastro.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { diaNoMes, hojeEmSaoPaulo, mesDe, somarMeses } from '@appfinanceiro/core';
import { comandoMudarAjustes } from '../comandos/ajustes';
import { comandoCriar, type DefinicaoCadastro } from '../comandos/cadastro';
import { cadastroContasFixas } from '../comandos/contas-fixas';
import { cadastroDesejos } from '../comandos/desejos';
import { cadastroDividas } from '../comandos/dividas';
import { cadastroEntradas } from '../comandos/entradas';
import { executarComando, type Comando } from '../comandos/executar';
import { comandoDarBaixa } from '../comandos/baixas';
import { comandoCriarLancamento } from '../comandos/lancamentos';
import { abrirBanco, type Banco } from '../db/abrir';
import { lerEnv } from '../env';

export function semear(db: Banco, agora: Date): void {
  const temDados = db.$client
    .prepare(
      `SELECT (SELECT count(*) FROM entrada) + (SELECT count(*) FROM conta_fixa)
            + (SELECT count(*) FROM lancamento) AS total`,
    )
    .get() as { total: number };
  if (temDados.total > 0) {
    throw new Error('O seed só roda num banco vazio. Nada foi mudado.');
  }

  const hoje = hojeEmSaoPaulo(agora);
  const mes = mesDe(hoje);
  const momento = { agora: agora.toISOString(), hoje, mes };
  // Um dia do mês de hoje que já passou (ou hoje, se ainda é cedo no mês).
  const diaJaPassado = (dia: number) => {
    const data = diaNoMes(mes, dia);
    return data <= hoje ? data : hoje;
  };

  const rodar = <E, R>(cmd: Comando<E, R>, entrada: unknown): R =>
    executarComando(db, cmd, entrada, { chave: randomUUID(), quem: 'pessoa' }).resultado;
  const cadastrar = <T extends object>(def: DefinicaoCadastro<T>, item: unknown): number =>
    rodar(comandoCriar(def, momento), item)['id'] as number;
  const categoria = (codigo: string): number =>
    (db.$client.prepare('SELECT id FROM categoria WHERE codigo = ?').get(codigo) as { id: number }).id;

  const salario = cadastrar(cadastroEntradas, {
    nome: 'Salário',
    tipo: 'salario',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 1,
    dia_fim: 5,
  });
  cadastrar(cadastroEntradas, {
    nome: 'Freela',
    tipo: 'freela',
    valor_centavos: 40000,
    certeza: 'incerta',
    recorrente: 0,
    mes,
  });
  const aluguel = cadastrar(cadastroContasFixas, {
    nome: 'Aluguel',
    tipo: 'moradia',
    valor_centavos: 120000,
    valor_varia: 0,
    dia_vencimento: 10,
  });
  cadastrar(cadastroContasFixas, {
    nome: 'Luz',
    tipo: 'moradia',
    valor_centavos: 13000,
    valor_varia: 1,
    dia_vencimento: 15,
  });
  cadastrar(cadastroContasFixas, {
    nome: 'Academia',
    tipo: 'saude',
    valor_centavos: 9000,
    valor_varia: 0,
    dia_vencimento: 5,
  });
  rodar(comandoMudarAjustes(mes), { dia_a_dia_centavos: 100000 });
  cadastrar(cadastroDividas, {
    pessoa: 'Tia Rosa',
    descricao: 'Empréstimo da geladeira',
    total_centavos: 100000,
    numero_parcelas: 4,
    primeiro_mes: mes,
  });
  cadastrar(cadastroDesejos, {
    descricao: 'Fone novo',
    valor_parcela_centavos: 30000,
    mes: somarMeses(mes, 3),
  });

  rodar(comandoDarBaixa(hoje), { tipo: 'entrada', id: salario, data: diaJaPassado(3) });
  rodar(comandoDarBaixa(hoje), {
    tipo: 'conta_fixa',
    id: aluguel,
    data: diaJaPassado(9),
    forma_pagamento: 'pix',
  });

  const gastos = [
    { descricao: 'Mercado', valor_centavos: 8750, dia: 2, codigo: 'alimentacao', forma: 'debito' },
    { descricao: 'Ônibus', valor_centavos: 1000, dia: 4, codigo: 'transporte', forma: 'pix' },
    { descricao: 'Farmácia', valor_centavos: 3190, dia: 6, codigo: 'saude', forma: 'pix' },
    { descricao: 'Padaria', valor_centavos: 1450, dia: 8, codigo: 'alimentacao', forma: 'dinheiro' },
  ];
  for (const g of gastos) {
    rodar(comandoCriarLancamento(hoje), {
      sentido: 'sai',
      valor_centavos: g.valor_centavos,
      data: diaJaPassado(g.dia),
      descricao: g.descricao,
      categoria_id: categoria(g.codigo),
      forma_pagamento: g.forma,
    });
  }
}

function principal(): void {
  const caminhoEnv = resolve(process.cwd(), '../../.env');
  if (existsSync(caminhoEnv)) process.loadEnvFile(caminhoEnv);
  const env = lerEnv(process.env);

  mkdirSync(dirname(env.CAMINHO_BANCO), { recursive: true });
  const db = abrirBanco(env.CAMINHO_BANCO, { pastaBackups: env.PASTA_BACKUPS });
  try {
    semear(db, new Date());
  } finally {
    db.$client.close();
  }
  console.log(`Pessoa de mentira criada em ${env.CAMINHO_BANCO}.`);
}

if (import.meta.main) {
  try {
    principal();
  } catch (erro: unknown) {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  }
}
