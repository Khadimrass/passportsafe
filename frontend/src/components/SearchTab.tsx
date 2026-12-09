import { useState } from "react";
import { api } from "../api";
import type { Analysis, BudgetPrefill, Meta, Profile } from "../types";
import { AirportInput } from "./AirportInput";
import { AnalysisView } from "./AnalysisView";

interface Props {
  meta: Meta;
  profile: Profile;
  onUsePrice: (p: BudgetPrefill) => void;
}

const CURRENCIES = ["TRY", "EUR", "USD", "XOF", "MAD", "GBP"];

export function SearchTab({ meta, profile, onUsePrice }: Props) {
  const [q, setQ] = useState({ origin: "IST", destination: "TNR", departure_date: "2027-04-12", return_date: "2027-04-19", currency: "TRY" });
  const [hideRisky, setHideRisky] = useState(false);
  const [results, setResults] = useState<Analysis[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.search(profile, q, hideRisky);
      setResults(res.results);
    } catch (err) {
      setResults(null);
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tab">
      {meta.provider === "demo" && (
        <p className="help help--box">
          Mode démo : les résultats sont de vraies offres Istanbul → Antananarivo relevées sur Google Flights. Ajoute une clé
          Duffel sur le serveur pour chercher n'importe quel trajet.
        </p>
      )}
      <form onSubmit={submit} className="form form--grid">
        <AirportInput label="Départ" value={q.origin} onChange={(origin) => setQ({ ...q, origin })} required />
        <AirportInput label="Arrivée" value={q.destination} onChange={(destination) => setQ({ ...q, destination })} required />
        <label className="field">
          <span className="field__label">Aller le</span>
          <input type="date" required value={q.departure_date} onChange={(e) => setQ({ ...q, departure_date: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Retour le</span>
          <input type="date" value={q.return_date} onChange={(e) => setQ({ ...q, return_date: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">Prix en</span>
          <select value={q.currency} onChange={(e) => setQ({ ...q, currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={hideRisky} onChange={(e) => setHideRisky(e.target.checked)} />
          Masquer les vols qui exigent un visa de transit
        </label>
        <button className="button" disabled={loading}>
          {loading ? "Recherche…" : "Chercher des vols"}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {results && results.length === 0 && (
        <p className="empty">Aucun vol sans risque pour ton passeport sur ces dates. Décoche le filtre pour voir toutes les offres.</p>
      )}
      {results && results.length > 0 && (
        <div className="results">
          <p className="results__count">
            {results.length} vol{results.length > 1 ? "s" : ""}, du moins cher au plus cher. Le tampon indique ce que ton passeport
            implique sur chaque trajet.
          </p>
          {results.map((r, i) => (
            <AnalysisView
              key={i}
              analysis={r}
              compact
              onUsePrice={() =>
                onUsePrice({
                  destination: r.destination_country,
                  flightPrice: r.price ?? 0,
                  flightCurrency: r.currency ?? q.currency,
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
