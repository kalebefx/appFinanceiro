// Os meses de um período (docs/api.md, bloco 3). O GET /meses e a ferramenta `ver_meses` do chat usam a mesma
// função: o mesmo período padrão, os mesmos limites e o mesmo número, que vem do packages/core.
import { calcularMeses, mesDe, somarMeses, type Data, type Mes, type ResumoMes } from '@appfinanceiro/core';
import { foraDoAlcance } from '../comandos/cadastro';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { carregarDadosSobra } from '../sobra/carregar';

// Um pedido mostra até 3 anos; e só meses a até 10 anos de hoje, para a conta (que anda mês a mês
// desde hoje, pela RN14) não virar milhares de meses num pedido só.
const MAXIMO_DE_MESES = 36;

function numeroDoMes(m: string): number {
  return Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
}

function invalido(campo: string, mensagem: string): ErroApi {
  return new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', { [campo]: mensagem });
}

export function conferirAlcanceDoMes(campo: string, m: string, hoje: Data): void {
  if (foraDoAlcance(m, hoje)) {
    throw invalido(campo, 'escolha um mês até 10 anos antes ou depois de hoje');
  }
}

/** Sem `de`, a partir do mês de hoje; sem `ate`, 12 meses. */
export function mesesDoPeriodo(
  db: Banco,
  hoje: Data,
  periodo: { de?: Mes | undefined; ate?: Mes | undefined },
): ResumoMes[] {
  const de = periodo.de ?? mesDe(hoje);
  const ate = periodo.ate ?? somarMeses(de, 11);
  if (ate < de) throw invalido('ate', 'o fim não pode vir antes do começo');
  if (numeroDoMes(ate) - numeroDoMes(de) + 1 > MAXIMO_DE_MESES) {
    throw invalido('ate', `peça até ${MAXIMO_DE_MESES} meses de uma vez`);
  }
  conferirAlcanceDoMes('de', de, hoje);
  conferirAlcanceDoMes('ate', ate, hoje);
  return calcularMeses(carregarDadosSobra(db, hoje), de, ate);
}
