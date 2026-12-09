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
  provider: "demo" | "duffel";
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
