import { STAMP_WORD, STATUS_TONE, longDate } from "../format";
import type { Status } from "../types";

interface Props {
  status: Status;
  date: string;
  size?: "large" | "small";
}

/** Tampon d'encre façon contrôle aux frontières : le verdict de l'itinéraire. */
export function Stamp({ status, date, size = "large" }: Props) {
  const tone = STATUS_TONE[status];
  return (
    <div className={`stamp stamp--${tone} stamp--${size}`} role="img" aria-label={`Verdict : ${STAMP_WORD[status]}`}>
      <span className="stamp__word">{STAMP_WORD[status]}</span>
      {size === "large" && <span className="stamp__date">règles du {longDate(date)}</span>}
    </div>
  );
}

export function StatusChip({ status, label }: { status: Status; label: string }) {
  return <span className={`chip chip--${STATUS_TONE[status]}`}>{label}</span>;
}
