import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { day, locale, money } from "../format";
import type { Meta, Profile, WatchPrefill, WatchView } from "../types";
import { AirportInput, CurrencyField } from "./fields";
import { usePhase } from "../usePhase";
import { useRefaire } from "../useRefaire";
import { ActionButton } from "./ActionButton";
import { ConfirmDialog } from "./ConfirmDialog";
import { PriceChart } from "./PriceChart";
import { t } from "../langue";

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
      list.map((token) =>
        api
          .getWatch(token)
          .then((w) => [token, w] as const)
          .catch(() => null),
      ),
    );
    const found = Object.fromEntries(entries.filter((e): e is readonly [string, WatchView] => e !== null));
    setWatches(found);
    const alive = list.filter((token) => token in found);
    if (alive.length !== list.length) {
      setTokens(alive);
      saveTokens(alive);
    }
  }, []);

  useEffect(() => {
    refresh(tokens);
  }, [refresh, tokens]);

  useRefaire(() => void refresh(tokens));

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
      if (w.first_check_error) setError(t(`Suivi créé, mais le premier relevé a échoué : ${w.first_check_error}`, `Watch created, but the first reading failed: ${w.first_check_error}`));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const current = selected ? watches[selected] : null;

  return (
    <div className="tab">
      <p className="help">
        {t("Choisis un trajet et des dates : l'appli relève le prix chaque jour, ne garde que les vols possibles avec ton passeport, te dit s'il vaut mieux acheter ou attendre, et t'alerte sur Telegram quand le prix baisse.", "Choose a trip and dates: the app reads the price every day, keeps only the flights possible with your passport, tells you whether to buy or wait, and alerts you on Telegram when the price drops.")}
      </p>
      {!meta.live_prices && (
        <p className="help help--box">
          {t("Le serveur n'a pas encore de clé SerpApi : les relevés utilisent les données de démo et l'historique de prix reste vide. Ajoute SERPAPI_API_KEY sur Render pour suivre les vrais prix.", "The server has no SerpApi key yet: readings use the demo data and the price history stays empty. Add SERPAPI_API_KEY on Render to follow real prices.")}
        </p>
      )}

      {tokens.length > 0 && (
        <nav className="watchlist" aria-label={t("Mes suivis", "My watches")}>
          {tokens.map((token) => {
            const w = watches[token];
            return (
              <button key={token} type="button" className={`act watchlist__item ${token === selected && !creating ? "is-active" : ""}`} onClick={() => { setSelected(token); setCreating(false); }}>
                {w ? (
                  <>
                    <strong>{`${w.origin} → ${w.destination}`}</strong>
                    <span>{`${day(w.outbound_date)}${w.active ? "" : t(", arrêté", ", stopped")}`}</span>
                    <span>{money(tracked(w), w.currency)}</span>
                  </>
                ) : (
                  [72, 55, 62].map((width, i) => <i key={i} aria-hidden="true" className="bone" style={{ width, height: 16, marginBlock: 3 }} />)
                )}
              </button>
            );
          })}
          <button type="button" className={`act watchlist__item watchlist__item--new ${creating ? "is-active" : ""}`} onClick={() => setCreating(true)}>
            {t("Nouveau suivi", "New watch")}
          </button>
        </nav>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {creating && (
        <form onSubmit={create} className="form form--grid">
          <AirportInput label={t("Départ", "From")} value={form.origin} onChange={(origin) => setForm({ ...form, origin })} />
          <AirportInput label={t("Arrivée", "To")} value={form.destination} onChange={(destination) => setForm({ ...form, destination })} />
          <label className="field">
            <span className="field__label">{t("Aller le", "Outbound on")}</span>
            <input type="date" required value={form.outbound_date} onChange={(e) => setForm({ ...form, outbound_date: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">{t("Retour le", "Return on")}</span>
            <input type="date" value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} />
          </label>
          <CurrencyField label={t("Devise", "Currency")} value={form.currency} options={CURRENCIES} onChange={(currency) => setForm({ ...form, currency })} />
          <label className="field">
            <span className="field__label">{t("Prix cible (facultatif)", "Target price (optional)")}</span>
            <input type="number" min={1} value={form.target_price} placeholder={t("ex. 45000", "e.g. 45000")} onChange={(e) => setForm({ ...form, target_price: e.target.value })} />
          </label>
          <label className="tick toggle">
            <input type="checkbox" checked={form.only_safe} onChange={(e) => setForm({ ...form, only_safe: e.target.checked })} />
            {t("Ne suivre que les vols sans visa de transit pour mon passeport", "Only follow flights without a transit visa for my passport")}
          </label>
          <ActionButton className="button" phase={phase} busy={t("Premier relevé en cours…", "First reading…")} done={t("Suivi créé", "Watch created")}>
            {t("Suivre ce trajet", "Follow this trip")}
          </ActionButton>
        </form>
      )}

      {!creating && current && (
        <WatchDetail
          watch={current}
          onChange={put}
          onDeleted={() => {
            const next = tokens.filter((token) => token !== current.token);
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
            {w.return_date ? t(` au ${day(w.return_date)}`, ` to ${day(w.return_date)}`) : t(", aller simple", ", one way")}
            {w.last_checked_at ? `${t(". Dernier relevé : ", ". Last reading: ")}${new Date(`${w.last_checked_at}Z`).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}` : ""}
          </p>
        </div>
        <div className="watch__price">
          <span className="watch__price-value">{money(price, w.currency)}</span>
          <span className="watch__price-label">{w.only_safe ? t("moins cher sans visa de transit", "cheapest without a transit visa") : t("moins cher", "cheapest")}</span>
        </div>
      </header>

      {rec && (
        <section className={`signal signal--${DECISION_TONE[rec.decision]}`} aria-label={t("Conseil", "Advice")}>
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
          {t(`${w.latest.safe_count} vol${w.latest.safe_count > 1 ? "s" : ""} sans visa de transit sur ${w.latest.total_count}`, `${w.latest.safe_count} flight${w.latest.safe_count > 1 ? "s" : ""} without a transit visa out of ${w.latest.total_count}`)}
          {best ? `${t(". Le moins cher : ", ". Cheapest: ")}${best.route}, ${best.carriers}.` : "."}
          {w.latest.cheapest_price != null && w.latest.cheapest_safe_price != null && w.latest.cheapest_price < w.latest.cheapest_safe_price
            ? t(
                ` Le vol le moins cher toutes escales confondues (${money(w.latest.cheapest_price, w.currency)}) passe par une escale à risque pour ton passeport.`,
                ` The cheapest flight of all (${money(w.latest.cheapest_price, w.currency)}) goes through a layover that is risky for your passport.`,
              )
            : ""}
        </p>
      )}

      <PriceChart history={w.history} currency={w.currency} typicalLow={w.latest?.typical_low} typicalHigh={w.latest?.typical_high} target={w.target_price} />

      <div className="watch__actions">
        {w.telegram_linked ? (
          <p className="watch__telegram">{t("Alertes Telegram activées pour ce suivi.", "Telegram alerts are on for this watch.")}</p>
        ) : w.telegram_link ? (
          <a className="act button" href={w.telegram_link} target="_blank" rel="noreferrer">
            {t("Recevoir les alertes sur Telegram", "Get alerts on Telegram")}
          </a>
        ) : null}
        <a className="act button button--ghost" href={w.google_flights_url} target="_blank" rel="noreferrer">
          {t("Ouvrir sur Google Flights", "Open on Google Flights")}
        </a>
        <ActionButton type="button" className="button button--ghost" phase={pricing} busy={t("Relevé en cours…", "Reading…")} done={t("Prix à jour", "Price up to date")} disabled={busy} onClick={() => send(runPrice, () => api.checkWatch(w.token))}>
          {t("Relever le prix maintenant", "Read the price now")}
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
          <span className="field__label">{t("Prix cible", "Target price")} ({w.currency})</span>
          <input type="number" min={1} value={target} onChange={(e) => setTarget(e.target.value)} placeholder={t("Aucun", "None")} />
        </label>
        <ActionButton className="button button--ghost" phase={saving} busy={t("Envoi…", "Sending…")} done={t("Enregistré", "Saved")} disabled={busy}>
          {t("Enregistrer", "Save")}
        </ActionButton>
      </form>

      <div className="watch__danger">
        <button type="button" className="link-button" disabled={busy} onClick={() => send(runOther, () => api.updateWatch(w.token, { active: !w.active }))}>
          {w.active ? t("Mettre en pause", "Pause") : t("Reprendre le suivi", "Resume")}
        </button>
        <button
          type="button"
          className="link-button"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          {t("Supprimer le suivi", "Delete the watch")}
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          title={t(`Supprimer le suivi ${w.origin} → ${w.destination} ?`, `Delete the watch ${w.origin} → ${w.destination}?`)}
          text={t("Les relevés de prix et les alertes de ce suivi seront effacés. Cette action est définitive.", "The price readings and alerts of this watch will be erased. This cannot be undone.")}
          action={t("Supprimer", "Delete")}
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
