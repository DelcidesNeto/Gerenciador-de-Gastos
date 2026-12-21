-- Instituição financeira de cada investimento (define a regra de cálculo).
-- Os investimentos existentes foram todos calculados pela regra do Inter, por
-- isso o DEFAULT 'inter': nenhum valor, aporte, resgate ou id muda.
-- Sem CHECK de propósito: no SQLite, mudar um CHECK exige recriar a tabela, e a
-- lista de instituições aceitas é validada na API (services/institutions.ts).
ALTER TABLE investments ADD COLUMN institution TEXT NOT NULL DEFAULT 'inter';
