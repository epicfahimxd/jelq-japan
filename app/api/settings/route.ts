import { rescoreState } from "@/lib/scan";
import { loadState, saveState } from "@/lib/store";
import type { Settings } from "@/lib/types";

export async function POST(request: Request) {
  const body = (await request.json()) as Partial<Settings>;
  const state = await loadState();
  const minNights = Math.max(1, Number(body.minNights ?? state.settings.minNights));
  const maxNights = Math.max(minNights, Number(body.maxNights ?? state.settings.maxNights));
  const windowStart = body.windowStart ?? state.settings.windowStart;
  const windowEnd = body.windowEnd ?? state.settings.windowEnd;
  if (windowEnd < windowStart) {
    return Response.json({ error: "Return-by date must be on or after the leave-on date." }, { status: 400 });
  }
  state.settings = {
    ...state.settings,
    ...body,
    minNights,
    maxNights: Math.max(minNights, maxNights),
    windowStart,
    windowEnd,
    bosCheapMax: Number(body.bosCheapMax ?? state.settings.bosCheapMax),
    laxCheapMax: Number(body.laxCheapMax ?? state.settings.laxCheapMax),
    nycCheapMax: Number(body.nycCheapMax ?? state.settings.nycCheapMax),
    alertsEnabled: Boolean(body.alertsEnabled ?? state.settings.alertsEnabled),
  };
  const next = rescoreState(state);
  await saveState(next);
  return Response.json(next);
}
