// Salvar pela tela quando algo dá errado: a chave que evita gravar em dobro, o foco no campo e o aviso com Desfazer.
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { useComando } from './comando';
import { Aviso } from './componentes/Aviso';
import { Campo, Formulario, lerValor, texto } from './componentes/Formulario';
import { criarCliente } from './consultas';
import { erro, instalarApiFalsa, type Rota } from './teste/api-falsa';

function Gasto() {
  const comando = useComando(['mes']);
  function enviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    if (!texto(form, 'descricao')) campos.descricao = 'Diga o que foi.';
    const valor = lerValor(texto(form, 'valor'), campos);
    if (Object.keys(campos).length > 0) return comando.recusar(campos);
    void comando.executar('POST', '/api/v1/lancamentos', { valor_centavos: valor });
  }
  return (
    <Formulario comando={comando} botao="Anotar" aoEnviar={enviar}>
      <Campo rotulo="Nome" nome="descricao" comando={comando}>
        <input name="descricao" defaultValue="Mercado" />
      </Campo>
      <Campo rotulo="Valor" nome="valor_centavos" comando={comando}>
        <input name="valor" />
      </Campo>
    </Formulario>
  );
}

function abrir(resposta: Rota) {
  const api = instalarApiFalsa({ 'POST /api/v1/lancamentos': resposta });
  render(
    <QueryClientProvider client={criarCliente()}>
      <Gasto />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '30' } });
  return api.chamadas;
}
const anotar = () => fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));
const chaves = (chamadas: { cabecalhos: Headers }[]) =>
  chamadas.map((c) => c.cabecalhos.get('Chave-Comando'));

test('RN28 depois de um 502, que pode ter gravado, o mesmo pedido leva a mesma chave', async () => {
  const chamadas = abrir({ status: 502 });
  anotar();
  await screen.findByRole('alert');
  anotar();
  await waitFor(() => expect(chamadas).toHaveLength(2));
  expect(new Set(chaves(chamadas)).size).toBe(1);
});

test('RN28 depois de um pedido recusado, tentar de novo é outro comando', async () => {
  const chamadas = abrir({ status: 409, corpo: erro('CONFLITO', 'Não dá mais.') });
  anotar();
  await screen.findByRole('alert');
  anotar();
  await waitFor(() => expect(chamadas).toHaveLength(2));
  expect(new Set(chaves(chamadas)).size).toBe(2);
});

test('o formulário recusado leva o foco ao primeiro campo com problema', () => {
  abrir({ status: 201, corpo: { operacao_id: 1 } });
  fireEvent.change(screen.getByLabelText('Valor'), { target: { value: 'trinta' } });
  anotar();
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /^Valor/ }));
});

test('RNF05 o aviso espera enquanto o foco está no Desfazer', () => {
  vi.useFakeTimers();
  try {
    const aoMudar = vi.fn();
    render(
      <QueryClientProvider client={criarCliente()}>
        <Aviso aviso={{ texto: 'Gasto anotado', operacaoId: 7 }} aoMudar={aoMudar} />
      </QueryClientProvider>,
    );
    const desfazer = screen.getByRole('button', { name: 'Desfazer' });
    act(() => desfazer.focus());
    act(() => vi.advanceTimersByTime(60_000));
    expect(aoMudar).not.toHaveBeenCalled();
    act(() => desfazer.blur());
    act(() => vi.advanceTimersByTime(10_000));
    expect(aoMudar).toHaveBeenCalledWith(null);
  } finally {
    vi.useRealTimers();
  }
});

test('a sessão que acaba no meio do formulário não joga fora o que foi digitado', async () => {
  const chamadas = abrir({
    status: 401,
    corpo: erro('NAO_AUTENTICADO', 'Sua sessão acabou. Entre de novo.'),
  });
  anotar();

  const entrar = await screen.findByRole('link', { name: 'Entrar em outra aba' });
  expect(entrar.getAttribute('href')).toBe('/api/v1/sessao/google');
  expect(screen.getByLabelText('Valor')).toHaveProperty('value', '30');
  expect(chamadas.some((c) => c.caminho === '/api/v1/sessao')).toBe(false);
});
