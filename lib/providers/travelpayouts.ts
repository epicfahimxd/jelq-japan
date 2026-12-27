import { ORIGIN_CODES, cityName, evaluateFit, googleFlightsUrl, makeFareId, normalizeOrigin } from "../trip";
import type { Fare, Origin, Settings } from "../types";

type TravelpayoutsTicket = {
  origin: string;
  destination: string;
  origin_airport?: string;
  destination_airport?: string;
  price: number;
  airline: string;
  departure_at: string;
  return_at?: string;
  transfers?: number;
  link?: string;
};

const DESTINATIONS = ["TYO", "OSA", "NGO", "FUK", "SPK", "OKA"];
const MONTHS = ["2027-08", "2027-09"];

export function travelpayoutsReady(): boolean {
  return Boolean(process.env.TRAVELPAYOUTS_TOKEN);
}

export async function fetchTravelpayoutsFares(settings: Settings): Promise<Fare[]> {
  const token = process.env.TRAVELPAYOUTS_TOKEN;
  if (!token) return [];

  const origins: Origin[] = ORIGIN_CODES;
  const requests = origins.flatMap((origin) =>
    DESTINATIONS.flatMap((destination) =>
      MONTHS.map((month) => fetchMonth(token, origin, destination, month, settings)),
    ),
  );

  const batches = await Promise.allSettled(requests);
  const fares: Fare[] = [];
  for (const batch of batches) {
    if (batch.status === "fulfilled") fares.push(...batch.value);
  }
  return fares;
}

async function fetchMonth(
  token: string,
  origin: Origin,
  destination: string,
  month: string,
  settings: Settings,
): Promise<Fare[]> {
  const url = new URL("https://api.travelpayouts.com/aviasales/v3/prices_for_dates");
  url.searchParams.set("origin", origin);
  url.searchParams.set("destination", destination);
  url.searchParams.set("departure_at", month);
  url.searchParams.set("one_way", "false");
  url.searchParams.set("currency", "usd");
  url.searchParams.set("market", "us");
  url.searchParams.set("sorting", "price");
  url.searchParams.set("limit", "100");
  url.searchParams.set("token", token);

  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Travelpayouts ${origin}-${destination} ${month}: ${response.status}`);
  }
  const payload = (await response.json()) as { success?: boolean; data?: TravelpayoutsTicket[] };
  const tickets = payload.data ?? [];
  const observedAt = new Date().toISOString();

  return tickets.flatMap((ticket) => {
    if (!ticket.return_at || !ticket.departure_at) return [];
    const departDate = ticket.departure_at.slice(0, 10);
    const returnDate = ticket.return_at.slice(0, 10);
    const fit = evaluateFit(departDate, returnDate, settings);
    const dest = ticket.destination_airport || ticket.destination;
    const fareOrigin = normalizeOrigin(ticket.origin_airport || ticket.origin) ?? origin;
    const bookingUrl = ticket.link
      ? `https://www.aviasales.com${ticket.link}`
      : googleFlightsUrl(origin, dest, departDate, returnDate);
    const fare: Fare = {
      id: makeFareId({
        origin: fareOrigin,
        destination: dest,
        departDate,
        returnDate,
        airline: ticket.airline,
        price: ticket.price,
        source: "Travelpayouts",
      }),
      origin: fareOrigin,
      destination: dest,
      destinationCity: cityName(dest),
      departDate,
      returnDate,
      nights: fit.nights,
      price: ticket.price,
      currency: "USD",
      airline: ticket.airline,
      stops: ticket.transfers ?? null,
      source: "Travelpayouts cache",
      observedAt,
      bookingUrl,
      fitsWindow: fit.fitsWindow,
      missReasons: fit.missReasons,
      live: true,
    };
    return [fare];
  });
}
