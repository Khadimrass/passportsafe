import { useEffect, useState } from "react";
import { api } from "../api";
import { hostname, money } from "../format";
import type { BudgetPrefill, BudgetResult, Meta } from "../types";

const CURRENCIES = ["TRY", "EUR", "USD", "XOF", "XAF", "MAD", "GBP", "MGA"];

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

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    try {
      setResult(
        await api.budget({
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
        }),
      );
    } catch (err) {
      setResult(null);
      setError((err as Error).message);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="tab">
      <form onSubmit={submit} className="form form--grid">
        <label className="field">
          <span className="field__label">Destination</span>
          <select value={form.destination} onChange={set("destination")}>
            {meta.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Jours sur place</span>
          <input type="number" min={1} max={120} value={form.nights} onChange={set("nights")} />
        </label>
        <label className="field">
          <span className="field__label">Prix du vol</span>
          <input type="number" min={0} value={form.flight_price} onChange={set("flight_price")} />
        </label>
        <label className="field field--narrow">
          <span className="field__label">Devise du vol</span>
          <select value={form.flight_currency} onChange={set("flight_currency")}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {hasPreset ? (
          <label className="field">
            <span className="field__label">Style de voyage</span>
            <select value={form.style} onChange={set("style")}>
              <option value="petit_budget">Petit budget</option>
              <option value="confort">Plus confortable</option>
            </select>
          </label>
        ) : (
          <label className="field">
            <span className="field__label">Budget par jour (€)</span>
            <input type="number" min={0} required value={form.daily_budget} onChange={set("daily_budget")} placeholder="ex. 35" />
          </label>
        )}
        <label className="field">
          <span className="field__label">Visa (€, vide = estimation)</span>
          <input type="number" min={0} value={form.visa_fee} onChange={set("visa_fee")} />
        </label>
        <label className="field">
          <span className="field__label">Santé, assurance, sorties (€)</span>
          <input type="number" min={0} value={form.extras} onChange={set("extras")} />
        </label>
        <label className="field field--narrow">
          <span className="field__label">Marge (%)</span>
          <input type="number" min={0} max={100} value={form.safety_margin_pct} onChange={set("safety_margin_pct")} />
        </label>
        <label className="field field--narrow">
          <span className="field__label">Afficher en</span>
          <select value={form.target_currency} onChange={set("target_currency")}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Épargner sur (mois)</span>
          <input type="number" min={1} max={60} value={form.months_to_save} onChange={set("months_to_save")} />
        </label>
        <button className="button">Calculer le budget</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {result && (
        <div className="budget">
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
              Mets de côté <strong>{money(result.monthly_saving_target, result.currency)}</strong> par mois pendant {result.months_to_save} mois.
            </p>
          )}
          <ul className="budget__notes">
            {result.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            <li>
              Taux de change du {result.rates_date}
              {result.rates_live ? " (Banque centrale européenne)." : "."}
            </li>
          </ul>
          {result.sources.length > 0 && (
            <p className="sources">
              Sources :{" "}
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
