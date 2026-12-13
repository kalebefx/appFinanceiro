// Entrar com a senha (RNF13, docs/api.md bloco 2). O servidor devolve um cookie que o JavaScript não lê.
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { SemConexao, useConectado } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';

/** Um nome curto para a sessão deste aparelho ("Android", "iPhone", "Windows"). */
function nomeDoAparelho(agente: string): string {
  const conhecidos: [RegExp, string][] = [
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Macintosh|Mac OS X/, 'Mac'],
    [/Linux/, 'Linux'],
  ];
  return conhecidos.find(([padrao]) => padrao.test(agente))?.[1] ?? 'Navegador';
}

export function Entrar() {
  const cliente = useQueryClient();
  const conectado = useConectado();
  const [senha, setSenha] = useState('');
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [entrando, setEntrando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (!senha) return setErro('Digite a senha.');
    setErro(null);
    setEntrando(true);
    try {
      await pedir('POST', '/api/v1/sessao', { senha, aparelho: nomeDoAparelho(navigator.userAgent) });
      await cliente.invalidateQueries({ queryKey: ['sessao'] });
      // Se a sessão abriu, o App troca de tela. Se ainda está fechada, o navegador recusou o cookie
      // (ex.: endereço sem https na rede local): dizer isso em vez de ficar parado.
      if (cliente.getQueryState(['sessao'])?.status === 'error') {
        setErro(
          'A senha está certa, mas o navegador não guardou a sessão. Abra o app pelo endereço com https.',
        );
      }
    } catch (falha) {
      setErro(mensagemDe(falha));
    } finally {
      setEntrando(false);
    }
  }

  return (
    <main className="app entrar">
      <SemConexao texto="Sem conexão. Entre quando a internet voltar." />
      <div className="marca">
        <svg
          width="30"
          height="30"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="m3.5 8 8.5 6 8.5-6" />
        </svg>
        appFinanceiro
      </div>
      <div>
        <h1>Entrar</h1>
        <p className="sub">No seu servidor. Você digita a senha uma vez e este aparelho fica conectado.</p>
      </div>
      <form className="form" noValidate onSubmit={entrar}>
        <div className="campo">
          <label htmlFor="senha">Senha</label>
          <span className="com-botao">
            <input
              id="senha"
              type={ver ? 'text' : 'password'}
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <button type="button" className="link" onClick={() => setVer(!ver)} aria-pressed={ver}>
              {ver ? 'Esconder' : 'Ver'}
            </button>
          </span>
        </div>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="btn" disabled={entrando || !conectado} aria-busy={entrando}>
          Entrar
        </button>
      </form>
      <p className="fraco rodape">
        Depois de 5 senhas erradas, o servidor espera 15 minutos antes de deixar tentar de novo.
      </p>
    </main>
  );
}
