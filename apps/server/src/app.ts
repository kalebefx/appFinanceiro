import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { LoginGoogle } from './auth/google';
import { conferirOrigem } from './auth/origem';
import { exigirSessao, type AmbienteApp } from './auth/sessao';
import type { Banco } from './db/abrir';
import type { IaDoChat } from './chat/conversa';
import { cadastroCartoes } from './comandos/cartoes';
import { cadastroCategorias } from './comandos/categorias';
import { cadastroComprasParceladas } from './comandos/compras-parceladas';
import { cadastroContasFuturas } from './comandos/contas-futuras';
import { cadastroDividas } from './comandos/dividas';
import { cadastroAReceber } from './comandos/valores-a-receber';
import { ErroApi, tratarErro } from './erros';
import type { ClientePluggy } from './banco/cliente';
import { registrarPedidos } from './registro';
import { rotasAjustes } from './rotas/ajustes';
import { rotasBanco } from './rotas/banco';
import { rotasBaixas } from './rotas/baixas';
import { rotasCabe } from './rotas/cabe';
import { rotasConfiguracao } from './rotas/configuracao';
import { rotasDeCadastro } from './rotas/cadastros';
import { rotasDesejos } from './rotas/desejos';
import { rotasContasFixas } from './rotas/contas-fixas';
import { rotasEntradas } from './rotas/entradas';
import { rotasEstado, type IaDoServidor } from './rotas/estado';
import { rotasComeco } from './rotas/comeco';
import { rotasGuardado } from './rotas/guardado';
import { rotasLancamentos } from './rotas/lancamentos';
import { rotasMensagens } from './rotas/mensagens';
import { rotasMeses } from './rotas/meses';
import { rotasOperacoes } from './rotas/operacoes';
import { rotasPerguntas } from './rotas/perguntas';
import { rotasRevisao } from './rotas/revisao';
import { rotasSaude } from './rotas/saude';
import { rotasSessao } from './rotas/sessao';
import { rotasSessaoGoogle } from './rotas/sessao-google';
import { rotasUsoIa } from './rotas/uso-ia';
import { LIMITE_PADRAO_PEDIDOS_DIA } from './ia/uso';

export interface OpcoesApp {
  /** O relógio do servidor. Os testes passam um relógio próprio (validade da sessão). */
  agora?: () => Date;
  /** O login com Google. `null` (ou ausente): sem as chaves no .env, ele fica desligado. */
  google?: LoginGoogle | null;
  /** O Meu Pluggy. `null` (ou ausente): sem as chaves no .env, o banco fica desligado. */
  pluggy?: ClientePluggy | null;
  /** Depois de cada busca do "Atualizar agora" (o agendador recebe o mesmo): a revisão do dia. */
  aoTerminarBusca?: () => Promise<void>;
  /** A chave VAPID pública, para o app assinar a notificação. `null` (ou ausente): sem as chaves no .env. */
  chavePublicaPush?: string | null;
  /** A IA: se tem a chave da Groq e o limite de pedidos por dia. Ausente: sem a chave, com o limite padrão. */
  ia?: IaDoServidor;
  /** O modelo do chat. `null` (ou ausente): sem a chave da Groq, o chat responde "IA pausada". */
  chat?: IaDoChat | null;
  /** Para onde vai a linha de cada pedido (`src/registro.ts`). Ausente: nada é registrado, como nos testes. */
  registrar?: (linha: string) => void;
}

// As únicas rotas da API abertas sem sessão: entrar com o Google e a saúde.
function ehRotaLivre(metodo: string, caminho: string): boolean {
  return (
    (metodo === 'GET' && caminho === '/api/v1/sessao/google') ||
    (metodo === 'GET' && caminho === '/api/v1/sessao/google/retorno') ||
    ((metodo === 'GET' || metodo === 'HEAD') && caminho === '/api/v1/saude')
  );
}

/** O teto do corpo de um pedido: 100 KB. */
const TETO_DO_CORPO = 100 * 1024;

/** O app do servidor: Hono com a sessão no contexto. */
export type App = Hono<AmbienteApp>;

