import { useEffect, useRef, useState } from "react";
import { day, money } from "../format";
import { t } from "../langue";

interface Props {
  history: [string, number][];
  currency: string;
  typicalLow?: number | null;
  typicalHigh?: number | null;
  target?: number | null;
}

const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 84 };

/** Courbe de l'historique des prix, avec la fourchette habituelle de Google et le prix cible. */
export function PriceChart({ history, currency, typicalLow, typicalHigh, target }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [W, setW] = useState(640);

  // Le graphique se redessine à la largeur réelle : le texte garde une taille lisible sur mobile.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new ResizeObserver(([entry]) => setW(Math.max(300, Math.round(entry.contentRect.width))));
    obs.observe(el);
    return () => obs.disconnect();
  }, [history.length >= 2]);

  if (history.length < 2) {
    return <p className="help">{t("L'historique s'affichera après quelques relevés.", "The history will appear after a few readings.")}</p>;
  }
  const times = history.map(([d]) => new Date(`${d}T12:00`).getTime());
  const prices = history.map(([, p]) => p);
  const refs = [typicalLow, typicalHigh, target].filter((v): v is number => v != null);
  const lo = Math.min(...prices, ...refs) * 0.97;
  const hi = Math.max(...prices, ...refs) * 1.03;
  const t0 = times[0];
  const t1 = times[times.length - 1];
  const x = (time: number) => PAD.left + ((time - t0) / Math.max(t1 - t0, 1)) * (W - PAD.left - PAD.right);
  const y = (p: number) => PAD.top + (1 - (p - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const path = history.map(([, p], i) => `${i ? "L" : "M"}${x(times[i]).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const last = history[history.length - 1];
  const min = Math.min(...prices);
  const summary = t(
    `Prix du ${day(history[0][0])} au ${day(last[0])} : de ${money(min, currency)} à ${money(Math.max(...prices), currency)}, dernier relevé ${money(last[1], currency)}.`,
    `Prices from ${day(history[0][0])} to ${day(last[0])}: from ${money(min, currency)} to ${money(Math.max(...prices), currency)}, last reading ${money(last[1], currency)}.`,
  );

  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
        {typicalLow != null && typicalHigh != null && (
          <rect className="chart__band" x={PAD.left} width={W - PAD.left - PAD.right} y={y(typicalHigh)} height={Math.max(y(typicalLow) - y(typicalHigh), 1)} />
        )}
        {target != null && <line className="chart__target" x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} />}
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <text key={v} className="chart__axis" x={PAD.left - 8} y={y(v) + 4} textAnchor="end">
            {money(v, currency)}
          </text>
        ))}
        <text className="chart__axis" x={PAD.left} y={H - 8}>
          {day(history[0][0])}
        </text>
        <text className="chart__axis" x={W - PAD.right} y={H - 8} textAnchor="end">
          {day(last[0])}
        </text>
        <path className="chart__line" d={path} />
        <circle className="chart__dot" cx={x(times[times.length - 1])} cy={y(last[1])} r={4.5} />
      </svg>
      <figcaption className="chart__legend">
        <span className="chart__key chart__key--line">{t("Prix le plus bas du jour", "Day's lowest price")}</span>
        {typicalLow != null && <span className="chart__key chart__key--band">{t("Fourchette habituelle (Google Flights)", "Usual range (Google Flights)")}</span>}
        {target != null && <span className="chart__key chart__key--target">{t("Ton prix cible", "Your target price")}</span>}
      </figcaption>
    </figure>
  );
}
