// Sobe o servidor com o .env já lido: banco, Pluggy, IA, notificação, agendador e a porta. O `index.ts` chama
// com o .env de verdade; o teste de ponta a ponta (test/e2e/servidor.ts, fora do build) chama com o Meu Pluggy
// de mentira no lugar do real.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serve } from '@hono/node-server';
import { criarApp } from './app';
import { criarClienteGoogle } from './auth/google';
import { criarClientePluggy, type ClientePluggy } from './banco/cliente';
import { criarIaDoChat, type IaDoChat } from './chat/conversa';
import { abrirBanco } from './db/abrir';
import type { Env } from './env';
import { LIMITE_PADRAO_PEDIDOS_DIA } from './ia/uso';
import { criarEnviador } from './push/enviar';
import { criarClassificadorGroq } from './revisao/classificador';
import { rodarRevisao } from './revisao/ia-lote';
import { iniciarAgendador } from './rotinas/agendador';

export interface ExtrasDoServidor {
  /** Só o teste de ponta a ponta passa: o Meu Pluggy de mentira no lugar do cliente real. */
  pluggy?: ClientePluggy;
  /** Só o teste de ponta a ponta passa: a IA de mentira do chat no lugar da Groq. */
  iaDoChat?: IaDoChat;
}

export function iniciarServidor(env: Env, extras: ExtrasDoServidor = {}): void {
  mkdirSync(dirname(env.CAMINHO_BANCO), { recursive: true });
  const db = abrirBanco(env.CAMINHO_BANCO, { pastaBackups: env.PASTA_BACKUPS });

  // Sem as chaves da Pluggy, o banco fica desligado: as rotas do banco dizem isso, e o GET /api/v1/estado
  // avisa se já havia um banco ligado (plano da S02, decisão 1).
  const pluggy = extras.pluggy ?? (env.pluggy ? criarClientePluggy(env.pluggy) : null);
  if (!pluggy) console.log('Banco desligado: faltam as chaves da Pluggy no .env.');

  // Depois de cada busca, a revisão do dia (passo 7). Sem a chave da Groq, ela roda sem a IA ("IA pausada").
  const ia = env.ia ? criarClassificadorGroq(env.ia) : null;
  if (!ia) console.log('IA pausada: falta a chave GROQ_API_KEY no .env.');
  const limiteIa = env.ia?.pedidosDia ?? LIMITE_PADRAO_PEDIDOS_DIA;
  const aoTerminarBusca = () => rodarRevisao(db, ia, new Date(), limiteIa);

  // O backup das 3h (RF39) e a conferência do banco de hora em hora (RF66). Uma falha vira aviso no
  // GET /api/v1/estado e não derruba o servidor.
  // Sem as chaves VAPID, não há notificação no celular; o GET /api/v1/estado avisa se há banco ligado.
  const enviar = env.vapid ? criarEnviador(env.vapid) : null;
  if (!enviar) console.log('Notificação desligada: faltam as chaves VAPID no .env.');

  const pararAgendador = iniciarAgendador(db, {
    pastaBackups: env.PASTA_BACKUPS,
    rcloneDestino: env.RCLONE_DESTINO,
    pluggy,
    aoTerminarBusca,
    enviar,
  });

  const google = env.google && {
    cliente: criarClienteGoogle(env.google),
    clientId: env.google.clientId,
    emailDono: env.google.emailDono,
    urlDoApp: env.google.urlDoApp,
  };
  if (!google) console.log('Login com Google desligado: faltam as chaves do Google no .env.');

  const app = criarApp(db, {
    google,
    pluggy,
    aoTerminarBusca,
    chavePublicaPush: env.vapid?.publica ?? null,
    ia: { temChave: ia !== null, limiteDia: limiteIa },
    chat: extras.iaDoChat ?? (env.ia ? criarIaDoChat(env.ia) : null),
    registrar: (linha) => console.log(linha),
  });
  // Só este computador alcança a porta: no servidor quem recebe de fora é o Caddy (com HTTPS); no PC, o Vite.
  const servidor = serve({ fetch: app.fetch, port: env.PORTA, hostname: '127.0.0.1' }, (info) => {
    console.log(`Servidor no ar na porta ${info.port}`);
  });

  // Ao desligar (systemd manda SIGTERM): para o relógio, termina os pedidos e fecha o banco.
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sinal, () => {
      pararAgendador();
      servidor.close(() => {
        db.$client.close();
        process.exit(0);
      });
    });
  }
}
