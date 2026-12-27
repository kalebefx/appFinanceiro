// O selo do estado: a situação do mês e se o desejo cabe. Verde, âmbar só no apertado e cinza (nunca vermelho).
import type { RespostaCabe, Situacao } from '@appfinanceiro/core';

export const SELO_DO_MES: Record<Situacao, { classe: string; texto: string }> = {
  cabe: { classe: 'selo', texto: 'cabe' },
  apertado: { classe: 'selo warn', texto: 'apertado' },
  negativo: { classe: 'selo bad', texto: 'ajustar' },
};

const SELO_DO_CABE: Record<RespostaCabe, { classe: string; texto: string }> = {
  cabe: SELO_DO_MES.cabe,
  apertado: SELO_DO_MES.apertado,
  cabe_com_guardado: { classe: 'selo', texto: 'com o Guardado' },
  nao_cabe: { classe: 'selo bad', texto: 'não cabe' },
};

export function SeloDoMes({ situacao }: { situacao: Situacao }) {
  const { classe, texto } = SELO_DO_MES[situacao];
  return <span className={classe}>{texto}</span>;
}

export function SeloDoCabe({ resposta }: { resposta: RespostaCabe }) {
  const { classe, texto } = SELO_DO_CABE[resposta];
  return <span className={classe}>{texto}</span>;
}
