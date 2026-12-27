import { ORIGIN_CODES, evaluateFit } from "./trip";
import { sendDealAlerts } from "./alerts";
import { bestMatching, genuinelyCheap, scoreFares } from "./model";
import { confirmWithSerpApi, serpapiReady } from "./providers/serpapi";
import { fetchIgnavFares, ignavReady } from "./providers/ignav";
import { loadSnapshotFares } from "./providers/snapshot";
import { fetchTravelpayoutsFares, travelpayoutsReady } from "./providers/travelpayouts";
import { loadState, saveState } from "./store";
import type { Fare, Origin, ProviderStatus, ScanLog, ScoredFare, StoreState } from "./types";

function providerStatuses(): ProviderStatus[] {
  return [
    {
      id: "snapshot",
      name: "Research snapshot",
      ready: true,
      detail: "Dec 27, 2026 public quotes, used until a live source is connected",
    },
    {
      id: "travelpayouts",
      name: "Travelpayouts",
      ready: travelpayoutsReady(),
      detail: travelpayoutsReady()
        ? "Cached Aviasales fares, good for watching drops"
        : "Add TRAVELPAYOUTS_TOKEN for free cached live fares",
    },
    {
      id: "ignav",
      name: "Ignav",
      ready: ignavReady(),
      detail: ignavReady()
        ? "Live calendar search across your date window"
        : "Add IGNAV_API_KEY for live date-window scans",
    },
    {
      id: "serpapi",
      name: "SerpApi / Google Flights",
      ready: serpapiReady(),
      detail: serpapiReady()
        ? "Confirms the cheapest matching dates on Google Flights"
        : "Add SERPAPI_API_KEY to confirm deals on Google Flights",
    },
  ];
}

function keepUseful(fare: Fare, settings: StoreState["settings"]): boolean {
  if (fare.fitsWindow) return true;
  const start = Date.parse(`${settings.windowStart}T00:00:00Z`) - 5 * 86_400_000;
  const end = Date.parse(`${settings.windowEnd}T00:00:00Z`) + 7 * 86_400_000;
  const depart = Date.parse(`${fare.departDate}T00:00:00Z`);
  const ret = Date.parse(`${fare.returnDate}T00:00:00Z`);
  return depart >= start && depart <= end && ret <= end && fare.nights >= Math.max(7, settings.minNights - 4);
}

export function rescoreState(state: StoreState): StoreState {
  const refreshed = state.fares.map((fare) => {
    const fit = evaluateFit(fare.departDate, fare.returnDate, state.settings);
    return {
      ...fare,
      nights: fit.nights,
      fitsWindow: fit.fitsWindow,
      missReasons: fit.missReasons,
    };
  });
  return {
    ...state,
    fares: scoreFares(refreshed, state.settings, historyMap(state)),
  };
}

function dedupe(fares: Fare[]): Fare[] {
  const best = new Map<string, Fare>();
  for (const fare of fares) {
    const key = [fare.origin, fare.destination, fare.departDate, fare.returnDate, fare.airline].join("|");
    const current = best.get(key);
    if (!current || fare.price < current.price || (fare.live && !current.live)) {
      best.set(key, fare);
    }
  }
  return [...best.values()];
}

function historyMap(state: StoreState): Record<Origin, number[]> {
  return Object.fromEntries(
    ORIGIN_CODES.map((origin) => [
      origin,
      state.history.filter((point) => point.origin === origin).map((point) => point.bestPrice),
    ]),
  ) as Record<Origin, number[]>;
}

function pushLog(logs: ScanLog[], message: string, level: ScanLog["level"] = "info"): ScanLog[] {
  return [{ at: new Date().toISOString(), message, level }, ...logs].slice(0, 40);
}

