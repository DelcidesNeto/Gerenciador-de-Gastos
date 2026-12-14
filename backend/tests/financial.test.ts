import { describe, expect, it } from 'vitest';
import { calculateIncomeTax, getIncomeTaxRate } from '../src/services/tax/incomeTax';
import { calculateIOF, getIofRate } from '../src/services/tax/iof';
import {
  accumulateFactor,
  calculateContributionPerformance,
  splitRedemption,
  splitYield,
} from '../src/services/yieldService';
import { todayIso } from '../src/utils/dates';

describe('IR regressivo', () => {
  it('usa as faixas oficiais', () => {
    expect(getIncomeTaxRate(1)).toBe(0.225);
    expect(getIncomeTaxRate(180)).toBe(0.225);
    expect(getIncomeTaxRate(181)).toBe(0.2);
    expect(getIncomeTaxRate(360)).toBe(0.2);
    expect(getIncomeTaxRate(361)).toBe(0.175);
    expect(getIncomeTaxRate(720)).toBe(0.175);
    expect(getIncomeTaxRate(721)).toBe(0.15);
  });

  it('incide sobre o rendimento', () => {
    expect(calculateIncomeTax(100, 100)).toBeCloseTo(22.5);
    expect(calculateIncomeTax(200, 100)).toBeCloseTo(20);
  });
});

describe('IOF', () => {
  it('zera a partir do 30º dia', () => {
    expect(getIofRate(1)).toBe(0.96);
    expect(getIofRate(29)).toBe(0.03);
    expect(getIofRate(30)).toBe(0);
    expect(calculateIOF(10, 100)).toBeCloseTo(66);
    expect(calculateIOF(30, 100)).toBe(0);
  });
});

