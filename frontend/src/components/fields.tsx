import { type ReactNode, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { Choice } from "../choices";
import type { Airport, Meta } from "../types";
import { Flag } from "./Flag";
import { Menu } from "./Menu";

/** Un nom au-dessus d'un menu. Le bouton du menu porte déjà ce nom : il n'est pas lu deux fois. */
export function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`field ${className}`}>
      <span className="field__label" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

export function CountryField({ label, meta, value, onChange, first }: { label: string; meta: Meta; value: string; onChange: (code: string) => void; first?: Choice<string> }) {
  const choices = useMemo(() => {
    const all = meta.countries.map((c) => ({ value: c.code, label: c.name, keywords: c.code, icon: <Flag code={c.code} /> }));
    all.sort((a, b) => a.label.localeCompare(b.label, "fr")); // « Sénégal » avant « Serbie »
    return first ? [first, ...all] : all;
  }, [meta, first]);
  return (
    <Field label={label}>
      <Menu label={label} search="Chercher un pays" value={value} choices={choices} onChange={onChange} />
    </Field>
  );
}

const NAMES: Record<string, string> = {
  TRY: "livre turque",
  EUR: "euro",
  USD: "dollar américain",
  XOF: "franc CFA (Ouest)",
  XAF: "franc CFA (Centre)",
  MAD: "dirham marocain",
  GBP: "livre sterling",
  MGA: "ariary malgache",
};

export function CurrencyField({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (code: string) => void }) {
  return (
    <Field label={label}>
      <Menu label={label} value={value} choices={options.map((c) => ({ value: c, label: c, detail: NAMES[c] }))} onChange={onChange} />
    </Field>
  );
}

const choice = (a: Airport): Choice<string> => ({ value: a.code, label: a.city, detail: `${a.code}, ${a.country_name}` });

/** Aéroport : on cherche par ville, nom ou code, le serveur répond à chaque lettre. */
export function AirportInput({ label, value, onChange }: { label: string; value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Airport[]>([]);
  const [loading, setLoading] = useState(false);
  const [city, setCity] = useState<Airport | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      setLoading(true);
      api
        .airports(q)
        .then((r) => live && setFound(r))
        .catch(() => live && setFound([]))
        .finally(() => live && setLoading(false));
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);

  // Le nom de la ville, pour un code déjà rempli.
  useEffect(() => {
    if (!value || city?.code === value) return;
    let live = true;
    api
      .airports(value)
      .then((r) => live && setCity(r.find((a) => a.code === value) ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [value, city]);

  return (
    <Field label={label}>
      <Menu
        label={label}
        search="Ville ou code, ex. IST"
        hint="Écris une ville ou un code d'aéroport."
        empty="Choisir un aéroport"
        value={value}
        selected={value ? { value, label: city?.code === value ? `${value} · ${city.city}` : value } : undefined}
        choices={q.length < 2 ? [] : found.map(choice)}
        loading={loading}
        onQuery={(text) => {
          setQuery(text);
          setLoading(text.trim().length >= 2);
          if (text.trim().length < 2) setFound([]);
        }}
        onChange={(code) => {
          setCity(found.find((a) => a.code === code) ?? null);
          onChange(code);
        }}
      />
    </Field>
  );
}
