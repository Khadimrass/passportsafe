import { useEffect, useState } from "react";
import { api } from "../api";
import { stampWord, STATUS_TONE } from "../format";
import type { Analysis, Profile } from "../types";
import { Flag } from "./Flag";
import { langue, t } from "../langue";

// Un vrai trajet relevé sur Google Flights : une escale qui dépend du passeport, une autre non.
const LEGS = [
  ["IST", "ATH"],
  ["ATH", "ADD"],
  ["ADD", "TNR"],
].map(([origin, destination]) => ({ origin, destination, departure: "", arrival: "", carrier: "" }));

/** Une page de passeport : le même vol, tamponné escale par escale selon le passeport choisi. */
export function PassportPage({ profile, country }: { profile: Profile; country: string }) {
  const l = langue();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  useEffect(() => {
    let current = true;
    api
      .analyzeItinerary(profile, [{ segments: LEGS, single_ticket: true }])
      .then((a) => current && setAnalysis(a))
      .catch(() => current && setAnalysis(null)); // l'exemple n'est qu'un plus : sans réponse, il ne s'affiche pas
    return () => {
      current = false;
    };
  }, [profile, l]);

  if (!analysis) return null;
  const transits = analysis.journeys[0].transits;
  return (
    <section className="livret" aria-label={t(`Exemple : Istanbul à Antananarivo avec un passeport ${country}`, `Example: Istanbul to Antananarivo with a passport from ${country}`)}>
      <header className="livret__head">
        <Flag code={profile.passport} />
        <span>{t(`Passeport ${country}`, `Passport: ${country}`)}</span>
        <span className="livret__route">IST → TNR</span>
      </header>
      <ul className="livret__stamps" key={profile.passport + profile.residence + profile.documents.join()}>
        {transits.map((stop) => (
          <li key={stop.airport} className={`stamp stamp--${STATUS_TONE[stop.status]}`}>
            <span className="livret__code">{stop.airport}</span>
            <span className="livret__word">{stampWord(stop.status)}</span>
            <span className="livret__place">{t("escale", "layover")}, {stop.country_label}</span>
          </li>
        ))}
        {analysis.destination && (
          <li className={`stamp stamp--${STATUS_TONE[analysis.destination.status]}`}>
            <span className="livret__code">TNR</span>
            <span className="livret__word">{analysis.destination.status === "info" ? t("Visa à l'arrivée", "Visa on arrival") : stampWord(analysis.destination.status)}</span>
            <span className="livret__place">{t("arrivée, Madagascar", "arrival, Madagascar")}</span>
          </li>
        )}
      </ul>
      <p className="livret__note">{t("Exemple, selon le passeport choisi", "Example, for the chosen passport")}</p>
    </section>
  );
}
