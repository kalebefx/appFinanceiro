// O Meu Pluggy visto pelo nosso código (RF44, RF45, RF59, RF65). A interface `ClientePluggy` é o que a busca
// e as rotas usam; nos testes entra o falso (`test/pluggy-falso.ts`). Este é o único arquivo que importa o
// `pluggy-sdk`: ele traduz o objeto da Pluggy para os nossos tipos, em centavos e sem número de cartão ou de conta.
import type { Data } from '@appfinanceiro/core';
import { PluggyClient, type Account, type Item, type Transaction } from 'pluggy-sdk';
import { semNumeros, soDigitosOuNulo } from './converter';

export interface ItemPluggy {
  id: string;
  banco_nome: string;
  /** O `status` da Pluggy: UPDATED, UPDATING, LOGIN_ERROR, OUTDATED... */
  status: string;
  ultima_atualizacao_em: string | null;
  autorizacao_vence_em: string | null;
}

/** Uma conta do item, sem o número. */
export interface ContaPluggy {
  id: string;
  tipo: 'conta' | 'cartao';
  nome: string;
  saldo_centavos: number;
  dia_fechamento: number | null;
  dia_vencimento: number | null;
}

export interface LancamentoPluggy {
  id: string;
  conta_id: string;
  /** Carimbo ISO como a Pluggy mandou (UTC). O dia de São Paulo sai com `dataLocal` (RN27). */
  data_hora: string;
  /** Com sinal: saída negativa. */
  valor_centavos: number;
  descricao: string;
  /** CPF ou CNPJ de quem recebeu (na saída) ou de quem pagou (na entrada), só dígitos. */
  documento_contraparte: string | null;
  nome_contraparte: string | null;
  categoria: string | null;
  pendente: boolean;
  parcela: { numero: number; total: number } | null;
  fatura_vencimento: string | null;
  /** O objeto inteiro da Pluggy, sem número de cartão nem de conta. */
  dados: Record<string, unknown>;
}

export interface ClientePluggy {
  item(itemId: string): Promise<ItemPluggy>;
  contas(itemId: string): Promise<ContaPluggy[]>;
  documentoDoTitular(itemId: string): Promise<string | null>;
  /** Pagina pelo cursor por dentro (`GET /v2/transactions`). */
  lancamentos(contaId: string, desde: Data): Promise<LancamentoPluggy[]>;
  /** Apaga a conexão na Pluggy, sem volta. `false`: ela já não existia para essas chaves. Só `cli/apagar.ts` usa. */
  apagarItem(itemId: string): Promise<boolean>;
}

/**
 * Erro ao falar com a Pluggy. `fora`: a Pluggy não respondeu, ou recusou as chaves; `nao_encontrado`: o item
 * (ou a conta) não existe para essas chaves. A mensagem original da Pluggy fica só em `detalhe`, para o log.
 */
export class ErroPluggy extends Error {
  readonly motivo: 'fora' | 'nao_encontrado';

  constructor(motivo: 'fora' | 'nao_encontrado', detalhe: string) {
    super(detalhe);
    this.name = 'ErroPluggy';
    this.motivo = motivo;
  }
}

export function criarClientePluggy(cfg: { clientId: string; clientSecret: string }): ClientePluggy {
  const sdk = new PluggyClient({ clientId: cfg.clientId, clientSecret: cfg.clientSecret });
  return {
    async item(itemId) {
      const item = await chamar(() => sdk.fetchItem(itemId));
      // Pelo Meu Pluggy, o conector se chama "MeuPluggy" em todo item; o nome do banco sai das contas.
      const contas = ehMeuPluggy(item) ? await chamar(() => sdk.fetchAccounts(itemId)) : null;
      return paraItem(item, contas?.results ?? []);
    },
    async contas(itemId) {
      const pagina = await chamar(() => sdk.fetchAccounts(itemId));
      return pagina.results.map(paraConta);
    },
    async documentoDoTitular(itemId) {
      try {
        const identidade = await chamar(() => sdk.fetchIdentityByItemId(itemId));
        return soDigitosOuNulo(identidade.taxNumber ?? identidade.document);
      } catch (erro) {
        // Nem todo banco manda a identidade. Sem ela, a conta própria é reconhecida só pelas contas (RN19).
        if (erro instanceof ErroPluggy && erro.motivo === 'nao_encontrado') return null;
        throw erro;
      }
    },
    async lancamentos(contaId, desde) {
      const todos = await chamar(() => sdk.fetchAllTransactions(contaId, { dateFrom: desde }));
      return todos.map(paraLancamento);
    },
    async apagarItem(itemId) {
      try {
        await sdk.deleteItem(itemId);
        return true;
      } catch (erro) {
        // Só o 404 diz que ela não existe; um 400, que o `chamar` junta com ele, não prova que foi apagada.
        if ((erro as { code?: unknown } | null)?.code === 404) return false;
        return chamar(() => Promise.reject(erro));
      }
    },
  };
}

