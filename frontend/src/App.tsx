import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "./api";
import { PageBones } from "./components/Bones";
import { BudgetTab } from "./components/BudgetTab";
import { BuilderTab } from "./components/BuilderTab";
import { LinkTab } from "./components/LinkTab";
import { PassportPage } from "./components/PassportPage";
import { ProfileBar } from "./components/ProfileBar";
import { SearchTab } from "./components/SearchTab";
import { WatchTab } from "./components/WatchTab";
import type { BudgetPrefill, Meta, Profile, WatchPrefill } from "./types";

type Tab = "link" | "search" | "watch" | "builder" | "budget";

const TABS: { id: Tab; label: string }[] = [
  { id: "link", label: "Vérifier un lien" },
  { id: "search", label: "Chercher des vols" },
  { id: "watch", label: "Suivre un prix" },
  { id: "builder", label: "Saisir un itinéraire" },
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
  const wide = useWide();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [tab, setTab] = useState<Tab>("link");
  const [prefill, setPrefill] = useState<BudgetPrefill | null>(null);
  const [watchPrefill, setWatchPrefill] = useState<WatchPrefill | null>(null);

  useEffect(() => {
    api.meta().then(setMeta).catch((e: Error) => setError(e.message));
  }, []);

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
          <p className="brand">PassportSafe</p>
          <h1 className="masthead__title">Le vol le moins cher n'est pas toujours le bon pour ton passeport.</h1>
          <p className="masthead__lede">
            Colle un vol, choisis ton passeport : on vérifie chaque escale (visa de transit, changement d'aéroport, escale trop
            longue) et l'entrée à destination, avant que tu paies. Puis on surveille le prix pour toi.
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
            <nav className="tabs" role="tablist" aria-label="Outils">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  className={`tabs__tab ${tab === t.id ? "is-active" : ""}`}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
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
          Règles compilées à partir de sources officielles (France-Visas, Auswärtiges Amt, NetherlandsWorldwide, gouvernement
          espagnol, Commission européenne, UK Home Office) et du Passport Index. Les exigences changent : confirme toujours avec la
          compagnie aérienne ou l'ambassade avant d'acheter.
        </p>
      </footer>
    </div>
  );
}
