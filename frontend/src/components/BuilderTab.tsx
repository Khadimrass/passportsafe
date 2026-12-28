import { useRef, useState } from "react";
import { api } from "../api";
import type { Analysis, Profile, SegmentInput } from "../types";
import { AirportInput } from "./fields";
import { usePhase } from "../usePhase";
import { useRefaire } from "../useRefaire";
import { ActionButton } from "./ActionButton";
import { AnalysisView } from "./AnalysisView";
import { AnalysisBones } from "./Bones";
import { t } from "../langue";

interface JourneyInput {
  segments: SegmentInput[];
  single_ticket: boolean;
}

const emptySegment = (origin = ""): SegmentInput => ({ origin, destination: "", departure: "", arrival: "", carrier: "" });

export function BuilderTab({ profile }: { profile: Profile }) {
  const [journeys, setJourneys] = useState<JourneyInput[]>([
    {
      single_ticket: true,
      segments: [
        { origin: "IST", destination: "ADD", departure: "2027-05-24T23:55", arrival: "2027-05-25T05:20", carrier: "ET" },
        { origin: "ADD", destination: "TNR", departure: "2027-05-25T09:05", arrival: "2027-05-25T13:50", carrier: "ET" },
      ],
    },
  ]);
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  const updateSegment = (j: number, s: number, patch: Partial<SegmentInput>) =>
    setJourneys(journeys.map((jr, ji) => (ji !== j ? jr : { ...jr, segments: jr.segments.map((sg, si) => (si === s ? { ...sg, ...patch } : sg)) })));

  const addSegment = (j: number) =>
    setJourneys(journeys.map((jr, ji) => (ji !== j ? jr : { ...jr, segments: [...jr.segments, emptySegment(jr.segments[jr.segments.length - 1].destination)] })));

  const removeSegment = (j: number, s: number) =>
    setJourneys(journeys.map((jr, ji) => (ji !== j ? jr : { ...jr, segments: jr.segments.filter((_, si) => si !== s) })));

  const addReturn = () => {
    const back = [...journeys[0].segments]
      .reverse()
      .map((s) => ({ ...emptySegment(s.destination), destination: s.origin, carrier: s.carrier }));
    setJourneys([...journeys, { single_ticket: true, segments: back }]);
  };

  const again = useRef<() => Promise<Analysis>>();
  useRefaire(() => result && void again.current?.().then(setResult).catch(() => {}));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    if (journeys.some((j) => j.segments.some((s) => !s.origin || !s.destination))) return setError(t("Choisis l'aéroport de départ et d'arrivée de chaque vol.", "Choose the departure and arrival airport of each flight."));
    try {
      again.current = () => api.analyzeItinerary(profile, journeys);
      await run(async () => setResult(await again.current!()));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    }
  };

  return (
    <div className="tab">
      <p className="help">
        {t("Saisis chaque vol de ton itinéraire avec les heures locales. Utile pour un vol trouvé ailleurs que sur Google Flights, ou pour tester un trajet avant de l'acheter.", "Enter each flight of your itinerary with local times. Useful for a flight found elsewhere than on Google Flights, or to test a trip before you buy it.")}
      </p>
      <form onSubmit={submit} className="form">
        {journeys.map((jr, j) => (
          <fieldset key={j} className="builder">
            <legend>{j === 0 ? t("Aller", "Outbound") : t("Retour", "Return")}</legend>
            {jr.segments.map((s, si) => (
              <div key={si} className="builder__row">
                <AirportInput label={t("De", "From")} value={s.origin} onChange={(origin) => updateSegment(j, si, { origin })} />
                <AirportInput label={t("À", "To")} value={s.destination} onChange={(destination) => updateSegment(j, si, { destination })} />
                <label className="field">
                  <span className="field__label">{t("Départ (heure locale)", "Departure (local time)")}</span>
                  <input type="datetime-local" value={s.departure} onChange={(e) => updateSegment(j, si, { departure: e.target.value })} />
                </label>
                <label className="field">
                  <span className="field__label">{t("Arrivée (heure locale)", "Arrival (local time)")}</span>
                  <input type="datetime-local" value={s.arrival} onChange={(e) => updateSegment(j, si, { arrival: e.target.value })} />
                </label>
                <label className="field field--narrow">
                  <span className="field__label">{t("Compagnie", "Airline")}</span>
                  <input maxLength={2} placeholder="ET" value={s.carrier} onChange={(e) => updateSegment(j, si, { carrier: e.target.value.toUpperCase() })} />
                </label>
                {jr.segments.length > 1 && (
                  <button type="button" className="link-button builder__remove" onClick={() => removeSegment(j, si)}>
                    {t("Retirer ce vol", "Remove this flight")}
                  </button>
                )}
              </div>
            ))}
            <div className="builder__foot">
              <button type="button" className="act button button--ghost" onClick={() => addSegment(j)}>
                {t("Ajouter une correspondance", "Add a connection")}
              </button>
              <label className="tick toggle">
                <input
                  type="checkbox"
                  checked={!jr.single_ticket}
                  onChange={(e) => setJourneys(journeys.map((x, xi) => (xi === j ? { ...x, single_ticket: !e.target.checked } : x)))}
                />
                {t("Billets achetés séparément", "Tickets bought separately")}
              </label>
              {j > 0 && (
                <button type="button" className="link-button" onClick={() => setJourneys(journeys.filter((_, xi) => xi !== j))}>
                  {t("Supprimer le retour", "Remove the return")}
                </button>
              )}
            </div>
          </fieldset>
        ))}
        <div className="form__actions">
          {journeys.length === 1 && (
            <button type="button" className="act button button--ghost" onClick={addReturn}>
              {t("Ajouter le retour", "Add the return")}
            </button>
          )}
          <ActionButton className="button" phase={phase} busy={t("Analyse en cours…", "Checking…")} done={t("Itinéraire analysé", "Itinerary checked")}>
            {t("Analyser cet itinéraire", "Check this itinerary")}
          </ActionButton>
        </div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {phase === "busy" && <AnalysisBones text={t("Je vérifie chaque escale…", "Checking every layover…")} />}
      {result && (
        <div className="arrive">
          <AnalysisView analysis={result} />
        </div>
      )}
    </div>
  );
}
