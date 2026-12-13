import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from '@hono/node-server';
import { criarApp } from './app';
import { abrirBanco } from './db/abrir';
import { lerEnv, type Env } from './env';

let env: Env;
try {
  env = lerEnv(process.env);
} catch (erro) {
  // Sem uma chave, o servidor não sobe e o log diz qual (docs/seguranca-e-operacao.md, bloco 1, item 3).
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
}

mkdirSync(dirname(env.CAMINHO_BANCO), { recursive: true });
const db = abrirBanco(env.CAMINHO_BANCO, { pastaBackups: env.PASTA_BACKUPS });

serve({ fetch: criarApp(db).fetch, port: env.PORTA }, (info) => {
  console.log(`Servidor no ar na porta ${info.port}`);
});
