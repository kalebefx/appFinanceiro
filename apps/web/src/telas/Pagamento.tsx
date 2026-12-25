// A forma de pagamento e o cartão, nos formulários que pagam um desejo ou uma parcela, e o da própria parcela: da
// dívida (RF20), do carnê (RN09) ou de quem deve à pessoa (RF53).
import { hojeEmSaoPaulo, type Parcela } from '@appfinanceiro/core';
import { useState } from 'react';
import type { Comando } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Campo, Formulario, lerValor, texto } from '../componentes/Formulario';
import { mensagemDe } from '../consultas';
import { useBaixaDeParcela, type FormaPagamento, type TipoDeParcela } from '../desejos-e-dividas';
import { mesPorExtenso } from '../formatar';
import { useCartoes } from '../leituras';
import { noCampo } from './edicao';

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

export const nomeDaParcela = (p: Parcela) => `${p.numero}ª · ${mesPorExtenso(p.mes)}`;

/** A que ligar o que já veio do banco, em Lançamentos. */
const LIGAR_A: Record<TipoDeParcela, string> = {
  divida: 'à dívida',
  compra_parcelada: 'ao carnê',
  valor_a_receber: 'a quem te deve',
};

/** "Paguei" ou "Recebi esta parcela": cria o lançamento já ligado. O que veio do banco se liga em Lançamentos. */
export function FormDaParcela({
  tipo,
  plano,
  abertas,
  aoFechar,
}: {
  tipo: TipoDeParcela;
  plano: { id: number; descricao: string };
  /** As que faltam, com o valor que falta em cada uma. */
  abertas: Parcela[];
  aoFechar: () => void;
}) {
  const comando = useBaixaDeParcela(tipo);
  const avisar = useAvisar();
  const [numero, setNumero] = useState(abertas[0]?.numero ?? 1);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const parcela = abertas.find((p) => p.numero === numero);
  const recebe = tipo === 'valor_a_receber';
  const noCartao = !recebe && forma === 'cartao';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const valor = lerValor(texto(form, 'valor'), campos);
    const data = texto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const cartao = noCartao ? Number(texto(form, 'cartao_id')) : 0;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);

    const r = await comando.pagarParcela(plano.id, {
      numero_parcela: numero,
      data,
      valor_centavos: valor,
      ...(recebe ? {} : { forma_pagamento: forma }),
      ...(cartao ? { cartao_id: cartao } : {}),
    });
    if (!r) return;
    aoFechar();
    avisar({
      texto: `${plano.descricao}: ${numero}ª parcela ${recebe ? 'recebida' : 'paga'}`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Formulario
      comando={comando}
      botao={recebe ? 'Marcar como recebida' : 'Marcar como paga'}
      aoEnviar={(f) => void aoEnviar(f)}
    >
      <Campo rotulo="Parcela" nome="numero_parcela" comando={comando}>
        <select value={numero} onChange={(e) => setNumero(Number(e.target.value))}>
          {abertas.map((p) => (
            <option key={p.numero} value={p.numero}>
              {nomeDaParcela(p)}
            </option>
          ))}
        </select>
      </Campo>
      <div className="duas">
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          {/* Trocar de parcela recomeça o campo com o valor dela. */}
          <input
            key={numero}
            name="valor"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={parcela && noCampo(parcela.valor_centavos)}
          />
        </Campo>
        <Campo rotulo="Data" nome="data" comando={comando}>
          <input name="data" type="date" defaultValue={hojeEmSaoPaulo(new Date())} />
        </Campo>
      </div>
      {!recebe && <CampoForma comando={comando} forma={forma} aoMudar={setForma} />}
      {noCartao && <CampoCartao comando={comando} />}
      {recebe && <p className="fraco">Veio só uma parte? Anote o que entrou: o resto continua a receber.</p>}
      <p className="fraco">
        Já veio do banco? Em Lançamentos, toque nele e ligue {LIGAR_A[tipo]}, para não contar duas vezes.
      </p>
    </Formulario>
  );
}
