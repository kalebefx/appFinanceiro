import { Hono } from 'hono';
import { exigirSessao, type AmbienteApp } from './auth/sessao';
import type { Banco } from './db/abrir';
import { cadastroCategorias } from './comandos/categorias';
import { cadastroContasFixas } from './comandos/contas-fixas';
import { ErroApi, tratarErro } from './erros';
import { rotasAjustes } from './rotas/ajustes';
import { rotasBaixas } from './rotas/baixas';
import { rotasDeCadastro } from './rotas/cadastros';
import { rotasEntradas } from './rotas/entradas';
import { rotasEstado } from './rotas/estado';
import { rotasLancamentos } from './rotas/lancamentos';
import { rotasMeses } from './rotas/meses';
import { rotasOperacoes } from './rotas/operacoes';
import { rotasSaude } from './rotas/saude';
import { rotasSessao } from './rotas/sessao';

export interface OpcoesApp {
  /** O relógio do servidor. Os testes passam um relógio próprio (bloqueio, validade da sessão). */
  agora?: () => Date;
}

// As únicas rotas da API abertas sem sessão: entrar e a saúde.
function ehRotaLivre(metodo: string, caminho: string): boolean {
  return (
    (metodo === 'POST' && caminho === '/api/v1/sessao') ||
    ((metodo === 'GET' || metodo === 'HEAD') && caminho === '/api/v1/saude')
  );
}

/** O app do servidor: Hono com a sessão no contexto. */
export type App = Hono<AmbienteApp>;

export function criarApp(db: Banco, opcoes: OpcoesApp = {}): App {
  const relogio = opcoes.agora ?? (() => new Date());
  const app = new Hono<AmbienteApp>();
  const sessao = exigirSessao(db, relogio);

  app.onError(tratarErro);
  app.notFound((c) => {
    const erro = new ErroApi('NAO_ENCONTRADO', 'Esse caminho não existe.');
    return c.json(erro.paraJson(), erro.status);
  });

  app.use('/api/v1/*', (c, next) => (ehRotaLivre(c.req.method, c.req.path) ? next() : sessao(c, next)));

  app.route('/api/v1', rotasSaude(db));
  app.route('/api/v1', rotasSessao(db, relogio));
  app.route('/api/v1/operacoes', rotasOperacoes(db));
  app.route('/api/v1/entradas', rotasEntradas(db, relogio));
  app.route('/api/v1/contas-fixas', rotasDeCadastro(db, relogio, cadastroContasFixas));
  app.route('/api/v1/categorias', rotasDeCadastro(db, relogio, cadastroCategorias));
  app.route('/api/v1/ajustes', rotasAjustes(db, relogio));
  app.route('/api/v1/lancamentos', rotasLancamentos(db));
  app.route('/api/v1/baixas', rotasBaixas(db, relogio));
  app.route('/api/v1/meses', rotasMeses(db, relogio));
  app.route('/api/v1', rotasEstado(db, relogio));

  return app;
}
