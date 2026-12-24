// A forma de pagamento e o cartão, nos formulários que pagam um desejo ou uma parcela de dívida.
import type { Comando } from '../comando';
import { Campo } from '../componentes/Formulario';
import { mensagemDe } from '../consultas';
import type { FormaPagamento } from '../desejos-e-dividas';
import { useCartoes } from '../leituras';

const FORMAS: [FormaPagamento, string][] = [
  ['pix', 'Pix'],
  ['debito', 'Débito'],
  ['cartao', 'Cartão'],
  ['dinheiro', 'Dinheiro'],
  ['outro', 'Outro'],
];

export function CampoForma({
  comando,
  forma,
  aoMudar,
}: {
  comando: Comando;
  forma: FormaPagamento;
  aoMudar: (forma: FormaPagamento) => void;
}) {
  return (
    <Campo rotulo="Forma de pagamento" nome="forma_pagamento" comando={comando}>
      <select
        name="forma_pagamento"
        value={forma}
        onChange={(e) => aoMudar(e.target.value as FormaPagamento)}
      >
        {FORMAS.map(([valor, rotulo]) => (
          <option key={valor} value={valor}>
            {rotulo}
          </option>
        ))}
      </select>
    </Campo>
  );
}

export function CampoCartao({ comando }: { comando: Comando }) {
  const cartoes = useCartoes();
  return (
    <>
      <Campo rotulo="Cartão" nome="cartao_id" comando={comando}>
        <select name="cartao_id" defaultValue="" disabled={cartoes.isPending}>
          <option value="">{cartoes.isPending ? 'Carregando…' : 'Escolha o cartão'}</option>
          {(cartoes.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.apelido}
            </option>
          ))}
        </select>
      </Campo>
      {cartoes.isError && <p className="erro">{mensagemDe(cartoes.error)}</p>}
      {cartoes.isSuccess && cartoes.data.length === 0 && (
        <p className="erro">Nenhum cartão cadastrado. Cadastre em Ajustes, Cartões.</p>
      )}
    </>
  );
}
