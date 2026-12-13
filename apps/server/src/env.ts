// Lê e confere o .env (docs/seguranca-e-operacao.md, bloco 1, item 3): se faltar uma chave,
// o servidor não sobe e diz qual. As chaves do backup entram na Tarefa 11; as da Pluggy e da Groq, na S02.
import { z } from 'zod';

const preenchido = z.string().trim().min(1);

const esquema = z.object({
  PORTA: preenchido.transform(Number).pipe(z.number().int().min(1).max(65535)),
  CAMINHO_BANCO: preenchido,
  PASTA_BACKUPS: preenchido,
});

export type Env = z.infer<typeof esquema>;

export function lerEnv(env: NodeJS.ProcessEnv): Env {
  const lido = esquema.safeParse(env);
  if (lido.success) return lido.data;
  const problema = lido.error.issues[0];
  const chave = String(problema?.path[0] ?? '');
  const valor = env[chave];
  if (valor === undefined || valor.trim() === '') throw new Error(`Falta ${chave} no .env.`);
  throw new Error(`O valor de ${chave} no .env não está certo.`);
}
