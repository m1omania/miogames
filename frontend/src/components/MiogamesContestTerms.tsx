import {
  formatCreditsAmount,
  formatCampaignDuration,
} from "../lib/miogames";

export type MiogamesContestTermsProps = {
  entryFee?: number | null;
  poolSize?: number | null;
  guaranteed?: number | null;
  /** Minimum hold to enter the payout, ms. 0 = no gate. */
  minHoldMs?: number | null;
  /** Optional campaign length label, e.g. «3 минуты». */
  durationLabel?: string | null;
  className?: string;
  /** @deprecated unused — kept for call-site compatibility */
  title?: string;
};

type FactRow = { label: string; value: string };

/** Compact contest facts: label left, value right. */
export function MiogamesContestTerms({
  entryFee = 0,
  poolSize,
  minHoldMs = 0,
  durationLabel,
  className,
}: MiogamesContestTermsProps) {
  const fee = Math.max(0, Math.floor(entryFee ?? 0));
  const holdMs = Math.max(0, Math.floor(minHoldMs ?? 0));
  const holdLabel = holdMs > 0 ? formatCampaignDuration(holdMs) : null;
  const pool = poolSize != null && poolSize > 0 ? Math.floor(poolSize) : null;

  const rows: FactRow[] = [];
  if (pool != null) {
    rows.push({
      label: "🏦 Бюджет игры",
      value: `${formatCreditsAmount(pool)}\u00a0кр.`,
    });
  }
  if (durationLabel) {
    rows.push({ label: "⏰ Время", value: durationLabel });
  }
  rows.push({
    label: "🎟 Участие",
    value: fee > 0 ? `${formatCreditsAmount(fee)}\u00a0кр.` : "Бесплатно",
  });
  if (holdLabel) {
    rows.push({ label: "⏱ Минимум", value: holdLabel });
  }

  if (rows.length === 0) return null;

  return (
    <dl className={["miogames-contest-facts", className].filter(Boolean).join(" ")}>
      {rows.map((row) => (
        <div key={row.label} className="miogames-contest-facts-row">
          <dt>{row.label}</dt>
          <span className="miogames-contest-facts-lead" aria-hidden />
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
