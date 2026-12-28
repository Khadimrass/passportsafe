import type { Status } from "./types";
import { t } from "./langue";

/** Dates et nombres : à la française ou à l'anglaise. */
export const locale = () => t("fr-FR", "en-GB");

export function duration(minutes: number | null | undefined): string {
  if (minutes == null) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function time(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
}

export function day(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T12:00` : iso);
  return d.toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short" });
}

export function money(value: number | null | undefined, currency: string | null | undefined): string {
  if (value == null || !currency) return "";
  try {
    return new Intl.NumberFormat(locale(), { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value).toLocaleString(locale())} ${currency}`;
  }
}

export function longDate(iso: string): string {
  return new Date(`${iso}T12:00`).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
}

const STAMP_FR: Record<Status, string> = {
  ok: "Voie libre",
  info: "Voie libre",
  action: "Démarches",
  check: "À vérifier",
  likely: "Risqué",
  required: "Visa requis",
  blocked: "Refusé",
};

const STAMP_EN: Record<Status, string> = {
  ok: "Clear",
  info: "Clear",
  action: "Paperwork",
  check: "To check",
  likely: "Risky",
  required: "Visa needed",
  blocked: "Refused",
};

export const stampWord = (status: Status) => t(STAMP_FR, STAMP_EN)[status];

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

const sourceLabels = (): [string, string][] => [
  ["passport-index-dataset", "Passport Index"],
  ["france-visas.gouv.fr", "France-Visas"],
  ["auswaertiges-amt.de", "Auswärtiges Amt"],
  ["netherlandsworldwide.nl", "NetherlandsWorldwide"],
  ["exteriores.gob.es", t("Gouvernement espagnol", "Spanish government")],
  ["ec.europa.eu", t("Commission européenne", "European Commission")],
  ["gov.uk", "UK Home Office"],
  ["dofi.ibz.be", t("Office des étrangers (Belgique)", "Immigration Office (Belgium)")],
];

/** Nom lisible d'une source à partir de son URL. */
export function sourceLabel(url: string): string {
  return sourceLabels().find(([needle]) => url.includes(needle))?.[1] ?? hostname(url);
}