export async function runScan(options?: { alert?: boolean }): Promise<StoreState> {
  const state = await loadState();
  const logsStart = pushLog(state.logs, "Scan started");
  const collected: Fare[] = [...loadSnapshotFares(state.settings)];
  const errors: string[] = [];

  if (travelpayoutsReady()) {
    try {
      const live = await fetchTravelpayoutsFares(state.settings);
      collected.push(...live);
      logsStart.unshift({
        at: new Date().toISOString(),
        message: `Travelpayouts returned ${live.length} cached fares`,
        level: "info",
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Travelpayouts failed");
    }
  }

  if (ignavReady()) {
    try {
      const live = await fetchIgnavFares(state.settings);
      collected.push(...live);
      logsStart.unshift({
        at: new Date().toISOString(),
        message: `Ignav returned ${live.length} live calendar fares`,
        level: "info",
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Ignav failed");
    }
  }

  let scored = scoreFares(
    dedupe(collected.filter((fare) => keepUseful(fare, state.settings))),
    state.settings,
    historyMap(state),
  );

  if (serpapiReady()) {
    try {
      const candidates = scored.filter((fare) => fare.fitsWindow).slice(0, 12);
      const confirmed = await confirmWithSerpApi(candidates, state.settings);
      scored = scoreFares(
        dedupe([...collected, ...confirmed].filter((fare) => keepUseful(fare, state.settings))),
        state.settings,
        historyMap(state),
      );
      logsStart.unshift({
        at: new Date().toISOString(),
        message: `Google Flights confirmed ${confirmed.length} itineraries`,
        level: "info",
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "SerpApi failed");
    }
  }

  const now = new Date().toISOString();
  const history = [...state.history];
  for (const origin of ORIGIN_CODES) {
    const best = bestMatching(scored, origin);
    if (best) history.push({ at: now, origin, bestPrice: best.price });
  }

  let logs = logsStart.slice(0, 40);
  for (const error of errors) {
    logs = pushLog(logs, error, "warn");
  }

  const deals = scored.filter((fare) => genuinelyCheap(fare, state.settings));
  const lastAlertByKey = { ...state.lastAlertByKey };
  const freshDeals: ScoredFare[] = [];
  const shouldAlert = options?.alert !== false && state.settings.alertsEnabled;
  for (const deal of deals) {
    const key = `${deal.origin}|${deal.destination}|${deal.departDate}|${deal.returnDate}`;
    const previous = lastAlertByKey[key];
    if (previous === undefined || deal.price <= previous - 40) {
      freshDeals.push(deal);
      if (shouldAlert) lastAlertByKey[key] = deal.price;
    }
  }

  let alerts = state.alerts;
  if (shouldAlert && freshDeals.length > 0) {
    const sent = await sendDealAlerts(freshDeals, state.settings);
    alerts = [...sent, ...alerts].slice(0, 30);
    for (const deal of freshDeals) {
      logs = pushLog(
        logs,
        `Cheap fare: ${deal.origin} → ${deal.destinationCity} $${deal.price} (${deal.departDate}–${deal.returnDate})`,
        "deal",
      );
    }
    if (sent.length === 0) {
      logs = pushLog(logs, "Found a cheap fare, but no phone channel is configured yet", "warn");
    }
  } else if (deals.length === 0) {
    logs = pushLog(logs, "No fare in your window cleared the cheap-deal bar");
  }

  const bestSummary = ORIGIN_CODES.map((origin) => {
    const best = bestMatching(scored, origin);
    return `${origin} ${best ? `$${best.price}` : "none"}`;
  }).join(" · ");
  logs = pushLog(logs, `Best matches: ${bestSummary}`);

  const next: StoreState = {
    ...state,
    fares: scored,
    history: history.slice(-120),
    logs,
    alerts,
    lastScanAt: now,
    lastAlertByKey,
    providers: providerStatuses(),
  };
  await saveState(next);
  return next;
}

export async function getDashboardState(): Promise<StoreState> {
  const state = await loadState();
  const missingOrigin = ORIGIN_CODES.some(
    (origin) => !state.fares.some((fare) => fare.origin === origin),
  );
  if (state.fares.length === 0 || missingOrigin) {
    return runScan({ alert: false });
  }
  return { ...rescoreState(state), providers: providerStatuses() };
}
