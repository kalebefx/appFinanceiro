// Entradas (RF01, RF02, RF05) e as exceções do mês (RF06, RN05).
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { CERTEZAS, TIPOS_ENTRADA, TIPOS_EXCECAO } from '../db/schema';
import { ErroApi } from '../erros';
import {
  centavos,
  data,
  dia,
  excluirComPerguntas,
  itemAtivo,
  lerItem,
  mes,
  simNao,
  soDigitos,
  texto,
  umDe,
  type DefinicaoCadastro,
} from './cadastro';
import type { Comando, Linha } from './executar';
import { fecharPerguntaDaPrevisao } from './pergunta-da-previsao';

const campos = z.object({
  nome: texto,
  tipo: umDe(TIPOS_ENTRADA),
  valor_centavos: centavos,
  certeza: umDe(CERTEZAS),
  recorrente: simNao,
  dia_inicio: dia.nullish(),
  dia_fim: dia.nullish(),
  mes: mes.nullish(),
  documento: soDigitos.nullish(),
  nome_extrato: texto.nullish(),
});

export type Entrada = z.infer<typeof campos>;

/**
 * As travas que envolvem mais de um campo, iguais às do banco: entrada que se repete tem janela e não
 * tem mês; a que não se repete tem mês. A janela vem inteira e o fim não vem antes do começo.
 */
const entradaInteira = campos.superRefine((e, ctx) => {
  const falta = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  const temInicio = e.dia_inicio !== null && e.dia_inicio !== undefined;
  const temFim = e.dia_fim !== null && e.dia_fim !== undefined;

  if (e.recorrente === 1) {
    if (!temInicio) falta('dia_inicio', 'informe o dia em que a janela começa');
    if (!temFim) falta('dia_fim', 'informe o dia em que a janela termina');
    if (e.mes !== null && e.mes !== undefined) falta('mes', 'entrada que se repete não tem mês');
  } else {
    if (e.mes === null || e.mes === undefined) falta('mes', 'informe o mês em que a entrada vem');
    if (temInicio !== temFim)
      falta(temInicio ? 'dia_fim' : 'dia_inicio', 'informe o começo e o fim da janela');
  }
  if (temInicio && temFim && (e.dia_fim as number) < (e.dia_inicio as number)) {
    falta('dia_fim', 'o fim da janela não pode vir antes do começo');
  }
});

interface Excecao {
  id: number;
  mes: string;
  tipo: string;
  data_nova: string | null;
}

function excecoesDe(tx: Banco, entradaId: number): Excecao[] {
  return tx.$client
    .prepare('SELECT id, mes, tipo, data_nova FROM excecao_mes WHERE entrada_id = ? ORDER BY mes, id')
    .all(entradaId) as Excecao[];
}

const JA_CAIU =
  'Esse dinheiro já caiu. Se vem outro, cadastre uma entrada nova: o que caiu continua anotado.';

/**
 * A entrada de um mês só que já caiu não muda de mês (RN03): o dinheiro de verdade fica no mês em que caiu, e a
 * previsão apareceria de novo no mês novo. O bico de R$ 500 contaria R$ 1.000.
 */
function conferirMesDoQueJaCaiu(linha: Linha, tx: Banco, id: number | null): void {
  const antes = id === null ? undefined : lerItem(tx, 'entrada', id);
  if (antes?.['recorrente'] !== 0 || linha['recorrente'] !== 0 || linha['mes'] === antes['mes']) return;
  const caiu = tx.$client
    .prepare("SELECT 1 FROM lancamento WHERE entrada_id = ? AND estado = 'interpretado' LIMIT 1")
    .get(id);
  if (caiu) throw new ErroApi('VALIDACAO', JA_CAIU, { mes: JA_CAIU });
}

export const cadastroEntradas: DefinicaoCadastro<Entrada> = {
  recurso: 'entradas',
  tabela: 'entrada',
  oQue: 'a entrada',
  esquemaCriar: entradaInteira,
  esquemaEditar: campos.partial(),
  colunaNoLancamento: 'entrada_id',
  ...excluirComPerguntas('entrada_id'),
  ordem: 'id',
  conferir: conferirMesDoQueJaCaiu,
  // A entrada vem com as exceções do mês, para a tela mostrar "não vem este mês" ou a data nova.
  paraApi: (linha, tx) => ({ ...linha, excecoes: excecoesDe(tx, linha['id'] as number) }),
};

// ---- Exceções do mês (RN05): "não vai vir" ou "data nova", só naquele mês ----

const excecao = z
  .object({
    mes,
    tipo: umDe(TIPOS_EXCECAO),
    data_nova: data.nullish(),
  })
  .superRefine((e, ctx) => {
    if (e.tipo === 'data_nova') {
      if (!e.data_nova) {
        ctx.addIssue({ code: 'custom', path: ['data_nova'], message: 'informe a data nova' });
      } else if (e.data_nova.slice(0, 7) < e.mes) {
        ctx.addIssue({
          code: 'custom',
          path: ['data_nova'],
          message: 'a data nova não pode ser antes do mês',
        });
      }
    } else if (e.data_nova) {
      ctx.addIssue({ code: 'custom', path: ['data_nova'], message: 'só a "data nova" leva data' });
    }
  });

export const esquemaExcecao = excecao;
export type NovaExcecao = z.infer<typeof excecao>;

/** Marca a exceção do mês. Já havendo uma naquele mês, vale a última (como no status da conta fixa). */
export function comandoMarcarExcecao(entradaId: number): Comando<NovaExcecao, Linha> {
  return {
    nome: 'marcar_excecao_mes',
    alvo: entradaId,
    esquema: excecao,
    executar(reg, e, tx) {
      const dona = itemAtivo(tx, 'entrada', entradaId);
      const linha = { tipo: e.tipo, data_nova: e.tipo === 'data_nova' ? (e.data_nova ?? null) : null };
      const existente = tx.$client
        .prepare('SELECT id FROM excecao_mes WHERE entrada_id = ? AND mes = ?')
        .get(entradaId, e.mes) as { id: number } | undefined;
      let id: number;
      if (existente) {
        reg.atualizar('excecao_mes', existente.id, linha);
        id = existente.id;
      } else {
        id = reg.inserir('excecao_mes', { entrada_id: entradaId, mes: e.mes, ...linha });
      }

      const oQue = e.tipo === 'nao_vai_vir' ? 'não vai vir' : `vem em ${e.data_nova ?? ''}`;
      fecharPerguntaDaPrevisao(reg, tx, { tipo: 'entrada', id: entradaId, mes: e.mes }, `Marcou: ${oQue}`);
      return {
        descricao: `Marcou que ${String(dona['nome'])} ${oQue} em ${e.mes}`,
        resultado: tx.$client.prepare('SELECT * FROM excecao_mes WHERE id = ?').get(id) as Linha,
      };
    },
  };
}

export function comandoTirarExcecao(
  entradaId: number,
  excecaoId: number,
): Comando<Record<string, never>, null> {
  return {
    nome: 'tirar_excecao_mes',
    alvo: `${entradaId}/${excecaoId}`,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const linha = tx.$client
        .prepare(
          'SELECT e.mes, n.nome FROM excecao_mes e JOIN entrada n ON n.id = e.entrada_id WHERE e.id = ? AND e.entrada_id = ?',
        )
        .get(excecaoId, entradaId) as { mes: string; nome: string } | undefined;
      if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa exceção. Ela pode ter sido tirada.');
      reg.apagar('excecao_mes', excecaoId);
      return { descricao: `Tirou a exceção de ${linha.nome} em ${linha.mes}`, resultado: null };
    },
  };
}