describe('rendimento por aporte', () => {
  it('aplica CDI diário e impostos por aporte', () => {
    const rates = new Map<string, number>([
      ['2026-08-01', 0.0005],
      ['2026-08-02', 0.0005],
      ['2026-08-03', 0.0005],
    ]);
    const result = calculateContributionPerformance(
      { amount: 1000, date: '2026-08-01', cdiPercent: 100 },
      rates,
      '2026-08-04',
    );
    // fator = (1.0005)^3
    const expectedGross = 1000 * 1.0005 ** 3 - 1000;
    expect(result.grossYield).toBeCloseTo(expectedGross, 2);
    expect(result.principal).toBe(1000);
    expect(result.daysHeld).toBe(3);
    expect(result.iof).toBeGreaterThan(0);
    expect(result.incomeTax).toBeGreaterThan(0);
    expect(result.netRedemptionValue).toBeLessThan(result.currentValue);
  });

  it('respeita percentual do CDI', () => {
    const rates = new Map<string, number>([['2026-08-01', 0.001]]);
    const full = calculateContributionPerformance(
      { amount: 1000, date: '2026-08-01', cdiPercent: 100 },
      rates,
      '2026-08-02',
    );
    const half = calculateContributionPerformance(
      { amount: 1000, date: '2026-08-01', cdiPercent: 50 },
      rates,
      '2026-08-02',
    );
    expect(half.grossYield).toBeCloseTo(full.grossYield / 2, 4);
  });

  it('projeta CDI em dias úteis sem taxa publicada', () => {
    // última taxa sexta 07/08; simula resgate na quarta 12/08
    const rates = new Map<string, number>([['2026-08-07', 0.0005]]);
    const result = calculateContributionPerformance(
      { amount: 100, date: '2026-08-07', cdiPercent: 100 },
      rates,
      '2026-08-12',
    );
    // dias no intervalo [07, 12): 07(sex usa 0.0005), 08(sab skip), 09(dom skip),
    // 10(seg proj), 11(ter proj) => 3 fatores
    const expectedGross = 100 * 1.0005 ** 3 - 100;
    expect(result.projectedBusinessDays).toBe(2);
    expect(result.grossYield).toBeCloseTo(expectedGross, 2);
    expect(result.netRedemptionValue).toBeGreaterThan(100);
  });

  it('aporte feito hoje não rende hoje (aporte de R$ 700)', () => {
    const rates = new Map<string, number>([['2026-10-06', 0.00050788]]);
    const result = calculateContributionPerformance(
      { amount: 700, date: '2026-10-07', cdiPercent: 100 },
      rates,
      '2026-10-07',
    );
    expect(result.projectedBusinessDays).toBe(0);
    expect(result.grossYield).toBe(0);
    expect(result.netRedemptionValue).toBe(700);
  });

  it('credita o dia útil anterior antes de o BCB publicar a taxa, como o Inter', () => {
    // Casamento em 07/11 (sábado): taxa de sexta 06/11 ainda não publicada.
    const rates = new Map<string, number>();
    for (const d of ['10-07', '10-08', '10-09', '10-13', '10-14', '10-15', '10-16', '10-19',
      '10-20', '10-21', '10-22', '10-23', '10-26', '10-27', '10-28', '10-29', '10-30',
      '11-03', '11-04', '11-05']) {
      rates.set(`2026-${d}`, 0.00050788);
    }
    const old = calculateContributionPerformance(
      { amount: 618.57, date: '2026-10-07', cdiPercent: 100 },
      rates,
      '2026-11-07',
    );
    const today = calculateContributionPerformance(
      { amount: 131.53, date: '2026-11-07', cdiPercent: 100 },
      rates,
      '2026-11-07',
    );
    expect(old.projectedBusinessDays).toBe(1);
    expect(old.currentValue + today.currentValue).toBeCloseTo(756.73, 2);
    expect(old.netRedemptionValue + today.netRedemptionValue).toBeCloseTo(755.24, 2);
  });

  it('bate com o Inter após a publicação da taxa do dia do aporte', () => {
    const rates = new Map<string, number>([['2026-10-07', 0.00050788]]);
    const at = (amount: number) =>
      calculateContributionPerformance(
        { amount, date: '2026-10-07', cdiPercent: 100 },
        rates,
        '2026-10-08',
      );

    // 700 * 0,00050788 = 0,3555 → bruto 0,35; IOF 96% de 0,35 = 0,336 → 0,33
    const r700 = at(700);
    expect(r700.currentValue).toBe(700.35);
    expect(r700.iof).toBe(0.33);
    expect(r700.incomeTax).toBe(0);
    expect(r700.netRedemptionValue).toBe(700.02);
    expect(at(200).netRedemptionValue).toBe(200.01);
    expect(at(114).netRedemptionValue).toBe(114.01);
  });

  it('bruto − IOF − IR fecha com o líquido em centavos', () => {
    const rates = new Map<string, number>();
    for (let d = 1; d <= 28; d++) {
      rates.set(`2026-08-${String(d).padStart(2, '0')}`, 0.000537);
    }
    for (const amount of [0.5, 13.37, 700, 1234.56, 99999.99]) {
      for (const asOf of ['2026-08-02', '2026-08-05', '2026-08-15', '2026-08-29']) {
        const r = calculateContributionPerformance(
          { amount, date: '2026-08-01', cdiPercent: 103 },
          rates,
          asOf,
        );
        const cents = (v: number) => Math.round(v * 100);
        expect(cents(r.grossYield) - cents(r.iof) - cents(r.incomeTax)).toBe(cents(r.netYield));
        expect(r.netYield).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('splitRedemption', () => {
  const rates = new Map<string, number>(
    ['07', '08', '09', '13', '14', '15', '16', '19'].map((d) => [`2026-10-${d}`, 0.00050788]),
  );
  const factorAt = (asOf: string) =>
    accumulateFactor({ amount: 1, date: '2026-10-07', cdiPercent: 100 }, rates, asOf).factor;

  it('resgata o valor líquido pedido e bate com o saldo do Inter', () => {
    const first = splitRedemption(700, factorAt('2026-10-19'), 12, 26);
    expect(first).toEqual({
      principal: 25.96,
      remainingPrincipal: 674.04,
      grossYield: 0.09,
      iof: 0.05,
      incomeTax: 0,
      netYield: 0.04,
      netAmount: 26,
    });

    const second = splitRedemption(first.remainingPrincipal, factorAt('2026-10-20'), 13, 6);
    expect(second.netAmount).toBe(6);
    expect(second.remainingPrincipal).toBe(668.05);

    const balance = calculateContributionPerformance(
      { amount: second.remainingPrincipal, date: '2026-10-07', cdiPercent: 100 },
      rates,
      '2026-10-20',
    );
    expect(balance.netRedemptionValue).toBe(668.98);
  });

  it('principal + bruto − IOF − IR = valor recebido', () => {
    for (const net of [0.01, 1, 6, 123.45, 650]) {
      const r = splitRedemption(700, factorAt('2026-10-20'), 13, net);
      const cents = (v: number) => Math.round(v * 100);
      expect(r.netAmount).toBe(net);
      expect(cents(r.principal) + cents(r.grossYield) - cents(r.iof) - cents(r.incomeTax)).toBe(
        cents(net),
      );
      expect(cents(r.principal) + cents(r.remainingPrincipal)).toBe(70000);
    }
  });
});

describe('splitYield', () => {
  it('trunca bruto e impostos no centavo e deriva o líquido', () => {
    expect(splitYield(0.357, 1)).toEqual({
      grossYield: 0.35,
      iof: 0.33,
      incomeTax: 0,
      netYield: 0.02,
    });
  });

  it('não perde centavo por erro de ponto flutuante', () => {
    // 0,29 * 100 = 28,999... em ponto flutuante; IR 22,5% de 0,29 = 0,06525
    expect(splitYield(0.29, 30)).toEqual({
      grossYield: 0.29,
      iof: 0,
      incomeTax: 0.06,
      netYield: 0.23,
    });
  });
});

describe('todayIso', () => {
  it('usa o horário de Brasília, não UTC', () => {
    // 07/10 às 22h46 em Brasília = 08/10 01h46 UTC
    expect(todayIso(new Date('2026-10-08T01:46:00Z'))).toBe('2026-10-07');
    expect(todayIso(new Date('2026-10-08T03:00:00Z'))).toBe('2026-10-08');
  });
});
