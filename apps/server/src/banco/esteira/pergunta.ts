// As perguntas e os avisos que a busca deixa para a revisão do dia (modelo de dados, `pergunta`). A chave única
// faz cada uma nascer uma vez só: a mesma chave numa busca seguinte não pergunta de novo.
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { TIPOS_PERGUNTA } from '../../db/schema';
import { executarComando, type Comando } from '../../comandos/executar';

const idOpcional = z.number().int().positive().optional();

const esquema = z.object({
  tipo: z.enum(TIPOS_PERGUNTA),
  texto: z.string().min(1),
  opcoes: z.array(z.string().min(1)).min(1),
  chave: z.string().min(1),
  lancamento_id: idOpcional,
  conta_fixa_id: idOpcional,
  entrada_id: idOpcional,
  mes: z.string().optional(),
});

export type NovaPergunta = z.infer<typeof esquema>;

const comandoCriarPergunta: Comando<NovaPergunta, null> = {
  nome: 'criar_pergunta',
  esquema,
  executar(reg, { opcoes, ...pergunta }) {
    reg.inserir('pergunta', { ...pergunta, opcoes_json: JSON.stringify(opcoes), criada_por: 'busca' });
    return { descricao: pergunta.texto, resultado: null };
  },
};

/** Cria a pergunta, se ainda não existe uma com a mesma chave. */
export function perguntarUmaVez(db: Banco, pergunta: NovaPergunta, execucaoId: number): void {
  if (db.$client.prepare('SELECT 1 FROM pergunta WHERE chave = ?').get(pergunta.chave)) return;
  executarComando(db, comandoCriarPergunta, pergunta, {
    chave: `busca:${execucaoId}:pergunta:${pergunta.chave}`,
    quem: 'busca',
  });
}
