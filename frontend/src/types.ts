export type Status = "ok" | "info" | "action" | "check" | "likely" | "required" | "blocked";

export interface Profile {
  passport: string;
  residence: string | null;
  documents: string[];
}

export interface Check {
  status: Status;
  status_label: string;
  title: string;
  detail: string;
  where: string | null;
  sources: string[];
}

export interface SegmentView {
  origin: string;
  origin_label: string;
  destination: string;
  destination_label: string;
  departure: string | null;
  arrival: string | null;
  date: string | null;
  carrier: string | null;
  carrier_name: string | null;
  flight_number: string | null;
  duration_minutes: number | null;
}

export interface TransitView {
  airport: string;
  airport_label: string;
  country: string | null;
  country_label: string;
  layover_minutes: number | null;
  change_airport: boolean;
  status: Status;
  checks: Check[];
}

export interface JourneyView {
  label: string;
  segments: SegmentView[];
  transits: TransitView[];
  status: Status;
}

export interface Analysis {
  status: Status;
  status_label: string;
  verdict: string;
  journeys: JourneyView[];
  destination: Check | null;
  destination_country: string | null;
  checks: Check[];
  price: number | null;
  currency: string | null;
  source: string | null;
  note: string | null;
  rules_as_of: string;
  disclaimer: string;
}

export interface Meta {
  countries: { code: string; name: string }[];
  documents: { code: string; label: string }[];
  rules_as_of: string;
  disclaimer: string;
  budget_destinations: string[];
  provider: "demo" | "duffel" | "google_flights";
  live_prices: boolean;
  telegram: boolean;
  max_active_watches: number;
}

export interface PriceInsights {
  currency: string;
  lowest_price: number | null;
  price_level: "low" | "typical" | "high" | null;
  typical_low: number | null;
  typical_high: number | null;
  history: [number, number][];
}

export interface SearchResponse {
  provider: string;
  live_prices: boolean;
  cached: boolean;
  count: number;
  results: Analysis[];
  insights: PriceInsights | null;
}

export interface Recommendation {
  decision: "buy" | "wait" | "watch";
  label: string;
  confidence: number | null;
  method: "model" | "rules";
  reasons: string[];
  probability_drop: number | null;
}

export interface SnapshotView {
  checked_at: string;
  provider: string;
  total_count: number;
  safe_count: number;
  cheapest_price: number | null;
  cheapest_safe_price: number | null;
  best_safe: { price: number; route: string; carriers: string; status: Status } | null;
  price_level: "low" | "typical" | "high" | null;
  typical_low: number | null;
  typical_high: number | null;
  decision: string | null;
}

export interface WatchView {
  token: string;
  id: number;
  origin: string;
  destination: string;
  outbound_date: string;
  return_date: string | null;
  currency: string;
  target_price: number | null;
  only_safe: boolean;
  active: boolean;
  created_at: string;
  last_checked_at: string | null;
  telegram_linked: boolean;
  telegram_link: string | null;
  google_flights_url: string;
  latest: SnapshotView | null;
  snapshots: SnapshotView[];
  history: [string, number][];
  recommendation: Recommendation | null;
  first_check_error?: string | null;
}

export interface WatchPrefill {
  origin: string;
  destination: string;
  outbound_date: string;
  return_date: string;
  currency: string;
}

export interface Airport {
  code: string;
  city: string;
  name: string;
  country: string;
  country_name: string;
}

export interface SegmentInput {
  origin: string;
  destination: string;
  departure: string;
  arrival: string;
  carrier: string;
}

export interface BudgetResult {
  currency: string;
  lines: { label: string; eur: number; target: number }[];
  total_eur: number;
  total_target: number;
  rates_date: string;
  rates_live: boolean;
  notes: string[];
  sources: string[];
  monthly_saving_target?: number;
  months_to_save?: number;
}

export interface BudgetPrefill {
  destination: string | null;
  flightPrice: number;
  flightCurrency: string;
}
