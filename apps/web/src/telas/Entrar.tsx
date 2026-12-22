// Entrar (RNF13; docs/api.md, bloco 2): só com o Google, sem senha. O botão é um link comum, nunca um `fetch`:
// quem vai ao Google e volta é a página inteira. O servidor devolve um cookie que o JavaScript não lê e, quando
// não dá certo, `/?entrar=<motivo>`, que aqui vira a mensagem.
import { useEffect, useState } from 'react';
import { Logo } from '../componentes/Logo';
import { SemConexao, useConectado } from '../componentes/SemConexao';

const FALHOU = 'Não deu para confirmar com o Google. Tente de novo.';

const MENSAGENS: Record<string, string> = {
  recusado: 'Essa conta Google não é a do dono deste servidor. Entre com a outra conta.',
  cancelado: 'A entrada foi cancelada. Toque no botão para tentar de novo.',
  falhou: FALHOU,
  desligado:
    'A entrada com o Google ainda não está ligada neste servidor. O passo a passo está em infra/LEIA-ME.md, passo 9.',
};

function mensagemDaVolta(): string | null {
  const motivo = new URLSearchParams(window.location.search).get('entrar');
  if (motivo === null) return null;
  // Um motivo que esta versão da tela não conhece também aparece: nunca falhar calado.
  return Object.hasOwn(MENSAGENS, motivo) ? (MENSAGENS[motivo] ?? FALHOU) : FALHOU;
}

export function Entrar() {
  const conectado = useConectado();
  const [mensagem] = useState(mensagemDaVolta);

  // Lido uma vez, o motivo sai do endereço: recarregar a página não repete a mensagem de uma tentativa antiga.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('entrar')) return;
    url.searchParams.delete('entrar');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);

  return (
    <main className="app entrar">
      <SemConexao texto="Sem conexão. Entre quando a internet voltar." />
      <Logo />
      <p className="slogan">
        <span className="etq">Isso cabe?</span> A resposta sai da sua sobra, mês a mês.
      </p>
      <div className="entrar-fim">
        <div>
          <h1>Entrar</h1>
          <p className="sub">No seu servidor, com a sua conta Google. Este aparelho fica conectado.</p>
        </div>
        {mensagem && (
          <p className="erro" role="alert">
            {mensagem}
          </p>
        )}
        {conectado ? (
          <a className="btn" href="/api/v1/sessao/google">
            Entrar com Google
          </a>
        ) : (
          <button type="button" className="btn" disabled>
            Entrar com Google
          </button>
        )}
        <p className="fraco">O app só vê o seu e-mail. A senha do Google nunca passa por aqui.</p>
      </div>
    </main>
  );
}
