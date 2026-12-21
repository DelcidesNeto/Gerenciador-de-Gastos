import { daysBetween } from '../utils/dates';
import { roundMoney, truncateCents } from '../utils/money';
import { INTER_RULES, type InstitutionRules } from './institutions';
import { calculateIncomeTax, getIncomeTaxRate } from './tax/incomeTax';
import { calculateIOF, getIofRate } from './tax/iof';

export type ContributionYieldInput = {
  amount: number;
  date: string;
  cdiPercent: number;
};

export type ContributionPerformance = {
  principal: number;
  startDate: string;
  asOfDate: string;
  daysHeld: number;
  cdiPercent: number;
  grossYield: number;
  iof: number;
  iofRate: number;
  incomeTax: number;
  incomeTaxRate: number;
  netYield: number;
  currentValue: number;
  netRedemptionValue: number;
  /** Quantos dias úteis usaram projeção da última taxa CDI conhecida. */
  projectedBusinessDays: number;
  lastKnownCdiDate: string | null;
};

/**
 * Calcula rendimento de um aporte com base nas taxas DI diárias.
 *
 * Metodologia:
 * 1. Para cada dia civil no intervalo [aporte, dataRef):
 *    - se houver taxa DI publicada, aplica fator = 1 + di * (cdiPercent/100);
 *    - dias úteis após a última publicação usam a última taxa conhecida. O
 *      banco credita o dia útil anterior antes de o BCB publicar a taxa, e o
 *      dia de referência nunca entra, então o saldo de hoje não rende hoje.
 * 2. Rendimento bruto = principal * produto(fatores) − principal.
 * 3. IOF sobre rendimento (se < 30 dias).
 * 4. IR sobre (rendimento bruto − IOF), tabela regressiva.
 * 5. Líquido = bruto − IOF − IR, fechado em centavos (ver `splitYield`).
 *
 * Os passos 1 a 4 valem para qualquer instituição; a passagem para centavos
 * segue a regra do banco do investimento (`rules`, padrão Inter).
 *
 * Finais de semana / feriados históricos sem publicação não alteram o fator.
 */
export function calculateContributionPerformance(
  input: ContributionYieldInput,
  rateByDate: Map<string, number>,
  asOfDate: string,
  rules: InstitutionRules = INTER_RULES,
): ContributionPerformance {
  const { factor, projectedBusinessDays, lastKnownCdiDate } = accumulateFactor(
    input,
    rateByDate,
    asOfDate,
  );
  const daysHeld = daysBetween(input.date, asOfDate);
  const yields = splitYield(
    Math.max(0, input.amount * factor - input.amount),
    daysHeld,
    rules,
  );

  return {
    principal: roundMoney(input.amount),
    startDate: input.date,
    asOfDate,
    daysHeld,
    cdiPercent: input.cdiPercent,
    grossYield: yields.grossYield,
    iof: yields.iof,
    iofRate: getIofRate(daysHeld),
    incomeTax: yields.incomeTax,
    incomeTaxRate: getIncomeTaxRate(daysHeld),
    netYield: yields.netYield,
    currentValue: roundMoney(input.amount + yields.grossYield),
    netRedemptionValue: roundMoney(input.amount + yields.netYield),
    projectedBusinessDays,
    lastKnownCdiDate,
  };
}

/** Fator acumulado do CDI de um aporte no intervalo [aporte, dataRef). */
export function accumulateFactor(
  input: ContributionYieldInput,
  rateByDate: Map<string, number>,
  asOfDate: string,
) {
  if (asOfDate < input.date) {
    throw new Error('Data de referência não pode ser anterior ao aporte');
  }

  const lastKnown = findLastKnownRate(rateByDate, asOfDate);
  let factor = 1;
  let projectedBusinessDays = 0;
  const start = new Date(`${input.date}T00:00:00.000Z`);
  const end = new Date(`${asOfDate}T00:00:00.000Z`);
  const pct = input.cdiPercent / 100;

  for (let t = start.getTime(); t < end.getTime(); t += 86_400_000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    const published = rateByDate.get(iso);
    if (published != null && Number.isFinite(published)) {
      factor *= 1 + published * pct;
      continue;
    }

    if (lastKnown && iso > lastKnown.date && isWeekday(iso)) {
      factor *= 1 + lastKnown.rate * pct;
      projectedBusinessDays += 1;
    }
  }

  return { factor, projectedBusinessDays, lastKnownCdiDate: lastKnown?.date ?? null };
}

