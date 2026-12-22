// O chat (docs/api.md, bloco 7; RF26, RF29): mandar uma mensagem, com a resposta em fluxo (SSE), e o histórico.
import { Hono } from 'hono';
import { streamSSE, type SSEStreamingApi } from 'hono/streaming';
import { z } from 'zod';
import { corpoDaMensagem, listarMensagens, responderMensagem, type IaDoChat } from '../chat/conversa';
import type { Emitir } from '../chat/eventos';
import type { Banco } from '../db/abrir';
import { lerChave, lerConsulta, lerCorpo } from './corpo';

const filtro = z.object({
  antes: z.coerce.number({ error: 'cursor inválido' }).int().positive('cursor inválido').optional(),
});

export function rotasMensagens(db: Banco, relogio: () => Date, ia: IaDoChat | null, limiteDia: number): Hono {
  const rotas = new Hono();

  rotas.get('/', (c) => c.json(listarMensagens(db, lerConsulta(c, filtro).antes)));

  rotas.post('/', async (c) => {
    const chave = lerChave(c);
    const { texto } = await lerCorpo(c, corpoDaMensagem);

    // Cada evento entra numa fila, e a resposta não espera a rede: um celular lento ou que sumiu não segura a IA.
    let abrir: (fluxo: SSEStreamingApi) => void = () => undefined;
    let fila = new Promise<SSEStreamingApi>((r) => (abrir = r));
    const emitir: Emitir = async (evento) => {
      fila = fila.then(async (fluxo) => {
        try {
          await fluxo.writeSSE({ event: evento.tipo, data: JSON.stringify(evento) });
        } catch {
          // A conexão acabou: a fila anda mesmo assim, e a resposta inteira fica no histórico.
        }
        return fluxo;
      });
    };
    // Chave repetida em andamento ou com outro texto: o erro sai aqui, em JSON, antes de abrir o fluxo.
    const resposta = responderMensagem(db, ia, { limiteDia }, { texto, chave }, relogio(), emitir);
    return streamSSE(c, async (fluxo) => {
      abrir(fluxo);
      await resposta;
      await fila;
    });
  });

  return rotas;
}
