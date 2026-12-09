import { useState } from "react";
import type { Meta, Profile } from "../types";

interface Props {
  meta: Meta;
  profile: Profile;
  onChange: (p: Profile) => void;
}

export function ProfileBar({ meta, profile, onChange }: Props) {
  const [showDocs, setShowDocs] = useState(profile.documents.length > 0);
  const name = (code: string | null) => meta.countries.find((c) => c.code === code)?.name ?? "";

  const toggleDoc = (code: string) => {
    const documents = profile.documents.includes(code)
      ? profile.documents.filter((d) => d !== code)
      : [...profile.documents, code];
    onChange({ ...profile, documents });
  };

  return (
    <section className="profile" aria-label="Ton profil de voyageur">
      <div className="profile__row">
        <label className="field">
          <span className="field__label">Mon passeport</span>
          <select value={profile.passport} onChange={(e) => onChange({ ...profile, passport: e.target.value })}>
            {meta.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Je vis en</span>
          <select
            value={profile.residence ?? ""}
            onChange={(e) => onChange({ ...profile, residence: e.target.value || null })}
          >
            <option value="">Même pays que le passeport</option>
            {meta.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="link-button profile__docs-toggle" aria-expanded={showDocs} onClick={() => setShowDocs(!showDocs)}>
          {profile.documents.length
            ? `${profile.documents.length} visa${profile.documents.length > 1 ? "s" : ""} ou titre${profile.documents.length > 1 ? "s" : ""} déclaré${profile.documents.length > 1 ? "s" : ""}`
            : "J'ai d'autres visas ou titres de séjour"}
        </button>
      </div>
      {showDocs && (
        <fieldset className="docs">
          <legend>
            Coche ce que tu as en cours de validité : certains documents dispensent de visa de transit.
          </legend>
          <div className="docs__grid">
            {meta.documents.map((d) => (
              <label key={d.code} className="docs__item">
                <input type="checkbox" checked={profile.documents.includes(d.code)} onChange={() => toggleDoc(d.code)} />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="profile__hint">
        Analyse pour un passeport {name(profile.passport)}
        {profile.residence && profile.residence !== profile.passport ? `, résident en ${name(profile.residence)}` : ""}.
      </p>
    </section>
  );
}
