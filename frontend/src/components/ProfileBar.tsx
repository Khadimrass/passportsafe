import { useState } from "react";
import type { Meta, Profile } from "../types";
import { CountryField } from "./fields";

interface Props {
  meta: Meta;
  profile: Profile;
  onChange: (p: Profile) => void;
}

const SAME = { value: "", label: "Même pays que le passeport" };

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
        <CountryField label="Mon passeport" meta={meta} value={profile.passport} onChange={(passport) => onChange({ ...profile, passport })} />
        <CountryField label="Je vis en" meta={meta} first={SAME} value={profile.residence ?? ""} onChange={(code) => onChange({ ...profile, residence: code || null })} />
        <button type="button" className="link-button profile__docs-toggle" aria-expanded={showDocs} onClick={() => setShowDocs(!showDocs)}>
          {profile.documents.length
            ? `${profile.documents.length} visa${profile.documents.length > 1 ? "s" : ""} ou titre${profile.documents.length > 1 ? "s" : ""} déclaré${profile.documents.length > 1 ? "s" : ""}`
            : "J'ai d'autres visas ou titres de séjour"}
        </button>
      </div>
      {showDocs && (
        <div className="docs-in">
          <fieldset className="docs">
            <legend>
              Coche ce que tu as en cours de validité : certains documents dispensent de visa de transit.
            </legend>
            <div className="docs__grid">
              {meta.documents.map((d) => (
                <label key={d.code} className="tick docs__item">
                  <input type="checkbox" checked={profile.documents.includes(d.code)} onChange={() => toggleDoc(d.code)} />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}
      <p className="profile__hint">
        Analyse pour un passeport {name(profile.passport)}
        {profile.residence && profile.residence !== profile.passport ? `, résident en ${name(profile.residence)}` : ""}.
      </p>
    </section>
  );
}
