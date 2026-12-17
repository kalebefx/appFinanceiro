// O servidor de verdade: lê o .env e sobe (src/iniciar.ts).
import { lerEnv, type Env } from './env';
import { iniciarServidor } from './iniciar';

let env: Env;
try {
  env = lerEnv(process.env);
} catch (erro) {
  // Sem uma chave, o servidor não sobe e o log diz qual (docs/seguranca-e-operacao.md, bloco 1, item 3).
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
}

iniciarServidor(env);
