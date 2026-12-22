// Chat (RF12, RF26, RF29, RF56, RF62). Por enquanto mostra só a revisão do dia.
import { Revisao } from './Revisao';

export function Chat({ aoVerOAno }: { aoVerOAno: () => void; aoNovo: () => void }) {
  return <Revisao aoVerOAno={aoVerOAno} />;
}
