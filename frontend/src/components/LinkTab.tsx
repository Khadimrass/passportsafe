import { useState } from "react";
import { api } from "../api";
import type { Analysis, Profile } from "../types";
import { AnalysisView } from "./AnalysisView";

export function LinkTab({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      setResult(await api.analyzeLink(profile, url));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    } finally {
      setLoading(false);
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
        <button className="button" disabled={loading || !url.trim()}>
          {loading ? "Analyse en cours…" : "Analyser ce vol"}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {result && <AnalysisView analysis={result} />}
    </div>
  );
}
