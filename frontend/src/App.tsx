import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";
import { PageBones } from "./components/Bones";
import { BudgetTab } from "./components/BudgetTab";
import { BuilderTab } from "./components/BuilderTab";
import { Langues } from "./components/Langues";
import { LinkTab } from "./components/LinkTab";
import { PassportPage } from "./components/PassportPage";
import { ProfileBar } from "./components/ProfileBar";
import { SearchTab } from "./components/SearchTab";
import { WatchTab } from "./components/WatchTab";
import type { BudgetPrefill, Meta, Profile, WatchPrefill } from "./types";
import { t, titrer, useLangue } from "./langue";

type Tab = "link" | "search" | "watch" | "builder" | "budget";

const tabs = (): { id: Tab; label: string }[] => [
  { id: "link", label: t("Vérifier un lien", "Check a link") },
  { id: "search", label: t("Chercher des vols", "Search flights") },
  { id: "watch", label: t("Suivre un prix", "Follow a price") },
  { id: "builder", label: t("Saisir un itinéraire", "Enter an itinerary") },
  { id: "budget", label: "Budget" },
];

const STORAGE_KEY = "passportsafe.profile";

function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Profile;
  } catch {
    /* stockage indisponible : profil par défaut */
  }
  return { passport: "SN", residence: "TR", documents: [] };
}

// La page de passeport tient à côté du titre sur un grand écran, sinon elle passe sous le formulaire.
const WIDE = window.matchMedia("(min-width: 1240px)");
const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      WIDE.addEventListener("change", changed);
      return () => WIDE.removeEventListener("change", changed);
    },
    () => WIDE.matches,
  );

export default function App() {
  const l = useLangue();
  const [tab, setTab] = useState<Tab>("link");
  const label = tab === "link" ? null : tabs().find((x) => x.id === tab)!.label;
  useEffect(() => titrer(label ? `${label} | PassportSafe` : t("PassportSafe : le bon vol pour ton passeport", "PassportSafe: the right flight for your passport"), t("Vérifie si un vol est faisable avec ton passeport : visas de transit, escales, entrée à destination et budget.", "Check whether a flight is possible with your passport: transit visas, layovers, entry at destination and budget.")));
  const wide = useWide();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [prefill, setPrefill] = useState<BudgetPrefill | null>(null);
  const [watchPrefill, setWatchPrefill] = useState<WatchPrefill | null>(null);

  useEffect(() => {
    api.meta().then(setMeta).catch((e: Error) => setError(e.message));
  }, [l]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      /* ignore */
    }
  }, [profile]);

  const page = meta && <PassportPage profile={profile} country={meta.countries.find((c) => c.code === profile.passport)?.name ?? profile.passport} />;

  return (
    <div className="page">
      <header className="masthead">
        <div className="masthead__inner">
          <div className="masthead__top">
            <p className="brand">PassportSafe</p>
            <Langues />
          </div>
          <h1 className="masthead__title">{t("Le vol le moins cher n'est pas toujours le bon pour ton passeport.", "The cheapest flight is not always the right one for your passport.")}</h1>
          <p className="masthead__lede">
            {t("Colle un vol, choisis ton passeport : on vérifie chaque escale (visa de transit, changement d'aéroport, escale trop longue) et l'entrée à destination, avant que tu paies. Puis on surveille le prix pour toi.", "Paste a flight, choose your passport: we check every layover (transit visa, change of airport, layover too long) and entry at your destination, before you pay. Then we watch the price for you.")}
          </p>
          {wide && page}
        </div>
      </header>

      <main className="main">
        {error && <p className="error" role="alert">{error}</p>}
        {!meta && !error && <PageBones />}
        {meta && (
          <>
            <ProfileBar meta={meta} profile={profile} onChange={setProfile} />
            <nav className="tabs" role="tablist" aria-label={t("Outils", "Tools")}>
              {tabs().map((item) => (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={tab === item.id}
                  className={`tabs__tab ${tab === item.id ? "is-active" : ""}`}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <div role="tabpanel">
              {tab === "link" && <LinkTab profile={profile} />}
              {tab === "link" && !wide && page}
              {tab === "search" && (
                <SearchTab
                  meta={meta}
                  profile={profile}
                  onUsePrice={(p) => {
                    setPrefill(p);
                    setTab("budget");
                  }}
                  onFollow={(p) => {
                    setWatchPrefill(p);
                    setTab("watch");
                  }}
                />
              )}
              {tab === "watch" && <WatchTab key={JSON.stringify(watchPrefill)} meta={meta} profile={profile} prefill={watchPrefill} />}
              {tab === "builder" && <BuilderTab profile={profile} />}
              {tab === "budget" && <BudgetTab meta={meta} prefill={prefill} />}
            </div>
          </>
        )}
      </main>

      <footer className="footer">
        <p>
          {t("Règles compilées à partir de sources officielles (France-Visas, Auswärtiges Amt, NetherlandsWorldwide, gouvernement espagnol, Commission européenne, UK Home Office) et du Passport Index. Les exigences changent : confirme toujours avec la compagnie aérienne ou l'ambassade avant d'acheter.", "Rules compiled from official sources (France-Visas, Auswärtiges Amt, NetherlandsWorldwide, Spanish government, European Commission, UK Home Office) and from Passport Index. Requirements change: always confirm with the airline or the embassy before you buy.")}
        </p>
        <p>
          <a href="https://github.com/Khadimrass/passportsafe">{t("Code sur GitHub", "Code on GitHub")}</a>
        </p>
      </footer>
    </div>
  );
}
