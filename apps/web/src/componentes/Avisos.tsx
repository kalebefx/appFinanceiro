// Os avisos do GET /estado no topo (RF44, RNF11; docs/seguranca-e-operacao.md, bloco 4): cada um com a
// mensagem pronta do servidor. Nunca falhar calado: se nem o estado chega, isso também aparece.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { mensagemDe } from '../consultas';
import { useEstado } from '../leituras';

export function Avisos() {
  const estado = useEstado();
  if (estado.isError && !estado.data) {
    return (
      <ul className="avisos" aria-label="Avisos">
        <li>{mensagemDe(estado.error)}</li>
      </ul>
    );
  }
  const avisos = estado.data?.avisos ?? [];
  if (avisos.length === 0) return null;
  return (
    <ul className="avisos" aria-label="Avisos">
      {avisos.map((a) => (
        <li key={`${a.tipo}-${a.mensagem}`}>{a.mensagem}</li>
      ))}
    </ul>
  );
}

/**
 * Quando uma busca termina (o estado sai de "rodando"), o que ela trouxe aparece: o banco, a revisão, o mês e
 * os lançamentos são buscados de novo.
 */
export function useFimDaBusca(): void {
  const cliente = useQueryClient();
  const estado = useEstado();
  const resultado = estado.data?.ultima_busca?.resultado;
  const antes = useRef(resultado);
  useEffect(() => {
    if (antes.current === 'rodando' && resultado !== 'rodando') {
      for (const raiz of ['banco', 'revisao', 'mes', 'lancamentos']) {
        void cliente.invalidateQueries({ queryKey: [raiz] });
      }
    }
    antes.current = resultado;
  }, [resultado, cliente]);
}
