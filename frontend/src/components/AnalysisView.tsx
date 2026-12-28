import { useState } from "react";
import { day, duration, money, sourceLabel, time } from "../format";
import type { Analysis, Check, JourneyView } from "../types";
import { Stamp, StatusChip } from "./Stamp";
import { t } from "../langue";

function Sources({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <span className="sources">
      Source{urls.length > 1 ? "s" : ""}
      {t(" :", ":")}{" "}
      {urls.map((u, i) => (
        <span key={u}>
          {i > 0 && ", "}
          <a href={u} target="_blank" rel="noreferrer">
            {sourceLabel(u)}
          </a>
        </span>
      ))}
    </span>
  );
}

function CheckItem({ check }: { check: Check }) {
  return (
    <li className="check">
      <StatusChip status={check.status} label={check.status_label} />
      <div>
        <p className="check__title">{check.title}</p>
        <p className="check__detail">{check.detail}</p>
        <Sources urls={check.sources} />
      </div>
    </li>
  );
}

function Journey({ journey, destination }: { journey: JourneyView; destination: Check | null }) {
  const last = journey.segments[journey.segments.length - 1];
  return (
    <section className="journey" aria-label={journey.label}>
      <h4 className="journey__label">{journey.label}</h4>
      <ol className="route">
        <li className="stop stop--end">
          <span className="stop__code">{journey.segments[0].origin}</span>
          <span className="stop__name">{journey.segments[0].origin_label}</span>
          <span className="stop__time">
            {day(journey.segments[0].departure ?? journey.segments[0].date)} {time(journey.segments[0].departure)}
          </span>
        </li>
        {journey.segments.map((s, i) => {
          const transit = journey.transits[i];
          return (
            <li key={i} className="leg-group">
              <div className="leg">
                <span>
                  {s.carrier_name ?? t("Vol", "Flight")}
                  {s.flight_number ? ` ${s.carrier} ${s.flight_number}` : ""}
                </span>
                {s.duration_minutes != null && <span className="leg__dur">{duration(s.duration_minutes)}</span>}
              </div>
              {transit && (
                <div className={`stop stop--transit stop--${transit.status}`}>
                  <span className="stop__code">{transit.airport}</span>
                  <span className="stop__name">
                    {transit.airport_label}, {transit.country_label}
                    {transit.change_airport && t(" (changement d'aéroport)", " (change of airport)")}
                  </span>
                  <span className="stop__time">
                    {transit.layover_minutes != null ? t(`escale ${duration(transit.layover_minutes)}`, `layover ${duration(transit.layover_minutes)}`) : t("escale", "layover")}
                  </span>
                  <ul className="checks checks--inline">
                    {transit.checks.map((c, k) => (
                      <CheckItem key={k} check={c} />
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
        <li className="stop stop--end">
          <span className="stop__code">{last.destination}</span>
          <span className="stop__name">{last.destination_label}</span>
          <span className="stop__time">{time(last.arrival)}</span>
          {destination && (
            <ul className="checks checks--inline">
              <CheckItem check={destination} />
            </ul>
          )}
        </li>
      </ol>
    </section>
  );
}

interface Props {
  analysis: Analysis;
  compact?: boolean;
  onUsePrice?: () => void;
}

export function AnalysisView({ analysis, compact = false, onUsePrice }: Props) {
  const [open, setOpen] = useState(!compact);
  const firstJourney = analysis.journeys[0];
  const stops = firstJourney.transits.map((transit) => transit.airport);
  const carriers = Array.from(new Set(firstJourney.segments.map((s) => s.carrier_name).filter(Boolean)));

  return (
    <article className={`analysis ${compact ? "analysis--compact" : ""}`}>
      <header className="analysis__head">
        <div className="analysis__summary">
          {analysis.price != null && <p className="analysis__price">{money(analysis.price, analysis.currency)}</p>}
          <p className="analysis__route">
            {firstJourney.segments[0].origin} — {firstJourney.segments[firstJourney.segments.length - 1].destination}
            <span className="analysis__via">
              {stops.length ? ` via ${stops.join(", ")}` : t(" sans escale", " non-stop")}
              {carriers.length ? `, ${carriers.join(" + ")}` : ""}
            </span>
          </p>
          <p className="analysis__verdict">{analysis.verdict}</p>
        </div>
        <Stamp status={analysis.status} date={analysis.rules_as_of} size={compact ? "small" : "large"} />
      </header>

      {compact && (
        <button type="button" className="act link-button link-button--icon" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className={`swap ${open ? "is-second" : ""}`} aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <path d="M8 3v10M3 8h10" />
            </svg>
            <svg viewBox="0 0 16 16">
              <path d="M3 8h10" />
            </svg>
          </span>
          {open ? t("Masquer le détail", "Hide details") : t("Voir le détail des escales", "See layover details")}
        </button>
      )}

      {open && (
        <div className={compact ? "expand" : ""}>
          <div>
            <div className="analysis__body">
              {analysis.journeys.map((j, i) => (
                <Journey key={i} journey={j} destination={i === 0 ? analysis.destination : null} />
              ))}
              {analysis.note && <p className="note">{analysis.note}</p>}
              <div className="analysis__actions">
                {onUsePrice && analysis.price != null && (
                  <button type="button" className="act button button--ghost" onClick={onUsePrice}>
                    {t("Calculer le budget avec ce vol", "Work out the budget with this flight")}
                  </button>
                )}
              </div>
              <p className="disclaimer">{analysis.disclaimer}</p>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
