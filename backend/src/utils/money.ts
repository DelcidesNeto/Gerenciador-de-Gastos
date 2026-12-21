/** Arredonda half-up para N casas (padrão 2 — reais). */
export function roundMoney(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Folga para erro de ponto flutuante (0,29 * 100 = 28,999...). Bem menor que
 * qualquer fração de centavo que importe, só desfaz o ruído da representação.
 */
const CENT_EPSILON = 1e-6;

/** Reais → centavos inteiros, descartando a fração (trunca). */
export function truncateCents(value: number): number {
  return Math.floor(value * 100 + CENT_EPSILON);
}

/** Reais → centavos inteiros, arredondando meio centavo para cima (half-up). */
export function roundHalfUpCents(value: number): number {
  return Math.floor(value * 100 + 0.5 + CENT_EPSILON);
}

export function assertPositiveAmount(value: number, field = 'amount'): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${field} deve ser um número positivo`);
  }
}
