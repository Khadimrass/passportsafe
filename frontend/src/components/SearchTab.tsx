import { useRef, useState } from "react";
import { api } from "../api";
import { money } from "../format";
import type { Analysis, BudgetPrefill, Meta, PriceInsights, Profile, WatchPrefill } from "../types";
import { AirportInput, CurrencyField } from "./fields";
import { usePhase } from "../usePhase";
import { useRefaire } from "../useRefaire";
import { ActionButton } from "./ActionButton";
import { AnalysisView } from "./AnalysisView";
import { AnalysisBones } from "./Bones";
import { t } from "../langue";

interface Props {
  meta: Meta;
  profile: Profile;
  onUsePrice: (p: BudgetPrefill) => void;
  onFollow: (p: WatchPrefill) => void;
}

const LEVEL_TEXT = { low: "bas", typical: "dans la moyenne", high: "élevés" } as const;
const LEVEL_TEXT_EN = { low: "low", typical: "average", high: "high" } as const;

const CURRENCIES = ["TRY", "EUR", "USD", "XOF", "MAD", "GBP"];

export function SearchTab({ meta, profile, onUsePrice, onFollow }: Props) {
  const [q, setQ] = useState({ origin: "IST", destination: "TNR", departure_date: "2027-04-12", return_date: "2027-04-19", currency: "TRY" });
  const [hideRisky, setHideRisky] = useState(false);
  const [results, setResults] = useState<Analysis[] | null>(null);
  const [insights, setInsights] = useState<PriceInsights | null>(null);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  const again = useRef<() => Promise<void>>();
  useRefaire(() => results && void again.current?.().catch(() => {}));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResults(null);
    try {
      again.current = async () => {
        const res = await api.search(profile, q, hideRisky);
        setResults(res.results);
        setInsights(res.insights);
        setCached(res.cached);
      };
      await run(again.current);
    } catch (err) {
      setResults(null);
      setError((err as Error).message);
    }
  };

  return (
    <div className="tab">
      {meta.provider === "demo" && (
        <p className="help help--box">
          {t("Mode démo : les résultats sont de vraies offres Istanbul → Antananarivo relevées sur Google Flights le 9 décembre 2026. Ajoute une clé SerpApi sur le serveur pour chercher n'importe quel trajet en direct.", "Demo mode: the results are real Istanbul → Antananarivo offers noted on Google Flights on 9 December 2026. Add a SerpApi key on the server to search for any trip live.")}
        </p>
      )}
      {meta.provider === "google_flights" && (
        <p className="help">{t("Prix en direct de Google Flights. Chaque nouvelle recherche compte dans le quota gratuit du mois : les résultats sont gardés 6 heures.", "Live prices from Google Flights. Each new search counts towards the free monthly quota: results are kept for 6 hours.")}</p>
      )}
      <form onSubmit={submit} className="form form--grid">
        <AirportInput label={t("Départ", "From")} value={q.origin} onChange={(origin) => setQ({ ...q, origin })} />
        <AirportInput label={t("Arrivée", "To")} value={q.destination} onChange={(destination) => setQ({ ...q, destination })} />
        <label className="field">
          <span className="field__label">{t("Aller le", "Outbound on")}</span>
          <input type="date" required value={q.departure_date} onChange={(e) => setQ({ ...q, departure_date: e.target.value })} />
        </label>
        <label className="field">
          <span className="field__label">{t("Retour le", "Return on")}</span>
          <input type="date" value={q.return_date} onChange={(e) => setQ({ ...q, return_date: e.target.value })} />
        </label>
        <CurrencyField label={t("Prix en", "Prices in")} value={q.currency} options={CURRENCIES} onChange={(currency) => setQ({ ...q, currency })} />
        <label className="tick toggle">
          <input type="checkbox" checked={hideRisky} onChange={(e) => setHideRisky(e.target.checked)} />
          {t("Masquer les vols qui exigent un visa de transit", "Hide flights that need a transit visa")}
        </label>
        <ActionButton className="button" phase={phase} busy={t("Recherche…", "Searching…")} done={t("C'est trouvé", "Found")}>
          {t("Chercher des vols", "Search flights")}
        </ActionButton>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {phase === "busy" && <AnalysisBones count={3} text={t("Je compare les vols et je vérifie chaque escale pour ton passeport…", "Comparing flights and checking every layover for your passport…")} />}
      {results && results.length === 0 && (
        <p className="empty">{t("Aucun vol sans risque pour ton passeport sur ces dates. Décoche le filtre pour voir toutes les offres.", "No risk-free flight for your passport on these dates. Untick the filter to see every offer.")}</p>
      )}
      {results && results.length > 0 && (
        <div className="results arrive">
          <div className="results__head">
            <p className="results__count">
              {t(`${results.length} vol${results.length > 1 ? "s" : ""}, du moins cher au plus cher`, `${results.length} flight${results.length > 1 ? "s" : ""}, cheapest first`)}
              {cached ? t(" (résultats de moins de 6 h)", " (results less than 6 h old)") : ""}. {t("Le tampon indique ce que ton passeport implique sur chaque trajet.", "The stamp shows what your passport means for each trip.")}
            </p>
            <button type="button" className="act button button--ghost" onClick={() => onFollow({ ...q, outbound_date: q.departure_date })}>
              {t("Suivre le prix de ce trajet", "Follow the price of this trip")}
            </button>
          </div>
          {insights?.price_level && (
            <p className="insight">
              {t("Google Flights juge les prix actuels", "Google Flights rates current prices as")} <strong>{t(LEVEL_TEXT[insights.price_level], LEVEL_TEXT_EN[insights.price_level])}</strong> {t("pour ces dates", "for these dates")}
              {insights.typical_low != null && insights.typical_high != null
                ? t(` (habituellement entre ${money(insights.typical_low, insights.currency)} et ${money(insights.typical_high, insights.currency)})`, ` (usually between ${money(insights.typical_low, insights.currency)} and ${money(insights.typical_high, insights.currency)})`)
                : ""}
              .
            </p>
          )}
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
