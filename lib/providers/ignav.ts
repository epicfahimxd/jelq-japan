import { ORIGIN_CODES, cityName, evaluateFit, googleFlightsUrl, makeFareId } from "../trip";
import type { Fare, Origin, Settings } from "../types";

type IgnavDate = {
  departure_date: string;
  return_date?: string;
  price: { amount: number; currency: string } | null;
  status: string;
};

const DESTINATIONS = ["NRT", "HND", "KIX"];
function stayOptions(settings: Settings): number[] {
  const stays = new Set<number>([settings.minNights, settings.minNights + 1, settings.maxNights]);
  return [...stays].filter((value) => value >= settings.minNights && value <= settings.maxNights);
}

export function ignavReady(): boolean {
  return Boolean(process.env.IGNAV_API_KEY);
}

export async function fetchIgnavFares(settings: Settings): Promise<Fare[]> {
  const key = process.env.IGNAV_API_KEY;
  if (!key) return [];

  const origins: Origin[] = ORIGIN_CODES;
  const jobs = origins.flatMap((origin) =>
    DESTINATIONS.flatMap((destination) =>
      stayOptions(settings).map((stayDays) => fetchCalendar(key, origin, destination, stayDays, settings)),
    ),
  );

  const fares: Fare[] = [];
  for (let i = 0; i < jobs.length; i += 4) {
    const slice = jobs.slice(i, i + 4);
    const batches = await Promise.allSettled(slice);
    for (const batch of batches) {
      if (batch.status === "fulfilled") fares.push(...batch.value);
    }
  }
  return fares;
}

async function fetchCalendar(
  key: string,
  origin: Origin,
  destination: string,
  stayDays: number,
  settings: Settings,
): Promise<Fare[]> {
  const response = await fetch("https://ignav.com/api/fares/cheapest-dates", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": key,
    },
    body: JSON.stringify({
      origin,
      destination,
      departure_date_range: {
        start: settings.windowStart,
        end: settings.windowEnd,
      },
      stay_days: stayDays,
      adults: 1,
      market: "US",
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Ignav ${origin}-${destination} ${stayDays}n: ${response.status}`);
  }

  const payload = (await response.json()) as { dates?: IgnavDate[]; observed_at?: string };
  const observedAt = payload.observed_at ?? new Date().toISOString();

  return (payload.dates ?? []).flatMap((entry) => {
    if (!entry.price || !entry.return_date || entry.status !== "priced") return [];
    const fit = evaluateFit(entry.departure_date, entry.return_date, settings);
    const price = Math.round(entry.price.amount);
    const fare: Fare = {
      id: makeFareId({
        origin,
        destination,
        departDate: entry.departure_date,
        returnDate: entry.return_date,
        airline: "Lowest fare",
        price,
        source: "Ignav",
      }),
      origin,
      destination,
      destinationCity: cityName(destination),
      departDate: entry.departure_date,
      returnDate: entry.return_date,
      nights: fit.nights,
      price,
      currency: "USD",
      airline: "Lowest available",
      stops: null,
      source: "Ignav live",
      observedAt,
      bookingUrl: googleFlightsUrl(origin, destination, entry.departure_date, entry.return_date),
      fitsWindow: fit.fitsWindow,
      missReasons: fit.missReasons,
      live: true,
    };
    return [fare];
  });
}
