import type { Airport, Analysis, BudgetResult, Meta, Profile, SearchResponse, SegmentInput, WatchView } from "./types";
import { langue, t } from "./langue";

const BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${langue() === "en" ? `${path}${path.includes("?") ? "&" : "?"}langue=en` : path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new Error(t("Le serveur ne répond pas. Vérifie que l'API tourne sur le port 8000.", "The server is not answering. Check that the API is running on port 8000."));
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail;
    if (typeof detail === "string") throw new Error(detail);
    if (Array.isArray(detail)) throw new Error(detail.map((d: { msg: string }) => d.msg).join(" ; "));
    throw new Error(t(`Erreur ${res.status}`, `Error ${res.status}`));
  }
  return body as T;
}

export const api = {
  meta: () => request<Meta>("/api/meta"),

  airports: (q: string) => request<Airport[]>(`/api/airports?q=${encodeURIComponent(q)}`),

  analyzeLink: (profile: Profile, url: string) =>
    request<Analysis>("/api/analyze/google-flights", { method: "POST", body: JSON.stringify({ profile, url }) }),

  analyzeItinerary: (profile: Profile, journeys: { segments: SegmentInput[]; single_ticket: boolean }[]) =>
    request<Analysis>("/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        profile,
        itinerary: {
          journeys: journeys.map((j) => ({
            single_ticket: j.single_ticket,
            segments: j.segments.map((s) => ({
              origin: s.origin,
              destination: s.destination,
              departure: s.departure || null,
              arrival: s.arrival || null,
              carrier: s.carrier || null,
            })),
          })),
        },
      }),
    }),

  search: (
    profile: Profile,
    q: { origin: string; destination: string; departure_date: string; return_date: string; currency: string },
    hideRisky: boolean,
  ) =>
    request<SearchResponse>(`/api/search?hide_risky=${hideRisky}`, {
      method: "POST",
      body: JSON.stringify({ profile, ...q, return_date: q.return_date || null }),
    }),

  createWatch: (
    profile: Profile,
    w: { origin: string; destination: string; outbound_date: string; return_date: string; currency: string; target_price: number | null; only_safe: boolean },
  ) =>
    request<WatchView>("/api/watches", {
      method: "POST",
      body: JSON.stringify({ profile, ...w, return_date: w.return_date || null }),
    }),

  getWatch: (token: string) => request<WatchView>(`/api/watches/${encodeURIComponent(token)}`),

  updateWatch: (token: string, patch: { target_price?: number | null; active?: boolean }) =>
    request<WatchView>(`/api/watches/${encodeURIComponent(token)}`, { method: "PATCH", body: JSON.stringify(patch) }),

  deleteWatch: async (token: string) => {
    const res = await fetch(`${BASE}/api/watches/${encodeURIComponent(token)}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(t(`Erreur ${res.status}`, `Error ${res.status}`));
  },

  checkWatch: (token: string) => request<WatchView>(`/api/watches/${encodeURIComponent(token)}/check`, { method: "POST" }),

  budget: (payload: Record<string, unknown>) =>
    request<BudgetResult>("/api/budget", { method: "POST", body: JSON.stringify(payload) }),
};
