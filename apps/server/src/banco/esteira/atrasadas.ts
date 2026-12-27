// RF06, RN05: a entrada certa que passou da janela sem cair vira pergunta na revisão do dia. Roda no fim da
// busca, depois das baixas automáticas: só uma busca que deu certo pode dizer que o dinheiro não apareceu.
// Enquanto a pergunta está aberta, a entrada continua contando (a tela do mês já a mostra "atrasada").
import {
  diaNoMes,
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  type Data,
  type Mes,
} from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { somarDias } from './datas';
import { perguntarUmaVez } from './pergunta';

export const RESPOSTAS_DA_ATRASADA = {
  recebi: 'Já recebi',
  aindaVem: 'Ainda vem',
  naoVem: 'Não vai vir',
} as const;

/** Do mês passado, só a janela que acabou há poucos dias (o salário do dia 28 ao 31). */
export const DIAS_DO_MES_PASSADO = 7;

interface EntradaCerta {
  id: number;
  nome: string;
  valor_centavos: number;
  recorrente: number;
  dia_inicio: number | null;
  dia_fim: number | null;
  mes: Mes | null;
  criado_em: string;
}

const diaEMes = (data: Data) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** O banco só mostra o que veio depois da data de início: antes dela, o dinheiro pode ter andado sem o app ver. */
export function bancoLigadoDesde(db: Banco): Data | null {
  return db.$client
    .prepare('SELECT min(data_inicio) FROM conexao_pluggy WHERE excluido_em IS NULL')
    .pluck()
    .get() as Data | null;
}

/** Chegou um lançamento parecido, e "é o Salário?" ainda não tem resposta (RN23): "não apareceu" seria mentira. */
export function esperandoResposta(
  db: Banco,
  coluna: 'entrada_id' | 'conta_fixa_id',
  id: number,
  mes: Mes,
): boolean {
  return (
    db.$client
      .prepare(
        `SELECT 1 FROM pergunta WHERE tipo = 'ligacao' AND resposta IS NULL AND ${coluna} = ? AND mes = ? LIMIT 1`,
      )
      .get(id, mes) !== undefined
  );
}

export function perguntarEntradasAtrasadas(db: Banco, hoje: Data, execucaoId: number): void {
  const bancoDesde = bancoLigadoDesde(db);
  if (bancoDesde === null) return;

  const entradas = db.$client
    .prepare(
      `SELECT id, nome, valor_centavos, recorrente, dia_inicio, dia_fim, mes, criado_em
         FROM entrada WHERE certeza = 'certa' AND excluido_em IS NULL ORDER BY id`,
    )
    .all() as EntradaCerta[];
  const caiu = db.$client.prepare(
    "SELECT 1 FROM lancamento WHERE entrada_id = ? AND mes_caixa = ? AND estado = 'interpretado' LIMIT 1",
  );
  const excecaoDe = db.$client.prepare(
    'SELECT tipo, data_nova FROM excecao_mes WHERE entrada_id = ? AND mes = ?',
  );

  const mesDeHoje = mesDe(hoje);
  for (const e of entradas) {
    for (const mes of [somarMeses(mesDeHoje, -1), mesDeHoje]) {
      if (e.recorrente === 0 && e.mes !== mes) continue;
      const excecao = excecaoDe.get(e.id, mes) as { tipo: string; data_nova: Data | null } | undefined;
      if (excecao?.tipo === 'nao_vai_vir') continue;
      const fim = excecao?.data_nova ?? diaNoMes(mes, e.dia_fim ?? 31);
      if (hoje <= fim) continue;
      if (mes < mesDeHoje && fim < somarDias(hoje, -DIAS_DO_MES_PASSADO)) continue;
      if (bancoDesde > diaNoMes(mes, e.dia_inicio ?? 1)) continue;
      // Cadastrada depois da janela: a pessoa sabe o que já caiu.
      if (hojeEmSaoPaulo(new Date(e.criado_em)) > fim) continue;
      if (caiu.get(e.id, mes) || esperandoResposta(db, 'entrada_id', e.id, mes)) continue;
      perguntarUmaVez(
        db,
        {
          tipo: 'entrada_atrasada',
          texto: `${e.nome}, ${formatarReais(e.valor_centavos)}: era para cair até ${diaEMes(fim)} e não achei no banco.`,
          opcoes: Object.values(RESPOSTAS_DA_ATRASADA),
          // Com o fim na chave, a data nova que também passou pergunta de novo.
          chave: `entrada_atrasada:${e.id}:${mes}:${fim}`,
          entrada_id: e.id,
          mes,
        },
        execucaoId,
      );
    }
  }
}
