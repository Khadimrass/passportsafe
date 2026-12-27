import { useEffect, useState } from "react";
import { api } from "../api";
import { STAMP_WORD, STATUS_TONE } from "../format";
import type { Analysis, Profile } from "../types";
import { Flag } from "./Flag";

// Un vrai trajet relevé sur Google Flights : une escale qui dépend du passeport, une autre non.
const LEGS = [
  ["IST", "ATH"],
  ["ATH", "ADD"],
  ["ADD", "TNR"],
].map(([origin, destination]) => ({ origin, destination, departure: "", arrival: "", carrier: "" }));

/** Une page de passeport : le même vol, tamponné escale par escale selon le passeport choisi. */
export function PassportPage({ profile, country }: { profile: Profile; country: string }) {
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
  }, [profile]);

  if (!analysis) return null;
  const transits = analysis.journeys[0].transits;
  return (
    <section className="livret" aria-label={`Exemple : Istanbul à Antananarivo avec un passeport ${country}`}>
      <header className="livret__head">
        <Flag code={profile.passport} />
        <span>Passeport {country}</span>
        <span className="livret__route">IST → TNR</span>
      </header>
      <ul className="livret__stamps" key={profile.passport + profile.residence + profile.documents.join()}>
        {transits.map((t) => (
          <li key={t.airport} className={`stamp stamp--${STATUS_TONE[t.status]}`}>
            <span className="livret__code">{t.airport}</span>
            <span className="livret__word">{STAMP_WORD[t.status]}</span>
            <span className="livret__place">escale, {t.country_label}</span>
          </li>
        ))}
        {analysis.destination && (
          <li className={`stamp stamp--${STATUS_TONE[analysis.destination.status]}`}>
            <span className="livret__code">TNR</span>
            <span className="livret__word">{STAMP_WORD[analysis.destination.status]}</span>
            <span className="livret__place">arrivée, Madagascar</span>
          </li>
        )}
      </ul>
      <p className="livret__note">Exemple, selon le passeport choisi</p>
    </section>
  );
}
