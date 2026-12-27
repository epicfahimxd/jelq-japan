import { runScan } from "@/lib/scan";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = request.headers.get("authorization");
    if (header !== `Bearer ${secret}`) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const state = await runScan({ alert: true });
  return Response.json({
    ok: true,
    lastScanAt: state.lastScanAt,
    fares: state.fares.length,
  });
}
