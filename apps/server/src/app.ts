import { Hono } from 'hono';

// As rotas entram a partir da tarefa 6 do plano da S01.
export function criarApp(): Hono {
  return new Hono();
}
