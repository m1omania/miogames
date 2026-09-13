import { useCallback, useEffect, useState } from "react";
import { getCredits, type CreditsInfo } from "../api/client";

export function CreditsBar({
  refreshKey = 0,
  onBalanceChange,
  onOpenBalance,
}: {
  refreshKey?: number;
  onBalanceChange?: (balance: number, perCheck: number) => void;
  onOpenBalance?: () => void;
}) {
  const [info, setInfo] = useState<CreditsInfo | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getCredits();
      setInfo(data);
      onBalanceChange?.(data.balance, data.credits_per_check);
    } catch {
      /* balance page shows detailed errors */
    }
  }, [onBalanceChange]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <div className="credits-bar" data-testid="credits-bar">
      <div className="credits-bar-balance">
        <span className="credits-bar-label">Баланс</span>
        <strong data-testid="credits-balance">{info ? `${info.balance}` : "…"}</strong>
        <span className="credits-bar-unit">
          кр. · {info?.credits_per_check ?? 1}/проверка
        </span>
      </div>
      <button
        type="button"
        className="secondary-button"
        data-testid="open-balance-button"
        onClick={() => onOpenBalance?.()}
      >
        Баланс и история
      </button>
    </div>
  );
}
