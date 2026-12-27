export type Origin = "BOS" | "LAX" | "NYC";

export type DealLabel = "steal" | "cheap" | "fair" | "high" | "miss";

export type Fare = {
  id: string;
  origin: Origin;
  destination: string;
  destinationCity: string;
  departDate: string;
  returnDate: string;
  nights: number;
  price: number;
  currency: "USD";
  airline: string;
  stops: number | null;
  source: string;
  observedAt: string;
  bookingUrl: string;
  fitsWindow: boolean;
  missReasons: string[];
  live: boolean;
};

export type ScoredFare = Fare & {
  score: number;
  label: DealLabel;
  reasons: string[];
  typicalPrice: number;
  vsTypicalPct: number;
  percentile: number | null;
};

export type Settings = {
  phone: string;
  ntfyTopic: string;
  minNights: number;
  maxNights: number;
  windowStart: string;
  windowEnd: string;
  bosCheapMax: number;
  laxCheapMax: number;
  nycCheapMax: number;
  alertsEnabled: boolean;
};

export type ScanLog = {
  at: string;
  message: string;
  level: "info" | "warn" | "deal";
};

export type AlertRecord = {
  at: string;
  fareId: string;
  price: number;
  channel: string;
  ok: boolean;
  detail: string;
};

export type PricePoint = {
  at: string;
  origin: Origin;
  bestPrice: number;
};

export type ProviderStatus = {
  id: string;
  name: string;
  ready: boolean;
  detail: string;
};

export type StoreState = {
  settings: Settings;
  fares: ScoredFare[];
  history: PricePoint[];
  logs: ScanLog[];
  alerts: AlertRecord[];
  lastScanAt: string | null;
  lastAlertByKey: Record<string, number>;
  providers: ProviderStatus[];
};
