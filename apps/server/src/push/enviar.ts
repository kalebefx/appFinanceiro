// Web Push (RF27, RF46): a única porta para o serviço de push do navegador. Nos testes entra um Enviador falso.
// O web-push 4 é só ESM, sem export padrão: importar pelos nomes.
import { sendNotification, WebPushError, type PushSubscription } from 'web-push';

export interface ConteudoPush {
  titulo: string;
  corpo: string;
  /** Onde o app abre ao tocar na notificação. */
  url: string;
}

/** `'sumiu'`: o serviço de push respondeu 404 ou 410, e a assinatura daquele aparelho não vale mais. */
export type Enviador = (assinatura: object, conteudo: ConteudoPush) => Promise<'ok' | 'sumiu'>;

export interface ChavesVapid {
  publica: string;
  privada: string;
  /** `mailto:` ou `https:` de quem responde pelo servidor, como o protocolo pede. */
  contato: string;
}

export function criarEnviador(chaves: ChavesVapid): Enviador {
  const opcoes = {
    vapidDetails: { subject: chaves.contato, publicKey: chaves.publica, privateKey: chaves.privada },
    // Notificação de um dia: se o celular ficar desligado mais que isso, ela já não vale.
    TTL: 24 * 60 * 60,
  };
  return async (assinatura, conteudo) => {
    try {
      await sendNotification(assinatura as PushSubscription, JSON.stringify(conteudo), opcoes);
      return 'ok';
    } catch (erro) {
      if (erro instanceof WebPushError && (erro.statusCode === 404 || erro.statusCode === 410)) {
        return 'sumiu';
      }
      // Só o código vai para a mensagem (que vai para a execução e o log): a resposta do serviço pode trazer
      // o endereço do aparelho. O erro original fica só na `cause`, na memória.
      const codigo = erro instanceof WebPushError ? erro.statusCode : 'sem resposta';
      throw new Error(`O serviço de push recusou a notificação (${codigo}).`, { cause: erro });
    }
  };
}
