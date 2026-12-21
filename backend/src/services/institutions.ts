import { roundHalfUpCents, truncateCents } from '../utils/money';

/**
 * Regras de cada instituição financeira.
 *
 * A capitalização é igual em todas: CDI diário composto sobre o saldo acumulado,
 * mesma contagem de dias (ver `accumulateFactor`) e mesmas tabelas de IOF e IR.
 * O que muda de um banco para outro é como o valor exato vira centavos na tela.
 * Para incluir uma instituição, acrescente o id em `INSTITUTION_IDS` e as regras
 * dela em `RULES`: o restante do cálculo já usa a regra do investimento.
 */
export const INSTITUTION_IDS = ['inter', 'nubank'] as const;

export type InstitutionId = (typeof INSTITUTION_IDS)[number];

export type InstitutionRules = {
  id: InstitutionId;
  name: string;
  /** Rendimento bruto exato (R$) → centavos que o banco exibe. */
  grossYieldCents(exact: number): number;
  /** IOF ou IR exato (R$) → centavos cobrados. */
  taxCents(exact: number): number;
};

/** Investimentos cadastrados antes da escolha de banco são do Inter. */
export const DEFAULT_INSTITUTION: InstitutionId = 'inter';

const RULES: Record<InstitutionId, InstitutionRules> = {
  inter: {
    id: 'inter',
    name: 'Banco Inter',
    // Conferido com o app do Inter: bruto e impostos truncados no centavo.
    grossYieldCents: truncateCents,
    taxCents: truncateCents,
  },
  nubank: {
    id: 'nubank',
    name: 'Nubank',
    // Conferido com o app do Nubank: R$ 800 a 115% do CDI por 5 dias úteis
    // rende 2,338979, que o Nubank exibe como 2,34 (o Inter mostraria 2,33).
    grossYieldCents: roundHalfUpCents,
    // Ainda sem conferência com um resgate real no Nubank: mantém o truncamento.
    taxCents: truncateCents,
  },
};

export function isInstitutionId(value: unknown): value is InstitutionId {
  return typeof value === 'string' && (INSTITUTION_IDS as readonly string[]).includes(value);
}

export function getInstitutionRules(id: InstitutionId | string | null | undefined): InstitutionRules {
  return RULES[isInstitutionId(id) ? id : DEFAULT_INSTITUTION];
}

export const INTER_RULES = RULES.inter;
