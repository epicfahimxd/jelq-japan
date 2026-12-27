import { sendTestAlert } from "@/lib/alerts";
import { loadState, saveState } from "@/lib/store";

export async function POST() {
  const state = await loadState();
  const alerts = await sendTestAlert(state.settings);
  state.alerts = [...alerts, ...state.alerts].slice(0, 30);
  await saveState(state);
  return Response.json({ alerts });
}
