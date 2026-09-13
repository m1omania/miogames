/** Стоимость одной проверки: trafficMb × (proxyPricePer100Mb / 100) */

export interface CheckCostInputs {
  proxyPricePer100Mb: number;
  trafficPerCheckMb: number;
}

export const DEFAULT_CHECK_COST: CheckCostInputs = {
  proxyPricePer100Mb: 70,
  trafficPerCheckMb: 1.3312,
};

export interface CheckCostResult {
  proxyPricePerMb: number;
  costPerCheck: number;
}

export function calcCheckCost(input: CheckCostInputs): CheckCostResult {
  const proxyPricePer100Mb = Number.isFinite(input.proxyPricePer100Mb)
    ? Math.max(0, input.proxyPricePer100Mb)
    : 0;
  const trafficPerCheckMb = Number.isFinite(input.trafficPerCheckMb)
    ? Math.max(0, input.trafficPerCheckMb)
    : 0;
  const proxyPricePerMb = proxyPricePer100Mb / 100;
  return {
    proxyPricePerMb,
    costPerCheck: trafficPerCheckMb * proxyPricePerMb,
  };
}

export function formatRub(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return (
    new Intl.NumberFormat("ru-RU", {
      style: "currency",
      currency: "RUB",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value)
  );
}
