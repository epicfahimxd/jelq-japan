import { getDashboardState } from "@/lib/scan";

export async function GET() {
  const state = await getDashboardState();
  return Response.json(state);
}
