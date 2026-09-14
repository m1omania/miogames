import { formatCreditsAmount, formatCampaignDuration, miogamesEffectiveGuaranteed } from "../lib/miogames";

export type MiogamesContestTermsProps = {
  entryFee?: number | null;
  poolSize?: number | null;
  guaranteed?: number | null;
  /** Minimum hold to enter the payout, ms. 0 = no gate. */
  minHoldMs?: number | null;
  /** Optional campaign length label, e.g. «3 минуты». */
  durationLabel?: string | null;
  className?: string;
  title?: string;
};

/** Contest rules — drain_only G1: fund melts into contribution. */
export function MiogamesContestTerms({
  entryFee = 0,
  poolSize,
  guaranteed,
  minHoldMs = 0,
  durationLabel,
  className,
  title = "Правила бонусов",
}: MiogamesContestTermsProps) {
  const fee = Math.max(0, Math.floor(entryFee ?? 0));
  const holdMs = Math.max(0, Math.floor(minHoldMs ?? 0));
  const holdLabel = holdMs > 0 ? formatCampaignDuration(holdMs) : null;
  const pool = poolSize != null && poolSize > 0 ? Math.floor(poolSize) : null;
  const floorRaw = miogamesEffectiveGuaranteed(guaranteed);
  const floor = floorRaw > 0 ? floorRaw : null;
  const pumpable = pool != null ? Math.max(0, pool - (floor ?? 0)) : null;

  return (
    <div className={["miogames-contest-terms", className].filter(Boolean).join(" ")}>
      <h3>{title}</h3>
      <ul>
        <li>
          Играйте — кредиты перетекают из фонда партнёра в <strong>общий вклад</strong> (общий
          «пирог»). Фонд тает, пирог растёт.
        </li>
        <li>
          <strong>Твой %</strong> — какая доля времени в игре твоя среди всех. Если все участвуют
          одинаково, % почти не меняется (трое → ≈33% каждому).
        </li>
        <li>
          <strong>Твои кр.</strong> ≈ твой % × размер пирога. Пирог растёт от каждого участия, поэтому
          сумма в кр. может расти даже когда % стоит на месте.
        </li>
        <li>
          Вышел из игры, а другие играют — твой % падает. В игре один — % растёт к 100%.
        </li>
        {holdLabel ? (
          <li>
            Участвуйте не меньше {holdLabel} — иначе не попадёте в начисление бонусов.
          </li>
        ) : (
          <li>Время копится с первой секунды участия.</li>
        )}
        <li>
          После окончания
          {durationLabel ? ` (${durationLabel})` : " таймера"} пирог делится по времени всех
          участников.
        </li>
        {pool != null ? (
          <li>
            Стартовый фонд: {formatCreditsAmount(pool)}&nbsp;кр.
            {floor != null
              ? ` Несгораемая ${formatCreditsAmount(floor)}\u00a0кр. партнёру (на шкале — щит). Вынуть можно до ${formatCreditsAmount(pumpable ?? 0)}\u00a0кр.`
              : ""}
          </li>
        ) : null}
        <li>
          {fee > 0
            ? `Вход: ${formatCreditsAmount(fee)} кр. — плата идёт в фонд.`
            : "Вход бесплатный."}
        </li>
        <li>
          Кр. — бонусные единицы. Их нельзя вывести деньгами; только потратить у партнёров
          платформы по правилам партнёрской программы.
        </li>
      </ul>
    </div>
  );
}