/**
 * Converte o rendimento exato em centavos pelo critério do banco: o bruto passa
 * para centavos pela regra da instituição (o Inter trunca, o Nubank arredonda),
 * o IOF incide sobre esse bruto em centavos e o IR sobre (bruto − IOF). O
 * líquido sai por subtração, para que bruto − IOF − IR = líquido sempre feche
 * nos valores exibidos.
 */
export function splitYield(
  grossYieldExact: number,
  daysHeld: number,
  rules: InstitutionRules = INTER_RULES,
) {
  const grossCents = rules.grossYieldCents(grossYieldExact);
  const { iofCents, incomeTaxCents } = taxCents(grossCents, daysHeld, rules);
  const netCents = grossCents - iofCents - incomeTaxCents;

  return {
    grossYield: grossCents / 100,
    iof: iofCents / 100,
    incomeTax: incomeTaxCents / 100,
    netYield: netCents / 100,
  };
}

/**
 * Resgate parcial de um valor líquido, como no banco: o valor pedido é o que
 * cai na conta. Busca o menor valor bruto (principal + rendimento) cujo líquido,
 * após IOF e IR truncados, chega ao pedido. O principal consumido é a parte
 * desse bruto que corresponde ao aporte (bruto / fator).
 */
export function splitRedemption(
  principal: number,
  factor: number,
  daysHeld: number,
  netAmount: number,
  rules: InstitutionRules = INTER_RULES,
) {
  const principalCents = Math.round(principal * 100);
  const targetCents = Math.round(netAmount * 100);

  const redeem = (redeemedCents: number) => {
    const remainingCents = Math.max(0, truncateCents(principal - redeemedCents / 100 / factor));
    const principalOutCents = principalCents - remainingCents;
    const yieldCents = Math.max(0, redeemedCents - principalOutCents);
    const { iofCents, incomeTaxCents } = taxCents(yieldCents, daysHeld, rules);
    return {
      remainingCents,
      principalOutCents,
      yieldCents,
      iofCents,
      incomeTaxCents,
      netCents: redeemedCents - iofCents - incomeTaxCents,
    };
  };

  // O líquido cresce 0 ou 1 centavo a cada centavo de bruto; parte de uma
  // estimativa e ajusta até o menor bruto que atinge o pedido.
  const yieldShare = 1 - 1 / factor;
  const taxShare = getIofRate(daysHeld) + getIncomeTaxRate(daysHeld) * (1 - getIofRate(daysHeld));
  let redeemedCents = Math.ceil(targetCents / (1 - taxShare * yieldShare));
  while (redeem(redeemedCents).netCents < targetCents) redeemedCents += 1;
  while (redeemedCents > targetCents && redeem(redeemedCents - 1).netCents >= targetCents) {
    redeemedCents -= 1;
  }

  const r = redeem(redeemedCents);
  return {
    principal: r.principalOutCents / 100,
    remainingPrincipal: r.remainingCents / 100,
    grossYield: r.yieldCents / 100,
    iof: r.iofCents / 100,
    incomeTax: r.incomeTaxCents / 100,
    netYield: (r.yieldCents - r.iofCents - r.incomeTaxCents) / 100,
    netAmount: r.netCents / 100,
  };
}

function taxCents(grossCents: number, daysHeld: number, rules: InstitutionRules) {
  const iofCents = rules.taxCents(calculateIOF(daysHeld, grossCents / 100));
  const incomeTaxCents = rules.taxCents(
    calculateIncomeTax(daysHeld, (grossCents - iofCents) / 100),
  );
  return { iofCents, incomeTaxCents };
}

function isWeekday(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00.000Z`).getUTCDay();
  return day >= 1 && day <= 5;
}

function findLastKnownRate(
  rateByDate: Map<string, number>,
  uptoDate: string,
): { date: string; rate: number } | null {
  let best: { date: string; rate: number } | null = null;
  for (const [date, rate] of rateByDate) {
    if (date > uptoDate) continue;
    if (!Number.isFinite(rate)) continue;
    if (!best || date > best.date) best = { date, rate };
  }
  // Se não houver taxa até asOfDate (ex.: simulação toda no futuro), usa a última geral.
  if (!best) {
    for (const [date, rate] of rateByDate) {
      if (!Number.isFinite(rate)) continue;
      if (!best || date > best.date) best = { date, rate };
    }
  }
  return best;
}
