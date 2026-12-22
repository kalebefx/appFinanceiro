// "Conta", no fim de Ajustes (RNF13; docs/api.md, bloco 2): sair deste aparelho ou de todos. A sessão é estado do
// aparelho, não dado da pessoa: não passa pelo `useComando` nem tem Desfazer, por isso a de todos confirma antes.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErroDaApi, pedir } from '../api';
import { apagarDoAparelho, mensagemDe } from '../consultas';
import { apagarRascunhos } from '../rascunho';
import { Folha, useCamada } from './Folha';
import { ICONE, Icone } from './Icone';
import { useConectado } from './SemConexao';

const SAIR = '/api/v1/sessao';
const SAIR_DE_TODOS = '/api/v1/sessoes';

function useSair() {
  const cliente = useQueryClient();
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function sair(caminho: typeof SAIR | typeof SAIR_DE_TODOS) {
    setSaindo(true);
    setErro(null);
    try {
      await pedir('DELETE', caminho);
    } catch (e) {
      // Sessão que já tinha acabado: é o que a pessoa queria, segue para o Entrar.
      if (!(e instanceof ErroDaApi && e.codigo === 'NAO_AUTENTICADO')) {
        setErro(mensagemDe(e));
        setSaindo(false);
        return;
      }
    }
    apagarRascunhos();
    // O guardado sai antes de perguntar a sessão de novo: com a rede caindo aqui, os dados já foram.
    apagarDoAparelho(cliente);
    await cliente.resetQueries({ queryKey: ['sessao'] });
    apagarDoAparelho(cliente);
  }

  return { sair, saindo, erro };
}

export function Conta() {
  const { sair, saindo, erro } = useSair();
  const conectado = useConectado();
  const confirmar = useCamada<true>();

  return (
    <>
      <h2>Conta</h2>
      <div className="card menu">
        <button
          type="button"
          className="linha-m"
          disabled={saindo || !conectado}
          onClick={() => void sair(SAIR)}
        >
          <span className="ico">
            <Icone d={ICONE.sair} />
          </span>
          <span className="t">Sair</span>
        </button>
        <button
          type="button"
          className="linha-m"
          disabled={saindo || !conectado}
          onClick={() => confirmar.abrir(true)}
        >
          <span className="ico">
            <Icone d={ICONE.pessoa} />
          </span>
          <span className="t">Sair de todos os aparelhos</span>
          <Icone d={ICONE.seta} tamanho={16} />
        </button>
      </div>
      {erro && !confirmar.aberta && (
        <p className="erro nota" role="alert">
          {erro}
        </p>
      )}
      {confirmar.aberta && (
        <Folha rotulo="Sair de todos os aparelhos" aoFechar={confirmar.fechar}>
          <h3>Sair de todos os aparelhos?</h3>
          <p className="sub">
            Cada um, inclusive este, vai precisar entrar de novo com o Google, e as notificações param até lá.
            Seus dados continuam no servidor.
          </p>
          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <button
            type="button"
            className="btn"
            disabled={saindo || !conectado}
            aria-busy={saindo}
            onClick={() => void sair(SAIR_DE_TODOS)}
          >
            Sair de todos
          </button>
          <button type="button" className="btn link" onClick={confirmar.fechar}>
            Ficar
          </button>
        </Folha>
      )}
    </>
  );
}
