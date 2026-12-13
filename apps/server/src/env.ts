// Lê e confere o .env (docs/seguranca-e-operacao.md, bloco 1, item 3): se faltar uma chave,
// o servidor não sobe e diz qual. As chaves da Pluggy e da Groq entram na S02.
import { z } from 'zod';

const preenchido = z.string().trim().min(1);

const esquema = z.object({
  PORTA: preenchido.transform(Number).pipe(z.number().int().min(1).max(65535)),
  CAMINHO_BANCO: preenchido,
  PASTA_BACKUPS: preenchido,
  // O remoto "crypt" do rclone para onde vai o backup diário (ex.: "backup:").
  RCLONE_DESTINO: preenchido,
  // A senha da criptografia do backup. Quem lê é o próprio rclone, pelo ambiente; aqui só se confere
  // que existe, e ela não volta na configuração, para não ir parar num log por engano.
  RCLONE_CONFIG_BACKUP_PASSWORD: preenchido,
});

export type Env = Omit<z.infer<typeof esquema>, 'RCLONE_CONFIG_BACKUP_PASSWORD'>;

export function lerEnv(env: NodeJS.ProcessEnv): Env {
  const lido = esquema.safeParse(env);
  if (lido.success) {
    const { PORTA, CAMINHO_BANCO, PASTA_BACKUPS, RCLONE_DESTINO } = lido.data;
    return { PORTA, CAMINHO_BANCO, PASTA_BACKUPS, RCLONE_DESTINO };
  }
  const problema = lido.error.issues[0];
  const chave = String(problema?.path[0] ?? '');
  const valor = env[chave];
  if (valor === undefined || valor.trim() === '') throw new Error(`Falta ${chave} no .env.`);
  throw new Error(`O valor de ${chave} no .env não está certo.`);
}
