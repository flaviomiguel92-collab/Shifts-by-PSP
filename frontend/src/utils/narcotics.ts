export interface DrugDefinition {
  id: string;
  name: string;
  formula: string;
  assumption: string;
  source: string;
  reference: boolean;
}
export const DRUG_SOURCE = 'Portaria n.º 94/96, de 26 de março — mapa anexo';
export const DRUG_SOURCE_URL = 'https://files.dre.pt/1s/1996/03/073b00/06110613.pdf';
export const DEFAULT_DRUGS: DrugDefinition[] = [
  { id: 'heroin', name: 'Heroína', formula: 'g / 0.1', assumption: 'Princípio ativo; só peso: estimativa a 100% de pureza.', source: DRUG_SOURCE, reference: true },
  { id: 'cocaine', name: 'Cocaína em cloridrato', formula: 'g / 0.2', assumption: 'Princípio ativo; só peso: estimativa a 100% de pureza.', source: DRUG_SOURCE, reference: true },
  { id: 'resin', name: 'Canábis em resina / haxixe', formula: 'g / 0.5', assumption: 'Estimativa para produto com 10% de THC.', source: DRUG_SOURCE, reference: true },
  { id: 'herbal', name: 'Canábis em folhas / liamba', formula: 'g / 2.5', assumption: 'Estimativa para produto com 2% de THC.', source: DRUG_SOURCE, reference: true },
  { id: 'oil', name: 'Canábis em óleo', formula: 'g / 0.25', assumption: 'Estimativa para produto com 20% de THC.', source: DRUG_SOURCE, reference: true },
  { id: 'mdma', name: 'MDMA / ecstasy', formula: 'g / 0.1', assumption: 'Princípio ativo; só peso: estimativa a 100% de pureza.', source: DRUG_SOURCE, reference: true },
  { id: 'amphetamine', name: 'Anfetamina', formula: 'g / 0.1', assumption: 'Princípio ativo; só peso: estimativa a 100% de pureza.', source: DRUG_SOURCE, reference: true },
];

// Exact rational arithmetic avoids misclassifying 10 because of binary float
// rounding. Formula grammar is deliberately small: g, decimals, + - * / ( ).
export interface Fraction { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => b ? gcd(b, a % b) : a < 0n ? -a : a;
function fraction(n: bigint, d = 1n): Fraction {
  if (!d) throw new Error('A fórmula divide por zero.');
  const divisor = gcd(n, d);
  return { n: n / divisor * (d < 0n ? -1n : 1n), d: d / divisor * (d < 0n ? -1n : 1n) };
}
export function decimal(value: string): Fraction {
  const clean = value.trim().replace(',', '.');
  if (!/^(?:\d{1,8}(?:\.\d{0,8})?|\.\d{1,8})$/.test(clean)) throw new Error('Introduza um número positivo, com até 8 casas decimais.');
  const [integer, digits = ''] = clean.split('.');
  return fraction(BigInt((integer || '0') + digits), 10n ** BigInt(digits.length));
}
export const add = (a: Fraction, b: Fraction): Fraction => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
export function calculateFormula(formula: string, grams: string): Fraction {
  const weight = decimal(grams.trim() || '0');
  const clean = formula.toLowerCase().replace(/gramas/g, 'g').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  if (!clean || clean.length > 120) throw new Error('A fórmula deve ter entre 1 e 120 caracteres.');
  const tokens = clean.match(/g|\d+(?:\.\d*)?|\.\d+|[+\-*/()]/g) || [];
  if (tokens.join('') !== clean || tokens.length > 60) throw new Error('Use apenas g, números, +, −, *, / e parênteses.');
  let index = 0;
  function primary(depth: number): Fraction {
    if (depth > 12) throw new Error('A fórmula tem demasiados parênteses.');
    const token = tokens[index++];
    if (token === '(') {
      const result = expression(depth + 1);
      if (tokens[index++] !== ')') throw new Error('Verifique os parênteses da fórmula.');
      return result;
    }
    if (token === '-') { const result = primary(depth + 1); return { ...result, n: -result.n }; }
    if (token === 'g') return weight;
    if (!token || !/^[\d.]/.test(token)) throw new Error('Fórmula incompleta.');
    return decimal(token);
  }
  function term(depth: number): Fraction {
    let value = primary(depth);
    while (tokens[index] === '*' || tokens[index] === '/') {
      const op = tokens[index++]; const next = primary(depth);
      value = op === '*' ? fraction(value.n * next.n, value.d * next.d) : fraction(value.n * next.d, value.d * next.n);
    }
    return value;
  }
  function expression(depth: number): Fraction {
    let value = term(depth);
    while (tokens[index] === '+' || tokens[index] === '-') {
      const op = tokens[index++]; const next = term(depth);
      value = add(value, op === '+' ? next : { ...next, n: -next.n });
    }
    return value;
  }
  const result = expression(0);
  if (index !== tokens.length) throw new Error('Verifique a fórmula.');
  if (result.n < 0n) throw new Error('A fórmula não pode produzir dias negativos.');
  return result;
}
export function validateDrug(drug: DrugDefinition): void {
  if (!drug.id || !drug.name.trim() || drug.name.length > 80) throw new Error('Indique o nome da substância (até 80 caracteres).');
  if (drug.assumption.length > 300 || drug.source.length > 500) throw new Error('A descrição ou fonte é demasiado longa.');
  if (calculateFormula(drug.formula, '0').n !== 0n || calculateFormula(drug.formula, '1').n <= 0n) {
    throw new Error('A fórmula deve dar zero para 0 g e um valor positivo para 1 g.');
  }
}
export function formatDays(value: Fraction): string {
  const scaled = value.n * 100000000n / value.d;
  const integer = scaled / 100000000n;
  const decimals = (scaled % 100000000n).toString().padStart(8, '0').replace(/0+$/, '');
  const text = integer.toString() + (decimals ? ',' + decimals : '');
  if (text === '10' && value.n !== 10n * value.d) return value.n > 10n * value.d ? '> 10' : '< 10';
  if (text === '0' && value.n > 0n) return '< 0,00000001';
  return text;
}
export function calculateTotal(drugs: DrugDefinition[], weights: Record<string, string>) {
  let total = fraction(0n); let hasWeight = false;
  const rows = drugs.map((drug) => {
    try {
      const weight = weights[drug.id] || '0';
      const amount = decimal(weight.trim() || '0');
      if (amount.n > 0n) hasWeight = true;
      const days = calculateFormula(drug.formula, weight);
      total = add(total, days);
      return { drug, days, error: null };
    } catch (error) { return { drug, days: null, error: error instanceof Error ? error.message : 'Valor inválido.' }; }
  });
  const invalid = rows.some((row) => row.error);
  return { rows, total, status: invalid || !hasWeight ? null : total.n > 10n * total.d ? 'Tráfico' : 'Consumo' };
}
