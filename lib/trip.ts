import type { Origin, Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  phone: "",
  ntfyTopic: "",
  minNights: 14,
  maxNights: 16,
  windowStart: "2027-08-20",
  windowEnd: "2027-09-16",
  bosCheapMax: 1250,
  laxCheapMax: 900,
  nycCheapMax: 950,
  alertsEnabled: true,
};

export const ORIGINS: { code: Origin; city: string; airport: string }[] = [
  { code: "BOS", city: "Boston", airport: "Logan" },
  { code: "LAX", city: "Los Angeles", airport: "LAX" },
  { code: "NYC", city: "New York", airport: "JFK / Newark" },
];

export const ORIGIN_CODES: Origin[] = ORIGINS.map((origin) => origin.code);

export const JAPAN_AIRPORTS: {
  code: string;
  city: string;
  cityCode: string;
}[] = [
  { code: "NRT", city: "Tokyo Narita", cityCode: "TYO" },
  { code: "HND", city: "Tokyo Haneda", cityCode: "TYO" },
  { code: "KIX", city: "Osaka Kansai", cityCode: "OSA" },
  { code: "NGO", city: "Nagoya", cityCode: "NGO" },
  { code: "FUK", city: "Fukuoka", cityCode: "FUK" },
  { code: "CTS", city: "Sapporo", cityCode: "SPK" },
  { code: "OKA", city: "Okinawa", cityCode: "OKA" },
];

export const CITY_NAMES: Record<string, string> = {
  TYO: "Tokyo",
  NRT: "Tokyo Narita",
  HND: "Tokyo Haneda",
  OSA: "Osaka",
  KIX: "Osaka Kansai",
  ITM: "Osaka Itami",
  NGO: "Nagoya",
  FUK: "Fukuoka",
  SPK: "Sapporo",
  CTS: "Sapporo",
  OKA: "Okinawa",
};

export function nightsBetween(departDate: string, returnDate: string): number {
  const ms = Date.parse(`${returnDate}T00:00:00Z`) - Date.parse(`${departDate}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function evaluateFit(
  departDate: string,
  returnDate: string,
  settings: Settings,
): { nights: number; fitsWindow: boolean; missReasons: string[] } {
  const nights = nightsBetween(departDate, returnDate);
  const missReasons: string[] = [];
  if (departDate < settings.windowStart) {
    missReasons.push(`Leaves before ${settings.windowStart}`);
  }
  if (departDate > settings.windowEnd) {
    missReasons.push(`Leaves after ${settings.windowEnd}`);
  }
  if (returnDate > settings.windowEnd) {
    missReasons.push(`Returns after ${settings.windowEnd}`);
  }
  if (returnDate <= departDate) {
    missReasons.push("Return is not after departure");
  }
  if (nights < settings.minNights) {
    missReasons.push(`Only ${nights} nights (need ${settings.minNights}+)`);
  }
  if (settings.maxNights && nights > settings.maxNights) {
    missReasons.push(`${nights} nights is longer than ${settings.maxNights}`);
  }
  return { nights, fitsWindow: missReasons.length === 0, missReasons };
}

export function cityName(code: string): string {
  return CITY_NAMES[code] ?? code;
}

export function googleFlightsUrl(
  origin: string,
  destination: string,
  departDate: string,
  returnDate: string,
): string {
  const query = `Flights from ${origin} to ${destination} on ${departDate} through ${returnDate}`;
  return `https://www.google.com/travel/flights?hl=en&curr=USD&q=${encodeURIComponent(query)}`;
}

export function typicalPrice(origin: Origin, destination: string): number {
  const tokyo = destination === "TYO" || destination === "NRT" || destination === "HND";
  if (origin === "LAX") {
    return tokyo ? 960 : 1050;
  }
  if (origin === "NYC") {
    return tokyo ? 1345 : 1450;
  }
  return tokyo ? 1620 : 1750;
}

export function cheapCap(origin: Origin, settings: Settings): number {
  if (origin === "BOS") return settings.bosCheapMax;
  if (origin === "NYC") return settings.nycCheapMax;
  return settings.laxCheapMax;
}

export function normalizeOrigin(code: string): Origin | null {
  if (code === "BOS" || code === "LAX" || code === "NYC") return code;
  if (code === "JFK" || code === "EWR" || code === "LGA") return "NYC";
  return null;
}

export function makeFareId(parts: {
  origin: string;
  destination: string;
  departDate: string;
  returnDate: string;
  airline: string;
  price: number;
  source: string;
}): string {
  return [
    parts.origin,
    parts.destination,
    parts.departDate,
    parts.returnDate,
    parts.airline,
    parts.price,
    parts.source,
  ].join("|");
}

export function validDatePairs(settings: Settings): { departDate: string; returnDate: string }[] {
  const pairs: { departDate: string; returnDate: string }[] = [];
  const start = Date.parse(`${settings.windowStart}T00:00:00Z`);
  const end = Date.parse(`${settings.windowEnd}T00:00:00Z`);
  for (let depart = start; depart <= end; depart += 86_400_000) {
    const minReturn = depart + settings.minNights * 86_400_000;
    const maxReturn = Math.min(end, depart + settings.maxNights * 86_400_000);
    for (let ret = minReturn; ret <= maxReturn; ret += 86_400_000) {
      pairs.push({
        departDate: new Date(depart).toISOString().slice(0, 10),
        returnDate: new Date(ret).toISOString().slice(0, 10),
      });
    }
  }
  return pairs;
}
