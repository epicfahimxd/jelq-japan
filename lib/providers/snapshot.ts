import seed from "@/data/seed.json";
import { evaluateFit, googleFlightsUrl, makeFareId } from "../trip";
import type { Fare, Origin, Settings } from "../types";

type SeedFare = {
  origin: Origin;
  destination: string;
  destinationCity: string;
  departDate: string;
  returnDate: string;
  price: number;
  airline: string;
  stops: number | null;
  source: string;
};

export function loadSnapshotFares(settings: Settings): Fare[] {
  return (seed.fares as SeedFare[]).map((fare) => {
    const fit = evaluateFit(fare.departDate, fare.returnDate, settings);
    return {
      id: makeFareId(fare),
      origin: fare.origin,
      destination: fare.destination,
      destinationCity: fare.destinationCity,
      departDate: fare.departDate,
      returnDate: fare.returnDate,
      nights: fit.nights,
      price: fare.price,
      currency: "USD",
      airline: fare.airline,
      stops: fare.stops,
      source: fare.source,
      observedAt: seed.observedAt,
      bookingUrl: googleFlightsUrl(fare.origin, fare.destination, fare.departDate, fare.returnDate),
      fitsWindow: fit.fitsWindow,
      missReasons: fit.missReasons,
      live: false,
    };
  });
}
