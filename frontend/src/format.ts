import type { Status } from "./types";

export function duration(minutes: number | null | undefined): string {
  if (minutes == null) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function time(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

export function day(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T12:00` : iso);
  return d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}

export function money(value: number | null | undefined, currency: string | null | undefined): string {
  if (value == null || !currency) return "";
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value).toLocaleString("fr-FR")} ${currency}`;
  }
}

export function longDate(iso: string): string {
  return new Date(`${iso}T12:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export const STAMP_WORD: Record<Status, string> = {
  ok: "Voie libre",
  info: "Voie libre",
  action: "Démarches",
  check: "À vérifier",
  likely: "Risqué",
  required: "Visa requis",
  blocked: "Refusé",
};

export const STATUS_TONE: Record<Status, "go" | "todo" | "warn" | "stop"> = {
  ok: "go",
  info: "go",
  action: "todo",
  check: "warn",
  likely: "warn",
  required: "stop",
  blocked: "stop",
};

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const SOURCE_LABELS: [string, string][] = [
  ["passport-index-dataset", "Passport Index"],
  ["france-visas.gouv.fr", "France-Visas"],
  ["auswaertiges-amt.de", "Auswärtiges Amt"],
  ["netherlandsworldwide.nl", "NetherlandsWorldwide"],
  ["exteriores.gob.es", "Gouvernement espagnol"],
  ["ec.europa.eu", "Commission européenne"],
  ["gov.uk", "UK Home Office"],
  ["dofi.ibz.be", "Office des étrangers (Belgique)"],
];

/** Nom lisible d'une source à partir de son URL. */
export function sourceLabel(url: string): string {
  return SOURCE_LABELS.find(([needle]) => url.includes(needle))?.[1] ?? hostname(url);
}
