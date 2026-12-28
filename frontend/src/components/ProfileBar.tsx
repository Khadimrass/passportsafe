import { useState } from "react";
import type { Meta, Profile } from "../types";
import { CountryField } from "./fields";
import { t } from "../langue";

interface Props {
  meta: Meta;
  profile: Profile;
  onChange: (p: Profile) => void;
}

const SAME = { fr: { value: "", label: "Même pays que le passeport" }, en: { value: "", label: "Same country as the passport" } };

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
    <section className="profile" aria-label={t("Ton profil de voyageur", "Your traveller profile")}>
      <div className="profile__row">
        <CountryField label={t("Mon passeport", "My passport")} meta={meta} value={profile.passport} onChange={(passport) => onChange({ ...profile, passport })} />
        <CountryField label={t("Je vis en", "I live in")} meta={meta} first={t(SAME.fr, SAME.en)} value={profile.residence ?? ""} onChange={(code) => onChange({ ...profile, residence: code || null })} />
        <button type="button" className="link-button profile__docs-toggle" aria-expanded={showDocs} onClick={() => setShowDocs(!showDocs)}>
          {profile.documents.length
            ? t(`${profile.documents.length} visa${profile.documents.length > 1 ? "s" : ""} ou titre${profile.documents.length > 1 ? "s" : ""} déclaré${profile.documents.length > 1 ? "s" : ""}`, `${profile.documents.length} visa${profile.documents.length > 1 ? "s" : ""} or permit${profile.documents.length > 1 ? "s" : ""} declared`)
            : t("J'ai d'autres visas ou titres de séjour", "I have other visas or residence permits")}
        </button>
      </div>
      {showDocs && (
        <div className="docs-in">
          <fieldset className="docs">
            <legend>
              {t("Coche ce que tu as en cours de validité : certains documents dispensent de visa de transit.", "Tick what you currently hold: some documents exempt you from a transit visa.")}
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
        {t("Analyse pour un passeport", "Checks made for a passport from")} {name(profile.passport)}
        {profile.residence && profile.residence !== profile.passport ? t(`, résident en ${name(profile.residence)}`, `, living in ${name(profile.residence)}`) : ""}.
      </p>
    </section>
  );
}
