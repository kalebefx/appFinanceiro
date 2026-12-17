// A tradução das categorias da Pluggy (o `category` da transação, em inglês) para os 8 `codigo` de gasto nossos
// (RNF12; docs/referencias/teste-pluggy.md). Só gasto: as 8 categorias de começo são todas de gasto.
// O que não está aqui fica sem categoria, para a IA. Transferência e pagamento de cartão ficam de fora de
// propósito: são da esteira do cartão (RN10, RN19), não do dia a dia.

export type CodigoCategoria =
  'alimentacao' | 'transporte' | 'casa' | 'saude' | 'estudos' | 'lazer' | 'compras' | 'outro';

export const CATEGORIAS_PLUGGY: Readonly<Record<string, CodigoCategoria>> = {
  Groceries: 'alimentacao',
  'Food and drinks': 'alimentacao',
  'Eating out': 'alimentacao',
  'Food delivery': 'alimentacao',

  Transportation: 'transporte',
  'Taxi and ride-hailing': 'transporte',
  'Public transportation': 'transporte',
  'Car rental': 'transporte',
  Bicycle: 'transporte',
  Automotive: 'transporte',
  'Gas stations': 'transporte',
  Parking: 'transporte',
  'Tolls and in vehicle payment': 'transporte',
  'Vehicle maintenance': 'transporte',

  Housing: 'casa',
  Rent: 'casa',
  Utilities: 'casa',
  Water: 'casa',
  Electricity: 'casa',
  Gas: 'casa',
  Houseware: 'casa',
  Telecommunications: 'casa',
  Internet: 'casa',
  Mobile: 'casa',
  TV: 'casa',

  Healthcare: 'saude',
  Dentist: 'saude',
  Pharmacy: 'saude',
  Optometry: 'saude',
  'Hospital clinics and labs': 'saude',
  'Wellness and fitness': 'saude',
  'Gyms and fitness centers': 'saude',

  Education: 'estudos',
  'Online courses': 'estudos',
  University: 'estudos',
  School: 'estudos',
  Bookstore: 'estudos',

  Leisure: 'lazer',
  Entertainment: 'lazer',
  Tickets: 'lazer',
  'Cinema, theater and concerts': 'lazer',
  Travel: 'lazer',
  Accommodation: 'lazer',
  'Airport and airlines': 'lazer',
  Gaming: 'lazer',
  'Video streaming': 'lazer',
  'Music streaming': 'lazer',

  Shopping: 'compras',
  'Online shopping': 'compras',
  Electronics: 'compras',
  Clothing: 'compras',
  'Kids and toys': 'compras',
  'Pet supplies and vet': 'compras',
  'Office supplies': 'compras',
};

/** O `codigo` nosso para a categoria da Pluggy, ou `null` quando não há tradução. */
export function traduzirCategoriaPluggy(categoria: string | null): CodigoCategoria | null {
  return categoria !== null && Object.hasOwn(CATEGORIAS_PLUGGY, categoria)
    ? CATEGORIAS_PLUGGY[categoria]!
    : null;
}
