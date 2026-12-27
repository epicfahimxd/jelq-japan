import { loadState, saveState } from "@/lib/store";
import type { Settings } from "@/lib/types";

export async function POST(request: Request) {
  const body = (await request.json()) as Partial<Settings>;
  const state = await loadState();
  state.settings = {
    ...state.settings,
    ...body,
    minNights: Number(body.minNights ?? state.settings.minNights),
    bosCheapMax: Number(body.bosCheapMax ?? state.settings.bosCheapMax),
    laxCheapMax: Number(body.laxCheapMax ?? state.settings.laxCheapMax),
    nycCheapMax: Number(body.nycCheapMax ?? state.settings.nycCheapMax),
    alertsEnabled: Boolean(body.alertsEnabled ?? state.settings.alertsEnabled),
  };
  await saveState(state);
  return Response.json(state.settings);
}
