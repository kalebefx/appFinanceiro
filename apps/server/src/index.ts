import { serve } from '@hono/node-server';
import { criarApp } from './app';

// A leitura e a validação do .env entram na tarefa 6 do plano da S01.
const porta = Number(process.env.PORTA ?? 3000);

serve({ fetch: criarApp().fetch, port: porta }, (info) => {
  console.log(`Servidor no ar em http://localhost:${info.port}`);
});
