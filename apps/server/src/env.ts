// Lê e confere o .env (docs/seguranca-e-operacao.md, bloco 1, item 3): se faltar uma chave,
// o servidor não sobe e diz qual. As chaves da Pluggy são opcionais (plano da S02, decisão 1): sem elas,
// o banco fica desligado e o app segue no manual (RNF08); com uma só, o servidor não sobe e diz qual falta.
import { z } from 'zod';
import { LIMITE_PADRAO_PEDIDOS_DIA } from './ia/uso';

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

export type Env = Omit<z.infer<typeof esquema>, 'RCLONE_CONFIG_BACKUP_PASSWORD'> & {
  /** As chaves da Pluggy, ou `null` quando o banco fica desligado. Nunca vão para um log. */
  pluggy: { clientId: string; clientSecret: string } | null;
  /** O login com Google, ou `null` quando ele fica desligado (docs/api.md, bloco 2). Nunca vai para um log. */
  google: { clientId: string; clientSecret: string; emailDono: string; urlDoApp: string } | null;
  /**
   * A chave e o modelo da Groq e o limite de pedidos por dia, ou `null`: sem a chave, a revisão sai com
   * "IA pausada". A chave nunca vai para um log.
   */
  ia: { chave: string; modelo: string; pedidosDia: number } | null;
  /** As chaves VAPID da notificação, ou `null`: sem elas, o servidor não manda notificação. */
  vapid: { publica: string; privada: string; contato: string } | null;
};

/** Um grupo de chaves opcionais: todas vazias dá `null`; com só uma parte, o servidor não sobe e diz qual falta. */
function lerGrupo<const C extends readonly string[]>(env: NodeJS.ProcessEnv, chaves: C): string[] | null {
  const valores = chaves.map((chave) => env[chave]?.trim() ?? '');
  if (valores.every((v) => !v)) return null;
  const falta = chaves.find((_, i) => !valores[i]);
  if (falta) throw new Error(`Falta ${falta} no .env.`);
  return valores;
}

/** O modelo grátis da Groq candidato para dados reais (docs/agente.md, item 9). `GROQ_MODELO` troca. */
const MODELO_PADRAO = 'openai/gpt-oss-120b';

/**
 * O limite diário de pedidos à Groq (plano da S03, decisão 6), dividido pela revisão e pelo chat. Opcional: sem ele,
 * vale 100, o que a página da Groq mostra para o modelo padrão (lida em 27/12/2026). Conferido mesmo sem a chave, para o erro aparecer cedo.
 */
function lerPedidosDia(env: NodeJS.ProcessEnv): number {
  const valor = env['GROQ_PEDIDOS_DIA']?.trim();
  if (!valor) return LIMITE_PADRAO_PEDIDOS_DIA;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) {
    throw new Error('O valor de GROQ_PEDIDOS_DIA no .env não está certo.');
  }
  return numero;
}

function lerIa(env: NodeJS.ProcessEnv): Env['ia'] {
  const pedidosDia = lerPedidosDia(env);
  const chave = env['GROQ_API_KEY']?.trim();
  if (!chave) return null;
  return { chave, modelo: env['GROQ_MODELO']?.trim() || MODELO_PADRAO, pedidosDia };
}

function lerPluggy(env: NodeJS.ProcessEnv): Env['pluggy'] {
  const lido = lerGrupo(env, ['PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET']);
  return lido && { clientId: lido[0] ?? '', clientSecret: lido[1] ?? '' };
}

/** Confere a origem pública do app e tira a barra do fim. `http` só no próprio PC, como o Google aceita. */
function lerOrigem(valor: string): string {
  const url = URL.canParse(valor) ? new URL(valor) : null;
  const segura = url?.protocol === 'https:' || (url?.protocol === 'http:' && url.hostname === 'localhost');
  // Com caminho, parâmetro ou usuário, o endereço não é só a origem.
  if (!url || !segura || url.href !== `${url.origin}/`) {
    throw new Error('O valor de URL_DO_APP no .env não está certo.');
  }
  return url.origin;
}

function lerGoogle(env: NodeJS.ProcessEnv): Env['google'] {
  const lido = lerGrupo(env, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_EMAIL_DONO', 'URL_DO_APP']);
  if (!lido) return null;
  const [clientId = '', clientSecret = '', emailDono = '', url = ''] = lido;
  if (!z.email().safeParse(emailDono).success) {
    throw new Error('O valor de GOOGLE_EMAIL_DONO no .env não está certo.');
  }
  return { clientId, clientSecret, emailDono, urlDoApp: lerOrigem(url) };
}

function lerVapid(env: NodeJS.ProcessEnv): Env['vapid'] {
  const lido = lerGrupo(env, ['VAPID_CHAVE_PUBLICA', 'VAPID_CHAVE_PRIVADA', 'VAPID_CONTATO']);
  return lido && { publica: lido[0] ?? '', privada: lido[1] ?? '', contato: lido[2] ?? '' };
}

export function lerEnv(env: NodeJS.ProcessEnv): Env {
  const lido = esquema.safeParse(env);
  if (lido.success) {
    const { PORTA, CAMINHO_BANCO, PASTA_BACKUPS, RCLONE_DESTINO } = lido.data;
    return {
      PORTA,
      CAMINHO_BANCO,
      PASTA_BACKUPS,
      RCLONE_DESTINO,
      pluggy: lerPluggy(env),
      google: lerGoogle(env),
      ia: lerIa(env),
      vapid: lerVapid(env),
    };
  }
  const problema = lido.error.issues[0];
  const chave = String(problema?.path[0] ?? '');
  const valor = env[chave];
  if (valor === undefined || valor.trim() === '') throw new Error(`Falta ${chave} no .env.`);
  throw new Error(`O valor de ${chave} no .env não está certo.`);
}
