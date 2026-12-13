// Senha do app (docs/seguranca-e-operacao.md, bloco 1, item 1): pelo menos 12 caracteres,
// guardada só como hash Argon2id. Custos: os padrões da biblioteca (19 MiB, 2 passadas, 1 thread),
// que são os recomendados pela OWASP.
import { hash, verify, type Algorithm } from '@node-rs/argon2';
import { ErroApi } from '../erros';

export const TAMANHO_MINIMO_SENHA = 12;

// `Algorithm` é um const enum, que o `isolatedModules` não deixa usar pelo nome. 2 = Argon2id.
const ARGON2ID = 2 as Algorithm;

export async function gerarHashSenha(senha: string): Promise<string> {
  if ([...senha].length < TAMANHO_MINIMO_SENHA) {
    throw new ErroApi(
      'VALIDACAO',
      `A senha precisa de pelo menos ${TAMANHO_MINIMO_SENHA} caracteres. Vale uma frase.`,
      {
        senha: `pelo menos ${TAMANHO_MINIMO_SENHA} caracteres`,
      },
    );
  }
  return hash(senha, { algorithm: ARGON2ID });
}

/** Confere a senha. Um hash estragado no banco não vira "senha errada": o erro sobe e aparece como erro interno. */
export function conferirSenha(hashGuardado: string, senha: string): Promise<boolean> {
  return verify(hashGuardado, senha);
}
