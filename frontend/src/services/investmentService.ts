import { apiRequest } from './apiClient';

/** Instituições aceitas pela API (backend/src/services/institutions.ts). */
export type InstitutionId = 'inter' | 'nubank';

export const INSTITUTIONS: Array<{ id: InstitutionId; name: string }> = [
  { id: 'inter', name: 'Banco Inter' },
  { id: 'nubank', name: 'Nubank' },
];

export function institutionName(id: string | undefined): string {
  return INSTITUTIONS.find((i) => i.id === id)?.name ?? 'Banco Inter';
}

export type Contribution = {
  id: string;
  amount: number;
  date: string;
  createdAt: string;
};

export type Investment = {
  id: string;
  name: string;
  type: 'cdi_percent';
  institution: InstitutionId;
  cdiPercent: number;
  contributions: Contribution[];
  createdAt: string;
  updatedAt: string;
};

export type Performance = {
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
  projectedBusinessDays?: number;
  lastKnownCdiDate?: string | null;
};

export type SummaryTotals = {
  totalInvested: number;
  grossYield: number;
  iof: number;
  incomeTax: number;
  taxes: number;
  netYield: number;
  currentValue: number;
  netRedemptionValue: number;
  contributionsCount: number;
};

export type Withdrawal = {
  id: string;
  investmentId: string;
  contributionId: string;
  date: string;
  principal: number;
  remainingPrincipal: number;
  grossYield: number;
  iof: number;
  iofRate: number;
  incomeTax: number;
  incomeTaxRate: number;
  netYield: number;
  netAmount: number;
  daysHeld: number;
  createdAt: string;
};

export type WithdrawalPreview = {
  investmentId: string;
  contribution: Contribution;
  redemptionDate: string;
  investedAmount: number;
  remainingPrincipal: number;
  fullRedemption: boolean;
  grossYield: number;
  iof: number;
  incomeTax: number;
  netYield: number;
  netRedemptionValue: number;
  daysHeld: number;
  iofRate: number;
  incomeTaxRate: number;
  projectedBusinessDays: number;
  lastKnownCdiDate: string | null;
};

export async function listInvestments() {
  return apiRequest<{ items: Investment[] }>('/investments');
}

export async function createInvestment(input: {
  name: string;
  institution: InstitutionId;
  cdiPercent: number;
  contributions?: Array<{ amount: number; date: string }>;
}) {
  return apiRequest<{ item: Investment }>('/investments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateInvestment(
  id: string,
  input: { name?: string; institution?: InstitutionId; cdiPercent?: number },
) {
  return apiRequest<{ item: Investment }>(`/investments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function deleteInvestment(id: string) {
  return apiRequest<{ ok: boolean }>(`/investments/${id}`, { method: 'DELETE' });
}

export async function addContribution(id: string, input: { amount: number; date: string }) {
  return apiRequest<{ item: Investment }>(`/investments/${id}/contributions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateContribution(
  id: string,
  contributionId: string,
  input: { amount: number; date: string },
) {
  return apiRequest<{ item: Investment }>(
    `/investments/${id}/contributions/${contributionId}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
  );
}

export async function removeContribution(id: string, contributionId: string) {
  return apiRequest<{ item: Investment }>(
    `/investments/${id}/contributions/${contributionId}`,
    { method: 'DELETE' },
  );
}

export async function investmentPerformance(id: string, asOf?: string) {
  const q = asOf ? `?asOf=${asOf}` : '';
  return apiRequest<{
    investment: {
      id: string;
      name: string;
      cdiPercent: number;
      type: string;
      institution: InstitutionId;
    };
    asOfDate: string;
    contributions: Array<Contribution & { performance: Performance }>;
    summary: SummaryTotals;
  }>(`/investments/${id}/performance${q}`);
}

export async function investmentsSummary(asOf?: string) {
  const q = asOf ? `?asOf=${asOf}` : '';
  return apiRequest<{
    asOfDate: string;
    investments: Array<{
      id: string;
      name: string;
      institution: InstitutionId;
      cdiPercent: number;
      summary: SummaryTotals;
    }>;
    summary: SummaryTotals;
  }>(`/investments/summary${q}`);
}

export async function simulateWithdrawal(
  id: string,
  input: { contributionId: string; redemptionDate: string; amount?: number },
) {
  return apiRequest<WithdrawalPreview>(`/investments/${id}/simulate-withdrawal`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function listWithdrawals(id: string) {
  return apiRequest<{ items: Withdrawal[] }>(`/investments/${id}/withdrawals`);
}

export async function confirmWithdrawal(
  id: string,
  input: { contributionId: string; redemptionDate: string; amount: number },
) {
  return apiRequest<{
    withdrawal: Withdrawal;
    preview: WithdrawalPreview;
    investment: Investment;
  }>(`/investments/${id}/withdrawals`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function getCdiStatus() {
  return apiRequest<{
    source: string;
    seriesCode: string;
    updatedAt: string;
    ratesCount: number;
    lastRate: { date: string; rate: number } | null;
  }>('/market/cdi');
}
