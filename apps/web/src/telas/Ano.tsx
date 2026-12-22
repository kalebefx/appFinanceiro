// Seu ano (RF21–RF25). Por enquanto mostra só o mês atual.
import { Mes } from './Mes';

export function Ano({ aoNovo }: { aoNovo: () => void }) {
  return <Mes aoNovo={aoNovo} />;
}
