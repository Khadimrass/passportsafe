import { t } from "../langue";

/** La forme de ce qui arrive, le temps que le serveur réponde. `text` est lu par les lecteurs d'écran. */
function Lines({ widths }: { widths: number[] }) {
  return (
    <>
      {widths.map((w, i) => (
        <span key={i} className="bone" style={{ width: `${w}%`, height: i === 0 ? 26 : 16 }} />
      ))}
    </>
  );
}

export function AnalysisBones({ text, count = 1 }: { text: string; count?: number }) {
  return (
    <div className="results">
      <p role="status" className="help">
        {text}
      </p>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="analysis bones">
          <Lines widths={count > 1 ? [34, 62, 72] : [38, 72, 62, 89, 55, 72]} />
        </div>
      ))}
    </div>
  );
}

export function PageBones() {
  return (
    <>
      <p role="status" className="sr-only">
        {t("Chargement…", "Loading…")}
      </p>
      <div aria-hidden="true" className="profile bones">
        <div className="bones bones--row">
          <span className="bone" style={{ flex: 1, height: 48 }} />
          <span className="bone" style={{ flex: 1, height: 48 }} />
        </div>
        <span className="bone" style={{ width: "55%", height: 16 }} />
      </div>
      <div aria-hidden="true" className="bones" style={{ marginTop: 34 }}>
        <span className="bone" style={{ width: "72%", height: 21 }} />
        <span className="bone" style={{ height: 96 }} />
        <span className="bone" style={{ width: 144, height: 48 }} />
      </div>
    </>
  );
}
