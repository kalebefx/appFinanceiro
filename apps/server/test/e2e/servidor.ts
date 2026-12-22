// O servidor do teste de ponta a ponta (apps/web/e2e): o mesmo do src/index.ts, com o Meu Pluggy e a IA do chat
// de mentira no lugar dos reais. Nenhuma chamada sai do computador e nenhum dado é real.
//
// Só para teste, com três travas: fica em test/ (fora do build que vai para o servidor), só sobe com
// E2E_PLUGGY_FALSO=1 e só aceita um banco dentro da pasta temporária do sistema. Não lê o .env: sem a chave
// da Groq (a revisão sai com "IA pausada", sempre igual) e sem notificação.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { lerEnv } from '../../src/env';
import { iniciarServidor } from '../../src/iniciar';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from '../pluggy-falso';
import { iaDoE2e } from './modelo-falso';
import { exigirPastaTemporaria } from './preparar-banco';

/** O id que o e2e cola em "Ligar um banco". */
export const ITEM_DO_E2E = 'item-e2e';
const CPF_DA_PESSOA = '12345678909';
/** O CPF do locador: a conta fixa "Aluguel" do e2e é criada com ele. */
export const CPF_DO_LOCADOR = '98765432100';

/**
 * O banco do e2e: uma conta corrente com dois Pix de hoje. O aluguel de R$ 1.200 ao locador dá baixa na conta
 * fixa; os R$ 300 para o próprio CPF, sem o outro lado conectado, viram a pergunta "foi para outra conta sua?".
 */
export function pluggyDoE2e(agora: Date) {
  const carimbo = `${hojeEmSaoPaulo(agora)}T15:00:00.000Z`;
  return criarPluggyFalso({
    itens: {
      [ITEM_DO_E2E]: {
        item: itemFalso(ITEM_DO_E2E, 'Banco de Teste'),
        contas: [contaFalsa('conta-e2e', { nome: 'Conta Corrente', saldo_centavos: 500000 })],
        documento: CPF_DA_PESSOA,
      },
    },
    lancamentos: [
      transacaoFalsa({
        id: 'e2e-aluguel',
        conta_id: 'conta-e2e',
        data_hora: carimbo,
        valor_centavos: -120000,
        descricao: 'Pix enviado',
        documento: CPF_DO_LOCADOR,
      }),
      transacaoFalsa({
        id: 'e2e-para-mim',
        conta_id: 'conta-e2e',
        data_hora: carimbo,
        valor_centavos: -30000,
        descricao: 'Pix enviado',
        documento: CPF_DA_PESSOA,
      }),
    ],
  });
}

if (import.meta.main) {
  try {
    if (process.env['E2E_PLUGGY_FALSO'] !== '1') {
      throw new Error('Este servidor é só do teste de ponta a ponta: suba com E2E_PLUGGY_FALSO=1.');
    }
    if (process.env['NODE_ENV'] === 'production') {
      throw new Error('O Meu Pluggy de mentira nunca sobe em produção.');
    }
    const env = lerEnv(process.env);
    exigirPastaTemporaria(env.CAMINHO_BANCO);
    iniciarServidor(
      { ...env, pluggy: null, google: null, ia: null, vapid: null },
      { pluggy: pluggyDoE2e(new Date()), iaDoChat: iaDoE2e() },
    );
    console.log('Servidor do e2e com o Meu Pluggy e a IA de mentira.');
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exit(1);
  }
}