/** O SDK rejeita com o corpo da Pluggy (`{ code, message }`) ou com um erro de rede. */
async function chamar<T>(pedido: () => Promise<T>): Promise<T> {
  try {
    return await pedido();
  } catch (erro) {
    const corpo = (erro ?? {}) as { code?: unknown; message?: unknown };
    const detalhe = typeof corpo.message === 'string' ? corpo.message : String(erro);
    // 400 é o id mal colado; 404, o id que não existe. O resto (401, 403, 5xx, rede) é a Pluggy fora ou chave errada.
    throw new ErroPluggy(corpo.code === 404 || corpo.code === 400 ? 'nao_encontrado' : 'fora', detalhe);
  }
}

function emIso(data: Date | string | null | undefined): string | null {
  if (data === null || data === undefined) return null;
  return data instanceof Date ? data.toISOString() : new Date(data).toISOString();
}

/** A data da transação, ou vazio se ela não existe: quem grava pula só essa transação e avisa (`bruto.ts`). */
function emIsoOuVazio(data: Date | string | null | undefined): string {
  return Number.isNaN(new Date(data ?? '').getTime()) ? '' : (emIso(data) ?? '');
}

function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

function ehMeuPluggy(item: Item): boolean {
  return /meu\s*pluggy/i.test(item.connector.name);
}

// Um nome de conta nunca leva número: um trecho com 4 ou mais caracteres de número ("1234", "12.345-6") sai.
function nomeSemNumero(nome: string): string {
  return nome
    .replace(/\d[\d\s.-]{2,}\d/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function paraItem(item: Item, contas: Account[]): ItemPluggy {
  const daConta = contas.find((c) => c.type === 'BANK') ?? contas[0];
  const banco = ehMeuPluggy(item) && daConta ? (daConta.marketingName ?? daConta.name) : item.connector.name;
  return {
    id: item.id,
    banco_nome: nomeSemNumero(banco) || 'Banco',
    status: item.status,
    ultima_atualizacao_em: emIso(item.lastUpdatedAt),
    autorizacao_vence_em: emIso(item.consentExpiresAt),
  };
}

function diaDe(data: Date | string | null | undefined): number | null {
  const iso = emIso(data);
  return iso === null ? null : Number(iso.slice(8, 10));
}

function paraConta(conta: Account): ContaPluggy {
  return {
    id: conta.id,
    tipo: conta.type === 'CREDIT' ? 'cartao' : 'conta',
    nome: nomeSemNumero(conta.marketingName ?? conta.name) || (conta.type === 'CREDIT' ? 'Cartão' : 'Conta'),
    saldo_centavos: emCentavos(conta.balance),
    dia_fechamento: diaDe(conta.creditData?.balanceCloseDate),
    dia_vencimento: diaDe(conta.creditData?.balanceDueDate),
  };
}

export function paraLancamento(t: Transaction): LancamentoPluggy {
  const sai = t.type === 'DEBIT';
  // O sentido vem do `type`; o sinal do `amount` muda entre conta e cartão na Pluggy.
  const valor = emCentavos(Math.abs(t.amount));
  const contraparte = sai ? t.paymentData?.receiver : t.paymentData?.payer;
  const cartao = t.creditCardMetadata;
  const parcela =
    cartao?.installmentNumber !== undefined && cartao.totalInstallments !== undefined
      ? { numero: cartao.installmentNumber, total: cartao.totalInstallments }
      : null;
  return {
    id: t.id,
    conta_id: t.accountId,
    data_hora: emIsoOuVazio(t.date),
    valor_centavos: sai ? -valor : valor,
    descricao: t.description ?? '',
    documento_contraparte: soDigitosOuNulo(
      contraparte?.documentNumber?.value ?? (sai ? t.merchant?.cnpj : undefined),
    ),
    nome_contraparte: contraparte?.name?.trim() || null,
    categoria: t.category,
    pendente: t.status === 'PENDING',
    parcela,
    fatura_vencimento: cartao?.billForecastDate?.slice(0, 10) ?? null,
    dados: semNumeros(JSON.parse(JSON.stringify(t)) as Record<string, unknown>),
  };
}
