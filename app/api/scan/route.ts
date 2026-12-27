import { runScan } from "@/lib/scan";

export const maxDuration = 60;

export async function POST() {
  const state = await runScan({ alert: true });
  return Response.json(state);
}