export function criarApp(db: Banco, opcoes: OpcoesApp = {}): App {
  const relogio = opcoes.agora ?? (() => new Date());
  const app = new Hono<AmbienteApp>();
  const sessao = exigirSessao(db, relogio);
  const ia = opcoes.ia ?? { temChave: false, limiteDia: LIMITE_PADRAO_PEDIDOS_DIA };

  app.onError(tratarErro);
  app.notFound((c) => {
    const erro = new ErroApi('NAO_ENCONTRADO', 'Esse caminho não existe.');
    return c.json(erro.paraJson(), erro.status);
  });

  // Antes de tudo, para a linha sair também do pedido recusado.
  if (opcoes.registrar) app.use('*', registrarPedidos(opcoes.registrar));

  // O maior corpo de verdade tem poucos KB. Sem teto, qualquer um (até sem sessão) faria o
  // servidor guardar na memória um corpo de centenas de MB. Vale antes da sessão e de ler o JSON.
  app.use(
    '/api/v1/*',
    bodyLimit({
      maxSize: TETO_DO_CORPO,
      onError: () => {
        throw new ErroApi('VALIDACAO', 'O pedido é grande demais.');
      },
    }),
  );
  app.use('/api/v1/*', conferirOrigem(opcoes.google?.urlDoApp));
  app.use('/api/v1/*', (c, next) => (ehRotaLivre(c.req.method, c.req.path) ? next() : sessao(c, next)));

  app.route('/api/v1', rotasSaude(db));
  app.route('/api/v1', rotasSessao(db, opcoes.chavePublicaPush ?? null));
  app.route('/api/v1', rotasSessaoGoogle(db, relogio, opcoes.google ?? null));
  app.route('/api/v1/operacoes', rotasOperacoes(db));
  app.route('/api/v1/entradas', rotasEntradas(db, relogio));
  app.route('/api/v1/contas-fixas', rotasContasFixas(db, relogio));
  app.route('/api/v1/categorias', rotasDeCadastro(db, relogio, cadastroCategorias));
  app.route('/api/v1/cartoes', rotasDeCadastro(db, relogio, cadastroCartoes));
  app.route('/api/v1/compras-parceladas', rotasDeCadastro(db, relogio, cadastroComprasParceladas));
  app.route('/api/v1/dividas', rotasDeCadastro(db, relogio, cadastroDividas));
  app.route('/api/v1/valores-a-receber', rotasDeCadastro(db, relogio, cadastroAReceber));
  app.route('/api/v1/contas-futuras', rotasDeCadastro(db, relogio, cadastroContasFuturas));
  app.route('/api/v1/desejos', rotasDesejos(db, relogio));
  app.route('/api/v1/ajustes', rotasAjustes(db, relogio));
  app.route('/api/v1', rotasGuardado(db, relogio));
  app.route('/api/v1/comeco', rotasComeco(db, relogio, opcoes.pluggy ?? null));
  app.route('/api/v1/lancamentos', rotasLancamentos(db, relogio));
  app.route('/api/v1/baixas', rotasBaixas(db, relogio));
  app.route('/api/v1/meses', rotasMeses(db, relogio));
  app.route('/api/v1/cabe', rotasCabe(db, relogio));
  app.route('/api/v1/revisao', rotasRevisao(db, relogio));
  app.route('/api/v1/perguntas', rotasPerguntas(db, relogio));
  app.route('/api/v1/banco', rotasBanco(db, relogio, opcoes.pluggy ?? null, opcoes.aoTerminarBusca));
  app.route('/api/v1/configuracao', rotasConfiguracao(db));
  app.route('/api/v1/mensagens', rotasMensagens(db, relogio, opcoes.chat ?? null, ia.limiteDia));
  app.route('/api/v1/uso-ia', rotasUsoIa(db, relogio));
  app.route(
    '/api/v1',
    rotasEstado(
      db,
      relogio,
      { banco: Boolean(opcoes.pluggy), notificacao: Boolean(opcoes.chavePublicaPush) },
      ia,
    ),
  );

  return app;
}
