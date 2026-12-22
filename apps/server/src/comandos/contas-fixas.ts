// Contas fixas (RF07, RF08). Conta nova nasce ativa desde o mês de hoje (modelo de dados, bloco 2).
// Pausar e reativar (RF68) entram com a conta fixa nova, em outro card.
import { z } from 'zod';
import { TIPOS_CONTA_FIXA } from '../db/schema';
import {
  centavos,
  dia,
  excluirComPerguntas,
  simNao,
  soDigitos,
  texto,
  umDe,
  type DefinicaoCadastro,
} from './cadastro';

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

export const cadastroContasFixas: DefinicaoCadastro<ContaFixa> = {
  recurso: 'contas-fixas',
  tabela: 'conta_fixa',
  oQue: 'a conta fixa',
  esquemaCriar: campos,
  esquemaEditar: campos.partial(),
  colunaNoLancamento: 'conta_fixa_id',
  ...excluirComPerguntas('conta_fixa_id'),
  ordem: 'id',
  aoCriar(reg, id, momento) {
    reg.inserir('conta_fixa_status', { conta_fixa_id: id, status: 'ativa', desde_mes: momento.mes });
  },
};
