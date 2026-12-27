// Contas fixas (RF07, RF08). Conta nova nasce ativa desde o mês de hoje (modelo de dados, bloco 2).
// Pausar e reativar (RF68, RN24) guardam o mês de cada mudança: o que já passou não muda.
import { fixaAtiva, type Data, type Mes } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { TIPOS_CONTA_FIXA } from '../db/schema';
import { ErroApi } from '../erros';
import {
  centavos,
  conferirAlcance,
  dia,
  excluirComPerguntas,
  itemAtivo,
  itemParaApi,
  mes,
  mesEscrito,
  simNao,
  soDigitos,
  texto,
  umDe,
  type DefinicaoCadastro,
} from './cadastro';
import type { Comando, Linha } from './executar';
import { fecharSumidasDesde } from './pergunta-da-previsao';

const campos = z.object({
  nome: texto,
  tipo: umDe(TIPOS_CONTA_FIXA),
  valor_centavos: centavos,
  valor_varia: simNao,
  dia_vencimento: dia,
  documento: soDigitos.nullish(),
  nome_extrato: texto.nullish(),
});

export type ContaFixa = z.infer<typeof campos>;

type Status = 'ativa' | 'pausada';

interface MudancaDeStatus {
  status: Status;
  desde_mes: Mes;
}

const statusDe = (tx: Banco, id: number) =>
  tx.$client
    .prepare('SELECT id, status, desde_mes FROM conta_fixa_status WHERE conta_fixa_id = ? ORDER BY desde_mes')
    .all(id) as (MudancaDeStatus & { id: number })[];

export const contaAtivaEm = (tx: Banco, id: number, noMes: Mes) =>
  fixaAtiva({ status: statusDe(tx, id) }, noMes);

export const cadastroContasFixas: DefinicaoCadastro<ContaFixa> = {
  recurso: 'contas-fixas',
  tabela: 'conta_fixa',
  oQue: 'a conta fixa',
  esquemaCriar: campos,
  esquemaEditar: campos.partial(),
  colunaNoLancamento: 'conta_fixa_id',
  ...excluirComPerguntas('conta_fixa_id'),
  ordem: 'id',
  // Com cada mudança de status, para a tela dizer se a conta está pausada no mês aberto.
  paraApi: (linha, tx) => ({
    ...linha,
    status: statusDe(tx, linha['id'] as number).map(({ status, desde_mes }) => ({ status, desde_mes })),
  }),
  aoCriar(reg, id, momento) {
    reg.inserir('conta_fixa_status', { conta_fixa_id: id, status: 'ativa', desde_mes: momento.mes });
  },
};

/**
 * Pausar ou reativar a partir de um mês (RF68, RN24). A tabela tem uma linha por conta e mês: mudar no mês em que a
 * conta nasceu, ou já mudou, troca a linha daquele mês.
 */
export function comandoMudarStatus(
  id: number,
  status: Status,
  hoje: Data,
): Comando<{ desde_mes: Mes }, Linha> {
  return {
    nome: status === 'ativa' ? 'reativar_conta_fixa' : 'pausar_conta_fixa',
    alvo: id,
    esquema: z.object({ desde_mes: mes }),
    executar(reg, { desde_mes }, tx) {
      conferirAlcance('desde_mes', desde_mes, hoje);
      const conta = itemAtivo(tx, 'conta_fixa', id);
      const nome = String(conta['nome']);
      const historico = statusDe(tx, id);
      if (fixaAtiva({ status: historico }, desde_mes) === (status === 'ativa')) {
        throw new ErroApi('CONFLITO', `${nome} já está ${status} em ${mesEscrito(desde_mes)}.`);
      }
      const doMes = historico.find((s) => s.desde_mes === desde_mes);
      if (doMes) reg.atualizar('conta_fixa_status', doMes.id, { status });
      else reg.inserir('conta_fixa_status', { conta_fixa_id: id, status, desde_mes });
      if (status === 'pausada') fecharSumidasDesde(reg, tx, id, desde_mes);
      return {
        descricao: `${status === 'ativa' ? 'Reativou' : 'Pausou'} ${nome} a partir de ${mesEscrito(desde_mes)}`,
        resultado: itemParaApi(cadastroContasFixas, tx, itemAtivo(tx, 'conta_fixa', id)),
      };
    },
  };
}
