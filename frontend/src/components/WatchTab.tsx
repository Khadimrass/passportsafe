import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { day, money } from "../format";
import type { Meta, Profile, WatchPrefill, WatchView } from "../types";
import { AirportInput, CurrencyField } from "./fields";
import { usePhase } from "../usePhase";
import { ActionButton } from "./ActionButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { PriceChart } from "./PriceChart";

const STORAGE_KEY = "passportsafe.watches";
const CURRENCIES = ["TRY", "EUR", "USD", "XOF", "MAD", "GBP"];

function loadTokens(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
}

function saveTokens(tokens: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    /* stockage indisponible */
  }
}

const tracked = (w: WatchView) => (w.only_safe ? w.latest?.cheapest_safe_price : w.latest?.cheapest_price) ?? null;

interface Props {
  meta: Meta;
  profile: Profile;
  prefill: WatchPrefill | null;
}

export function WatchTab({ meta, profile, prefill }: Props) {
  const [tokens, setTokens] = useState<string[]>(loadTokens);
  const [watches, setWatches] = useState<Record<string, WatchView>>({});
  const [selected, setSelected] = useState<string | null>(tokens[0] ?? null);
  const [creating, setCreating] = useState(tokens.length === 0 || prefill != null);
  const [form, setForm] = useState({
    origin: prefill?.origin ?? "IST",
    destination: prefill?.destination ?? "TNR",
    outbound_date: prefill?.outbound_date ?? "2027-05-24",
    return_date: prefill?.return_date ?? "2027-05-31",
    currency: prefill?.currency ?? "TRY",
    target_price: "",
    only_safe: true,
  });
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  const refresh = useCallback(async (list: string[]) => {
    const entries = await Promise.all(
      list.map((t) =>
        api
          .getWatch(t)
          .then((w) => [t, w] as const)
          .catch(() => null),
      ),
    );
    const found = Object.fromEntries(entries.filter((e): e is readonly [string, WatchView] => e !== null));
    setWatches(found);
    const alive = list.filter((t) => t in found);
    if (alive.length !== list.length) {
      setTokens(alive);
      saveTokens(alive);
    }
  }, []);

  useEffect(() => {
    refresh(tokens);
  }, [refresh, tokens]);

  const put = (w: WatchView) => setWatches((all) => ({ ...all, [w.token]: w }));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      let created: WatchView | undefined;
      await run(async () => {
        created = await api.createWatch(profile, {
          ...form,
          target_price: form.target_price === "" ? null : Number(form.target_price),
        });
      });
      if (!created) return;
      const w = created;
      await new Promise((r) => setTimeout(r, 700)); // le temps de voir « Suivi créé » avant de changer d'écran
      const next = [w.token, ...tokens];
      setTokens(next);
      saveTokens(next);
      put(w);
      setSelected(w.token);
      setCreating(false);
      if (w.first_check_error) setError(`Suivi créé, mais le premier relevé a échoué : ${w.first_check_error}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const current = selected ? watches[selected] : null;

  return (
    <div className="tab">
      <p className="help">
        Choisis un trajet et des dates : l'appli relève le prix chaque jour, ne garde que les vols possibles avec ton passeport, te dit
        s'il vaut mieux acheter ou attendre, et t'alerte sur Telegram quand le prix baisse.
      </p>
      {!meta.live_prices && (
        <p className="help help--box">
          Le serveur n'a pas encore de clé SerpApi : les relevés utilisent les données de démo et l'historique de prix reste vide. Ajoute
          SERPAPI_API_KEY sur Render pour suivre les vrais prix.
        </p>
      )}

      {tokens.length > 0 && (
        <nav className="watchlist" aria-label="Mes suivis">
          {tokens.map((t) => {
            const w = watches[t];
            return (
              <button key={t} type="button" className={`act watchlist__item ${t === selected && !creating ? "is-active" : ""}`} onClick={() => { setSelected(t); setCreating(false); }}>
                {w ? (
                  <>
                    <strong>{`${w.origin} → ${w.destination}`}</strong>
                    <span>{`${day(w.outbound_date)}${w.active ? "" : ", arrêté"}`}</span>
                    <span>{money(tracked(w), w.currency)}</span>
                  </>
                ) : (
                  [72, 55, 62].map((width, i) => <i key={i} aria-hidden="true" className="bone" style={{ width, height: 16, marginBlock: 3 }} />)
                )}
              </button>
            );
          })}
          <button type="button" className={`act watchlist__item watchlist__item--new ${creating ? "is-active" : ""}`} onClick={() => setCreating(true)}>
            Nouveau suivi
          </button>
        </nav>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {creating && (
        <form onSubmit={create} className="form form--grid">
          <AirportInput label="Départ" value={form.origin} onChange={(origin) => setForm({ ...form, origin })} />
          <AirportInput label="Arrivée" value={form.destination} onChange={(destination) => setForm({ ...form, destination })} />
          <label className="field">
            <span className="field__label">Aller le</span>
            <input type="date" required value={form.outbound_date} onChange={(e) => setForm({ ...form, outbound_date: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">Retour le</span>
            <input type="date" value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} />
          </label>
          <CurrencyField label="Devise" value={form.currency} options={CURRENCIES} onChange={(currency) => setForm({ ...form, currency })} />
          <label className="field">
            <span className="field__label">Prix cible (facultatif)</span>
            <input type="number" min={1} value={form.target_price} placeholder="ex. 45000" onChange={(e) => setForm({ ...form, target_price: e.target.value })} />
          </label>
          <label className="tick toggle">
            <input type="checkbox" checked={form.only_safe} onChange={(e) => setForm({ ...form, only_safe: e.target.checked })} />
            Ne suivre que les vols sans visa de transit pour mon passeport
          </label>
          <ActionButton className="button" phase={phase} busy="Premier relevé en cours…" done="Suivi créé">
            Suivre ce trajet
          </ActionButton>
        </form>
      )}

      {!creating && current && (
        <WatchDetail
          watch={current}
          onChange={put}
          onDeleted={() => {
            const next = tokens.filter((t) => t !== current.token);
            setTokens(next);
            saveTokens(next);
            setSelected(next[0] ?? null);
            setCreating(next.length === 0);
          }}
          onError={setError}
        />
      )}
    </div>
  );
}

const DECISION_TONE = { buy: "go", wait: "todo", watch: "neutral" } as const;

function WatchDetail({ watch: w, onChange, onDeleted, onError }: { watch: WatchView; onChange: (w: WatchView) => void; onDeleted: () => void; onError: (m: string | null) => void }) {
  const [target, setTarget] = useState(w.target_price?.toString() ?? "");
  const [confirming, setConfirming] = useState(false);
  const [pricing, runPrice] = usePhase();
  const [saving, runSave] = usePhase();
  const [other, runOther] = usePhase(0);
  const busy = [pricing, saving, other].includes("busy");
  const price = tracked(w);
  const rec = w.recommendation;
  const best = w.latest?.best_safe;

  useEffect(() => setTarget(w.target_price?.toString() ?? ""), [w.token, w.target_price]);

  const send = async (via: typeof runOther, fn: () => Promise<WatchView | void>) => {
    onError(null);
    try {
      await via(async () => {
        const res = await fn();
        if (res) onChange(res);
      });
    } catch (err) {
      onError((err as Error).message);
    }
  };

  return (
    <article className="watch arrive" key={w.token}>
      <header className="watch__head">
        <div>
          <p className="watch__route">
            {w.origin} → {w.destination}
          </p>
          <p className="watch__dates">
            {day(w.outbound_date)}
            {w.return_date ? ` au ${day(w.return_date)}` : ", aller simple"}
            {w.last_checked_at ? `. Dernier relevé : ${new Date(`${w.last_checked_at}Z`).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}` : ""}
          </p>
        </div>
        <div className="watch__price">
          <span className="watch__price-value">{money(price, w.currency)}</span>
          <span className="watch__price-label">{w.only_safe ? "moins cher sans visa de transit" : "moins cher"}</span>
        </div>
      </header>

      {rec && (
        <section className={`signal signal--${DECISION_TONE[rec.decision]}`} aria-label="Conseil">
          <p className="signal__decision">{rec.label}</p>
          <ul className="signal__reasons">
            {rec.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
      )}

      {w.latest && (
        <p className="watch__facts">
          {w.latest.safe_count} vol{w.latest.safe_count > 1 ? "s" : ""} sans visa de transit sur {w.latest.total_count}
          {best ? `. Le moins cher : ${best.route}, ${best.carriers}.` : "."}
          {w.latest.cheapest_price != null && w.latest.cheapest_safe_price != null && w.latest.cheapest_price < w.latest.cheapest_safe_price
            ? ` Le vol le moins cher toutes escales confondues (${money(w.latest.cheapest_price, w.currency)}) passe par une escale à risque pour ton passeport.`
            : ""}
        </p>
      )}

      <PriceChart history={w.history} currency={w.currency} typicalLow={w.latest?.typical_low} typicalHigh={w.latest?.typical_high} target={w.target_price} />

      <div className="watch__actions">
        {w.telegram_linked ? (
          <p className="watch__telegram">Alertes Telegram activées pour ce suivi.</p>
        ) : w.telegram_link ? (
          <a className="act button" href={w.telegram_link} target="_blank" rel="noreferrer">
            Recevoir les alertes sur Telegram
          </a>
        ) : null}
        <a className="act button button--ghost" href={w.google_flights_url} target="_blank" rel="noreferrer">
          Ouvrir sur Google Flights
        </a>
        <ActionButton type="button" className="button button--ghost" phase={pricing} busy="Relevé en cours…" done="Prix à jour" disabled={busy} onClick={() => send(runPrice, () => api.checkWatch(w.token))}>
          Relever le prix maintenant
        </ActionButton>
      </div>

      <form
        className="watch__target"
        onSubmit={(e) => {
          e.preventDefault();
          send(runSave, () => api.updateWatch(w.token, { target_price: target === "" ? null : Number(target) }));
        }}
      >
        <label className="field">
          <span className="field__label">Prix cible ({w.currency})</span>
          <input type="number" min={1} value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Aucun" />
        </label>
        <ActionButton className="button button--ghost" phase={saving} busy="Envoi…" done="Enregistré" disabled={busy}>
          Enregistrer
        </ActionButton>
      </form>

      <div className="watch__danger">
        <button type="button" className="link-button" disabled={busy} onClick={() => send(runOther, () => api.updateWatch(w.token, { active: !w.active }))}>
          {w.active ? "Mettre en pause" : "Reprendre le suivi"}
        </button>
        <button
          type="button"
          className="link-button"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Supprimer le suivi
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          title={`Supprimer le suivi ${w.origin} → ${w.destination} ?`}
          text="Les relevés de prix et les alertes de ce suivi seront effacés. Cette action est définitive."
          action="Supprimer"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            send(runOther, async () => {
              await api.deleteWatch(w.token);
              onDeleted();
            });
          }}
        />
      )}
    </article>
  );
}
