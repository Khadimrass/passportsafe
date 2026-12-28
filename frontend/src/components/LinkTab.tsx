import { useRef, useState } from "react";
import { api } from "../api";
import type { Analysis, Profile } from "../types";
import { usePhase } from "../usePhase";
import { useRefaire } from "../useRefaire";
import { ActionButton } from "./ActionButton";
import { AnalysisView } from "./AnalysisView";
import { AnalysisBones } from "./Bones";
import { t } from "../langue";

export function LinkTab({ profile }: { profile: Profile }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  const again = useRef<() => Promise<Analysis>>();
  useRefaire(() => result && void again.current?.().then(setResult).catch(() => {}));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      again.current = () => api.analyzeLink(profile, url);
      await run(async () => setResult(await again.current!()));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    }
  };

  return (
    <div className="tab">
      <form onSubmit={submit} className="form">
        <label className="field field--wide">
          <span className="field__label">{t("Lien Google Flights", "Google Flights link")}</span>
          <textarea
            rows={3}
            required
            value={url}
            placeholder="https://www.google.com/travel/flights/booking?tfs=…"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <p className="help">
          {t("Sur Google Flights, choisis ton vol aller puis ton vol retour. Quand la page « Options de réservation » s'affiche, copie l'adresse de la page et colle-la ici.", "On Google Flights, choose your outbound flight, then your return flight. When the \"Booking options\" page appears, copy the page address and paste it here.")}
        </p>
        <ActionButton className="button" phase={phase} busy={t("Analyse en cours…", "Checking…")} done={t("Vol analysé", "Flight checked")} disabled={!url.trim()}>
          {t("Analyser ce vol", "Check this flight")}
        </ActionButton>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {phase === "busy" && <AnalysisBones text={t("Je décode le lien et je vérifie chaque escale…", "Decoding the link and checking every layover…")} />}
      {result && (
        <div className="arrive">
          <AnalysisView analysis={result} />
        </div>
      )}
    </div>
  );
}
