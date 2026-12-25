import { useState } from "react";
import { api } from "../api";
import type { Analysis, Profile } from "../types";
import { usePhase } from "../usePhase";
import { ActionButton } from "./ActionButton";
import { AnalysisView } from "./AnalysisView";
import { AnalysisBones } from "./Bones";

export function LinkTab({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      await run(async () => setResult(await api.analyzeLink(profile, url)));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    }
  };

  return (
    <div className="tab">
      <form onSubmit={submit} className="form">
        <label className="field field--wide">
          <span className="field__label">Lien Google Flights</span>
          <textarea
            rows={3}
            required
            value={url}
            placeholder="https://www.google.com/travel/flights/booking?tfs=…"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <p className="help">
          Sur Google Flights, choisis ton vol aller puis ton vol retour. Quand la page « Options de réservation » s'affiche,
          copie l'adresse de la page et colle-la ici.
        </p>
        <ActionButton className="button" phase={phase} busy="Analyse en cours…" done="Vol analysé" disabled={!url.trim()}>
          Analyser ce vol
        </ActionButton>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {phase === "busy" && <AnalysisBones text="Je décode le lien et je vérifie chaque escale…" />}
      {result && (
        <div className="arrive">
          <AnalysisView analysis={result} />
        </div>
      )}
    </div>
  );
}
