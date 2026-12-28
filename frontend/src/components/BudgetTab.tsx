import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { hostname, money } from "../format";
import type { BudgetPrefill, BudgetResult, Meta } from "../types";
import { usePhase } from "../usePhase";
import { useRefaire } from "../useRefaire";
import { ActionButton } from "./ActionButton";
import { CountryField, CurrencyField, Field } from "./fields";
import { Menu } from "./Menu";
import { t } from "../langue";

const CURRENCIES = ["TRY", "EUR", "USD", "XOF", "XAF", "MAD", "GBP", "MGA"];

const styles = () => [
  { value: "petit_budget", label: t("Petit budget", "Small budget") },
  { value: "confort", label: t("Plus confortable", "More comfortable") },
];

interface Props {
  meta: Meta;
  prefill: BudgetPrefill | null;
}

export function BudgetTab({ meta, prefill }: Props) {
  const [form, setForm] = useState({
    destination: "MG",
    nights: 7,
    flight_price: 48879,
    flight_currency: "TRY",
    visa_fee: "",
    daily_budget: "",
    style: "petit_budget",
    extras: 60,
    safety_margin_pct: 10,
    target_currency: "TRY",
    months_to_save: "5",
  });
  const [result, setResult] = useState<BudgetResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, run] = usePhase();

  useEffect(() => {
    if (prefill) {
      setForm((f) => ({
        ...f,
        destination: prefill.destination ?? f.destination,
        flight_price: Math.round(prefill.flightPrice),
        flight_currency: prefill.flightCurrency,
      }));
    }
  }, [prefill]);

  const hasPreset = meta.budget_destinations.includes(form.destination);

  const again = useRef<() => Promise<BudgetResult>>();
  useRefaire(() => result && void again.current?.().then(setResult).catch(() => {}));

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    again.current = () =>
      api.budget({
          destination: form.destination || null,
          nights: Number(form.nights),
          flight_price: Number(form.flight_price),
          flight_currency: form.flight_currency,
          visa_fee: form.visa_fee === "" ? null : Number(form.visa_fee),
          daily_budget: form.daily_budget === "" ? null : Number(form.daily_budget),
          style: form.style,
          extras: Number(form.extras),
          safety_margin_pct: Number(form.safety_margin_pct),
          target_currency: form.target_currency,
          months_to_save: form.months_to_save === "" ? null : Number(form.months_to_save),
      });
    try {
      await run(async () => setResult(await again.current!()));
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="tab">
      <form onSubmit={submit} className="form form--grid">
        <CountryField label="Destination" meta={meta} value={form.destination} onChange={(destination) => setForm({ ...form, destination })} />
        <label className="field">
          <span className="field__label">{t("Jours sur place", "Days on the ground")}</span>
          <input type="number" min={1} max={120} value={form.nights} onChange={set("nights")} />
        </label>
        <label className="field">
          <span className="field__label">{t("Prix du vol", "Flight price")}</span>
          <input type="number" min={0} value={form.flight_price} onChange={set("flight_price")} />
        </label>
        <CurrencyField label={t("Devise du vol", "Flight currency")} value={form.flight_currency} options={CURRENCIES} onChange={(flight_currency) => setForm({ ...form, flight_currency })} />
        {hasPreset ? (
          <Field label={t("Style de voyage", "Travel style")}>
            <Menu label={t("Style de voyage", "Travel style")} value={form.style} choices={styles()} onChange={(style) => setForm({ ...form, style })} />
          </Field>
        ) : (
          <label className="field">
            <span className="field__label">{t("Budget par jour (€)", "Budget per day (€)")}</span>
            <input type="number" min={0} required value={form.daily_budget} onChange={set("daily_budget")} placeholder={t("ex. 35", "e.g. 35")} />
          </label>
        )}
        <label className="field">
          <span className="field__label">{t("Visa (€, vide = estimation)", "Visa (€, empty = estimate)")}</span>
          <input type="number" min={0} value={form.visa_fee} onChange={set("visa_fee")} />
        </label>
        <label className="field">
          <span className="field__label">{t("Santé, assurance, sorties (€)", "Health, insurance, outings (€)")}</span>
          <input type="number" min={0} value={form.extras} onChange={set("extras")} />
        </label>
        <label className="field field--narrow">
          <span className="field__label">{t("Marge (%)", "Margin (%)")}</span>
          <input type="number" min={0} max={100} value={form.safety_margin_pct} onChange={set("safety_margin_pct")} />
        </label>
        <CurrencyField label={t("Afficher en", "Show in")} value={form.target_currency} options={CURRENCIES} onChange={(target_currency) => setForm({ ...form, target_currency })} />
        <label className="field">
          <span className="field__label">{t("Épargner sur (mois)", "Save over (months)")}</span>
          <input type="number" min={1} max={60} value={form.months_to_save} onChange={set("months_to_save")} />
        </label>
        <ActionButton className="button" phase={phase} busy={t("Calcul…", "Working it out…")} done={t("Budget prêt", "Budget ready")}>
          {t("Calculer le budget", "Work out the budget")}
        </ActionButton>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {result && (
        <div className="budget arrive">
          <table className="budget__table">
            <tbody>
              {result.lines.map((l) => (
                <tr key={l.label}>
                  <th scope="row">{l.label}</th>
                  <td>{money(l.target, result.currency)}</td>
                  {result.currency !== "EUR" && <td className="budget__eur">{money(l.eur, "EUR")}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>{money(result.total_target, result.currency)}</td>
                {result.currency !== "EUR" && <td className="budget__eur">{money(result.total_eur, "EUR")}</td>}
              </tr>
            </tfoot>
          </table>
          {result.monthly_saving_target != null && (
            <p className="budget__saving">
              {t("Mets de côté", "Set aside")} <strong>{money(result.monthly_saving_target, result.currency)}</strong> {t(`par mois pendant ${result.months_to_save} mois.`, `a month for ${result.months_to_save} months.`)}
            </p>
          )}
          <ul className="budget__notes">
            {result.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            <li>
              {t("Taux de change du", "Exchange rates of")} {result.rates_date}
              {result.rates_live ? t(" (Banque centrale européenne).", " (European Central Bank).") : "."}
            </li>
          </ul>
          {result.sources.length > 0 && (
            <p className="sources">
              {t("Sources :", "Sources:")}{" "}
              {result.sources.map((s, i) => (
                <span key={s}>
                  {i > 0 && ", "}
                  <a href={s} target="_blank" rel="noreferrer">
                    {hostname(s)}
                  </a>
                </span>
              ))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
