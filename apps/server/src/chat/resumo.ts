// O resumo dos dados que vai em cada mensagem (docs/agente.md, itens 8 e 10): os 12 meses, os cadastros com o `id`,
// para as ferramentas, e os últimos gastos. A IA não recebe tudo: o detalhe ela busca com uma ferramenta. Os números
// vêm do packages/core, e todo texto vai embalado (docs/seguranca-e-operacao.md, bloco 5).
import { calcularMeses, fixaAtiva, mesDe, somarMeses, type Data } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import { embalar, jsonDeDados } from '../ia/embalar';
import { carregarDadosSobra } from '../sobra/carregar';

const ULTIMOS_GASTOS = 10;
/** RF56: quantas categorias trocadas pela pessoa a IA lembra. */
const CORRECOES = 20;
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
/** O pedido inteiro mira 3 mil tokens: uma lista maior que isto vai cortada, e o resumo diz qual foi. */
const MAXIMO_POR_LISTA = 30;
const TEXTOS = ['nome', 'apelido', 'pessoa', 'descricao', 'categoria'] as const;

type Item = Record<string, unknown>;

function embalarItem(item: Item): Item {
  const saida = { ...item };
  for (const campo of TEXTOS) {
    const texto = saida[campo];
    if (typeof texto === 'string') saida[campo] = embalar(texto);
  }
  return saida;
}

export function montarResumo(db: Banco, hoje: Data): string {
  const ler = (sql: string, ...valores: unknown[]) => db.$client.prepare(sql).all(...valores) as Item[];
  const dados = carregarDadosSobra(db, hoje);
  const mes = mesDe(hoje);

  const listas: Record<string, Item[]> = {
    // As que podem receber baixa: as de todo mês e as de um mês só, desde o mês passado (o dinheiro que atrasou).
    entradas: ler(
      `SELECT id, nome, valor_centavos, mes FROM entrada
        WHERE excluido_em IS NULL AND (recorrente = 1 OR mes >= ?) ORDER BY id`,
      somarMeses(mes, -1),
    ),
    contas_fixas: dados.contas_fixas
      .filter((f) => fixaAtiva(f, mes))
      .map(({ id, nome, valor_centavos, dia_vencimento }) => ({ id, nome, valor_centavos, dia_vencimento })),
    // Só as que faltam pagar.
    contas_futuras: ler(
      `SELECT id, descricao, valor_centavos, vencimento FROM conta_futura c
        WHERE excluido_em IS NULL AND NOT EXISTS
          (SELECT 1 FROM lancamento l WHERE l.conta_futura_id = c.id AND l.estado = 'interpretado')
        ORDER BY vencimento, id`,
    ),
    cartoes: ler('SELECT id, apelido FROM cartao WHERE excluido_em IS NULL ORDER BY id'),
    categorias: ler('SELECT id, nome, tipo FROM categoria WHERE excluido_em IS NULL ORDER BY ordem, id'),
    dividas: ler(
      `SELECT id, pessoa, descricao, numero_parcelas, valor_parcela_centavos, primeiro_mes
         FROM divida WHERE excluido_em IS NULL ORDER BY id`,
    ),
    // Só o carnê: a parcela do cartão sai na fatura e não se marca à mão.
    compras_parceladas: ler(
      `SELECT id, descricao, numero_parcelas, valor_parcela_centavos, primeiro_mes
         FROM compra_parcelada WHERE excluido_em IS NULL AND cartao_id IS NULL ORDER BY id`,
    ),
    valores_a_receber: ler(
      `SELECT id, pessoa, descricao, numero_parcelas, valor_parcela_centavos, primeiro_mes
         FROM valor_a_receber WHERE excluido_em IS NULL ORDER BY id`,
    ),
    desejos: ler(
      `SELECT id, descricao, mes, numero_parcelas, valor_parcela_centavos
         FROM desejo WHERE situacao = 'planejado' AND excluido_em IS NULL ORDER BY mes, id`,
    ),
    // O gasto com data futura fica de fora: "os últimos" são os que já aconteceram.
    ultimos_gastos: ler(
      `SELECT l.id, l.data, l.descricao, l.valor_centavos, c.nome AS categoria
         FROM lancamento l LEFT JOIN categoria c ON c.id = l.categoria_id
        WHERE l.sentido = 'sai' AND l.estado = 'interpretado' AND l.data <= ?
        ORDER BY l.data DESC, l.id DESC LIMIT ?`,
      hoje,
      ULTIMOS_GASTOS,
    ),
    // RF56: no gasto do chat, a categoria nasce da IA; se hoje é da pessoa, ela trocou. Vale para os próximos.
    categorias_corrigidas: ler(
      `SELECT l.descricao, l.categoria_id, c.nome AS categoria
         FROM lancamento l JOIN categoria c ON c.id = l.categoria_id AND c.excluido_em IS NULL
        WHERE l.origem = 'chat' AND l.categoria_definida_por = 'pessoa'
        ORDER BY l.id DESC LIMIT ?`,
      CORRECOES,
    ),
  };
  const cortadas = Object.keys(listas).filter((nome) => (listas[nome]?.length ?? 0) > MAXIMO_POR_LISTA);

  const resumo = {
    hoje,
    dia_da_semana: DIAS[new Date(`${hoje}T00:00:00Z`).getUTCDay()],
    meses: calcularMeses(dados, mes, somarMeses(mes, 11)).map((m) => ({
      mes: m.mes,
      livre_centavos: m.livre_centavos,
      situacao: m.situacao,
    })),
    ...Object.fromEntries(
      Object.entries(listas).map(([nome, itens]) => [
        nome,
        itens.slice(0, MAXIMO_POR_LISTA).map(embalarItem),
      ]),
    ),
    ...(cortadas.length > 0 ? { listas_incompletas: cortadas } : {}),
  };
  return `<dados>${jsonDeDados(resumo)}</dados>`;
}
