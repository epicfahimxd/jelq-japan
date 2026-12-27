import { answerHagoo, type HagooMessage } from "@/lib/hagoo";
import { getDashboardState } from "@/lib/scan";

export const maxDuration = 30;

export async function POST(request: Request) {
  const body = (await request.json()) as { message?: string; history?: HagooMessage[] };
  const message = body.message?.trim() ?? "";
  if (!message) {
    return Response.json({ error: "Ask Hagoo something." }, { status: 400 });
  }
  const state = await getDashboardState();
  const result = await answerHagoo(message, body.history ?? [], state);
  return Response.json(result);
}
