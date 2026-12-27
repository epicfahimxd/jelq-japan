import { ORIGIN_CODES, cheapCap, typicalPrice } from "./trip";
import type { Fare, Origin, ScoredFare, Settings } from "./types";

function percentileRank(price: number, samples: number[]): number | null {
  if (samples.length < 3) return null;
  const cheaperOrEqual = samples.filter((value) => value <= price).length;
  return Math.round((cheaperOrEqual / samples.length) * 100);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function scoreFares(fares: Fare[], settings: Settings, historyPrices: Record<Origin, number[]>): ScoredFare[] {
  const matchingByOrigin = Object.fromEntries(ORIGIN_CODES.map((origin) => [origin, [] as number[]])) as Record<
    Origin,
    number[]
  >;
  for (const fare of fares) {
    if (fare.fitsWindow) matchingByOrigin[fare.origin].push(fare.price);
  }

  return fares
    .map((fare) => {
      const typical = typicalPrice(fare.origin, fare.destination);
      const vsTypicalPct = Math.round(((typical - fare.price) / typical) * 100);
      const cap = cheapCap(fare.origin, settings);
      const pool = [
        ...matchingByOrigin[fare.origin],
        ...historyPrices[fare.origin],
      ];
      const percentile = fare.fitsWindow ? percentileRank(fare.price, pool) : null;
      const reasons: string[] = [];
      let score = 50;

      if (!fare.fitsWindow) {
        return {
          ...fare,
          score: 0,
          label: "miss" as const,
          reasons: fare.missReasons,
          typicalPrice: typical,
          vsTypicalPct,
          percentile,
        };
      }

      score += clamp(vsTypicalPct, -30, 40);
      if (fare.price <= cap) {
        score += 18;
        reasons.push(`Under your $${cap} cheap cap for ${fare.origin}`);
      } else {
        reasons.push(`Above your $${cap} cheap cap for ${fare.origin}`);
      }

      if (vsTypicalPct >= 15) {
        reasons.push(`${vsTypicalPct}% below the usual ${fare.origin}→Japan fare`);
      } else if (vsTypicalPct <= -10) {
        reasons.push(`${Math.abs(vsTypicalPct)}% above the usual fare`);
      } else {
        reasons.push("Close to the usual market price");
      }

      if (percentile !== null) {
        if (percentile <= 20) {
          score += 12;
          reasons.push(`In the cheapest ${percentile}% of watched fares`);
        } else if (percentile >= 70) {
          score -= 8;
        }
      }

      if (fare.stops === 0) {
        score += 6;
        reasons.push("Nonstop");
      } else if (fare.stops !== null && fare.stops >= 2) {
        score -= 6;
        reasons.push(`${fare.stops} stops`);
      }

      if (fare.destination === "NRT" || fare.destination === "HND" || fare.destination === "TYO") {
        score += 3;
      }

      if (fare.nights >= 14) {
        score += 5;
        reasons.push(`${fare.nights} nights in Japan · about two weeks`);
      } else if (fare.nights >= 12) {
        score += 3;
        reasons.push(`${fare.nights} nights in Japan`);
      }

      if (!fare.live) {
        reasons.push("Snapshot quote — recheck live before booking");
      }

      score = clamp(Math.round(score), 1, 99);

      let label: ScoredFare["label"] = "fair";
      if (fare.price <= cap && score >= 78) label = "steal";
      else if (fare.price <= cap || score >= 70) label = "cheap";
      else if (score < 45 || fare.price > typical * 1.15) label = "high";

      return {
        ...fare,
        score,
        label,
        reasons,
        typicalPrice: typical,
        vsTypicalPct,
        percentile,
      };
    })
    .sort((a, b) => {
      if (a.fitsWindow !== b.fitsWindow) return a.fitsWindow ? -1 : 1;
      if (a.origin !== b.origin) return a.origin.localeCompare(b.origin);
      return a.price - b.price || b.score - a.score;
    });
}

export function bestMatching(fares: ScoredFare[], origin: Origin): ScoredFare | null {
  return fares.find((fare) => fare.origin === origin && fare.fitsWindow) ?? null;
}

export function genuinelyCheap(fare: ScoredFare, settings: Settings): boolean {
  if (!fare.fitsWindow) return false;
  const cap = cheapCap(fare.origin, settings);
  return fare.price <= cap && (fare.label === "steal" || fare.label === "cheap") && fare.score >= 70;
}
