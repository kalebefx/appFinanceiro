// O esquema de cada ferramenta como vai para o modelo. O JSON que o Zod gera repete limites e `anyOf` com `null` em
// todo campo, e as ferramentas vão em todo pedido: enxuto, ele gasta perto da metade, e a Groq limita os tokens por
// minuto. Quem valida de verdade é o Zod do servidor, com a mensagem escrita para corrigir.
import { jsonSchema, type FlexibleSchema, type JSONSchema7 } from 'ai';
import { z } from 'zod';

const NO_ZOD = new Set([
  '$schema',
  'additionalProperties',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'pattern',
  'format',
]);

type No = Record<string, unknown>;

/** `anyOf: [{ type: 'integer' }, { type: 'null' }]` vira `type: ['integer', 'null']`, e os limites saem. */
function enxugar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(enxugar);
  if (valor === null || typeof valor !== 'object') return valor;
  const { anyOf, properties, ...resto } = valor as { anyOf?: No[]; properties?: No } & No;
  const no: No = Object.fromEntries(
    Object.entries(resto)
      .filter(([k]) => !NO_ZOD.has(k))
      .map(([k, v]) => [k, enxugar(v)]),
  );
  // Os nomes dos campos não são palavras do esquema: nenhum deles sai daqui.
  if (properties) {
    no['properties'] = Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, enxugar(v)]));
  }
  const [opcao, nulo, ...mais] = anyOf ?? [];
  if (opcao && nulo?.['type'] === 'null' && mais.length === 0) {
    const { type, enum: valores, ...outros } = enxugar(opcao) as { type?: unknown; enum?: unknown[] } & No;
    return {
      ...no,
      ...outros,
      type: [type, 'null'],
      ...(valores ? { enum: [...valores, null] } : {}),
    };
  }
  return anyOf ? { ...no, anyOf: anyOf.map(enxugar) } : no;
}

export function esquemaEnxuto(esquema: z.ZodType): FlexibleSchema<unknown> {
  return jsonSchema(enxugar(z.toJSONSchema(esquema, { target: 'draft-7', io: 'input' })) as JSONSchema7, {
    validate: (valor) => {
      const lido = esquema.safeParse(valor);
      return lido.success ? { success: true, value: lido.data } : { success: false, error: lido.error };
    },
  });
}
