import { evaluateFit, googleFlightsUrl, makeFareId } from "../trip";
import type { Fare, Origin, ScoredFare, Settings } from "../types";

type SerpFlight = {
  price?: number;
  airline?: string;
  flights?: { airline?: string }[];
  layovers?: unknown[];
};

export function serpapiReady(): boolean {
  return Boolean(process.env.SERPAPI_API_KEY);
}

export async function confirmWithSerpApi(
  candidates: ScoredFare[],
  settings: Settings,
): Promise<Fare[]> {
  const key = process.env.SERPAPI_API_KEY;
  if (!key) return [];

  const unique = new Map<string, ScoredFare>();
  for (const fare of candidates) {
    if (!fare.fitsWindow) continue;
    const keyName = `${fare.origin}-${fare.departDate}-${fare.returnDate}`;
    if (!unique.has(keyName)) unique.set(keyName, fare);
    if (unique.size >= 4) break;
  }

  const confirmed: Fare[] = [];
  for (const fare of unique.values()) {
    const live = await searchOne(key, fare, settings);
    confirmed.push(...live);
  }
  return confirmed;
}

async function searchOne(key: string, fare: ScoredFare, settings: Settings): Promise<Fare[]> {
  const url = new URL("https://serpapi.com/search.json");
  url.searchParams.set("engine", "google_flights");
  url.searchParams.set("departure_id", fare.origin);
  url.searchParams.set("arrival_id", fare.destination === "TYO" ? "NRT" : fare.destination);
  url.searchParams.set("type", "1");
  url.searchParams.set("outbound_date", fare.departDate);
  url.searchParams.set("return_date", fare.returnDate);
  url.searchParams.set("currency", "USD");
  url.searchParams.set("hl", "en");
  url.searchParams.set("gl", "us");
  url.searchParams.set("api_key", key);

  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`SerpApi ${fare.origin}: ${response.status}`);
  }
  const payload = (await response.json()) as {
    best_flights?: SerpFlight[];
    other_flights?: SerpFlight[];
    price_insights?: { lowest_price?: number };
  };

  const options = [...(payload.best_flights ?? []), ...(payload.other_flights ?? [])];
  const observedAt = new Date().toISOString();
  const destination = fare.destination === "TYO" ? "NRT" : fare.destination;

  if (options.length === 0 && payload.price_insights?.lowest_price) {
    return [
      toFare({
        origin: fare.origin,
        destination,
        destinationCity: fare.destinationCity,
        departDate: fare.departDate,
        returnDate: fare.returnDate,
        price: payload.price_insights.lowest_price,
        airline: "Google Flights",
        stops: null,
        observedAt,
        settings,
      }),
    ];
  }

  return options.slice(0, 5).flatMap((option) => {
    if (!option.price) return [];
    return [
      toFare({
        origin: fare.origin,
        destination,
        destinationCity: fare.destinationCity,
        departDate: fare.departDate,
        returnDate: fare.returnDate,
        price: option.price,
        airline: option.flights?.[0]?.airline || option.airline || "Google Flights",
        stops: option.layovers?.length ?? null,
        observedAt,
        settings,
      }),
    ];
  });
}

function toFare(input: {
  origin: Origin;
  destination: string;
  destinationCity: string;
  departDate: string;
  returnDate: string;
  price: number;
  airline: string;
  stops: number | null;
  observedAt: string;
  settings: Settings;
}): Fare {
  const fit = evaluateFit(input.departDate, input.returnDate, input.settings);
  return {
    id: makeFareId({
      origin: input.origin,
      destination: input.destination,
      departDate: input.departDate,
      returnDate: input.returnDate,
      airline: input.airline,
      price: input.price,
      source: "SerpApi",
    }),
    origin: input.origin,
    destination: input.destination,
    destinationCity: input.destinationCity,
    departDate: input.departDate,
    returnDate: input.returnDate,
    nights: fit.nights,
    price: input.price,
    currency: "USD",
    airline: input.airline,
    stops: input.stops,
    source: "Google Flights via SerpApi",
    observedAt: input.observedAt,
    bookingUrl: googleFlightsUrl(input.origin, input.destination, input.departDate, input.returnDate),
    fitsWindow: fit.fitsWindow,
    missReasons: fit.missReasons,
    live: true,
  };
}
