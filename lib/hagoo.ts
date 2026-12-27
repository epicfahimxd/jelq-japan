import { ORIGIN_CODES } from "./trip";
import type { Origin, ScoredFare, StoreState } from "./types";

export type HagooMessage = {
  role: "user" | "assistant";
  content: string;
};

function money(value: number): string {
  return `$${value.toLocaleString("en-US")}`;
}

function bestFor(state: StoreState, origin: Origin): ScoredFare | null {
  return state.fares.find((fare) => fare.origin === origin && fare.fitsWindow) ?? null;
}

function cheapestMiss(state: StoreState, origin: Origin): ScoredFare | null {
  return (
    state.fares
      .filter((fare) => fare.origin === origin && !fare.fitsWindow)
      .sort((a, b) => a.price - b.price)[0] ?? null
  );
}

function describe(fare: ScoredFare): string {
  const stops =
    fare.stops === 0 ? "nonstop" : fare.stops ? `${fare.stops} stop` : "stops unknown";
  return `${fare.origin} → ${fare.destinationCity} ${money(fare.price)} · ${fare.departDate} to ${fare.returnDate} · ${fare.nights} nights · ${fare.airline} · ${stops} · score ${fare.score} (${fare.label})`;
}

function originFromText(text: string): Origin[] {
  const found: Origin[] = [];
  if (/\b(bos|boston|logan)\b/i.test(text)) found.push("BOS");
  if (/\b(lax|los angeles|la)\b/i.test(text)) found.push("LAX");
  if (/\b(nyc|new york|jfk|newark|ewr)\b/i.test(text)) found.push("NYC");
  return found;
}

function compareOrigins(state: StoreState, origins: Origin[]): string {
  const rows = origins.map((origin) => {
    const best = bestFor(state, origin);
    const miss = cheapestMiss(state, origin);
    if (best) return `${origin}: best fit is ${describe(best)}`;
    if (miss) {
      return `${origin}: no fare fits the window. Closest cheap miss is ${money(miss.price)} on ${miss.airline}, ${miss.departDate} to ${miss.returnDate} (${miss.missReasons.join("; ")})`;
    }
    return `${origin}: no watched fares yet`;
  });

  const fitting = origins
    .map((origin) => bestFor(state, origin))
    .filter((fare): fare is ScoredFare => Boolean(fare))
    .sort((a, b) => a.price - b.price || b.score - a.score);

  if (fitting.length >= 2) {
    const winner = fitting[0];
    const runner = fitting[1];
    const gap = runner.price - winner.price;
    rows.push(
      `I'd fly ${winner.origin}. It is ${money(gap)} cheaper than ${runner.origin}, still inside ${state.settings.windowStart}–${state.settings.windowEnd}, and the trip is ${winner.nights} nights.`,
    );
  } else if (fitting.length === 1) {
    rows.push(`Only ${fitting[0].origin} currently has a fare that fits the trip rules.`);
  }

  return rows.join("\n");
}

function boardSummary(state: StoreState): string {
  const lines = ORIGIN_CODES.map((origin) => {
    const best = bestFor(state, origin);
    return best ? describe(best) : `${origin}: no fitting fare yet`;
  });
  const fitting = ORIGIN_CODES.map((origin) => bestFor(state, origin))
    .filter((fare): fare is ScoredFare => Boolean(fare))
    .sort((a, b) => a.price - b.price);
  const pick = fitting[0];
  return [
    "Here's the board right now:",
    ...lines,
    pick
      ? `Best overall fit: ${pick.origin} at ${money(pick.price)}. Recheck the live price before anyone pays.`
      : "Nothing fits the window yet.",
  ].join("\n");
}

export function answerHagooLocally(question: string, state: StoreState): string {
  const text = question.trim();
  const origins = originFromText(text);
  const wantsCompare = /\b(better|vs|versus|or|compare|cheaper|which)\b/i.test(text);

  if (!text) {
    return "Ask me which city is better, whether a fare is actually cheap, or if a date combo fits the trip.";
  }

  if (/\b(rule|window|night|august|september|how long)\b/i.test(text)) {
    return `Trip rules: leave on or after ${state.settings.windowStart}, return by ${state.settings.windowEnd}, stay ${state.settings.minNights}–${state.settings.maxNights} nights. Two weeks is the current priority. Cheap caps: BOS $${state.settings.bosCheapMax}, LAX $${state.settings.laxCheapMax}, NYC $${state.settings.nycCheapMax}.`;
  }

  if (origins.length >= 2 || (wantsCompare && origins.length >= 1)) {
    return compareOrigins(state, origins.length ? origins : ORIGIN_CODES);
  }

  if (origins.length === 1) {
    const origin = origins[0];
    const best = bestFor(state, origin);
    const miss = cheapestMiss(state, origin);
    if (best) {
      return `${origin} best fitting fare: ${describe(best)}. ${
        best.price <= (origin === "BOS" ? state.settings.bosCheapMax : origin === "NYC" ? state.settings.nycCheapMax : state.settings.laxCheapMax)
          ? "That clears the cheap cap."
          : "That fits the dates, but it is above the cheap cap."
      }`;
    }
    if (miss) {
      return `${origin} does not have a fitting fare yet. The tempting miss is ${describe(miss)}. Why it fails: ${miss.missReasons.join("; ")}.`;
    }
    return `I don't have ${origin} fares loaded yet. Hit Scan now.`;
  }

  if (/\b(best|cheap|deal|recommend|should we|book)\b/i.test(text) || wantsCompare) {
    return boardSummary(state);
  }

  if (/\b(boston|nyc|lax|tokyo|haneda|narita|fare|ticket|flight)\b/i.test(text)) {
    return boardSummary(state);
  }

  return `${boardSummary(state)}\n\nAsk me something like "Is NYC better than LAX?" or "Why is Boston not showing a match?"`;
}

function fareContext(state: StoreState): string {
  const fitting = state.fares.filter((fare) => fare.fitsWindow).slice(0, 12);
  const misses = state.fares.filter((fare) => !fare.fitsWindow).slice(0, 8);
  return JSON.stringify(
    {
      rules: state.settings,
      lastScanAt: state.lastScanAt,
      fitting,
      misses,
    },
    null,
    2,
  );
}

export async function answerHagoo(
  question: string,
  history: HagooMessage[],
  state: StoreState,
): Promise<{ reply: string; mode: "model" | "local" }> {
  const local = answerHagooLocally(question, state);
  const xai = process.env.XAI_API_KEY || process.env.HAGOO_API_KEY;
  const openai = process.env.OPENAI_API_KEY;
  const key = xai || openai;
  if (!key) return { reply: local, mode: "local" };

  const endpoint = xai ? "https://api.x.ai/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const model = xai ? "grok-4" : "gpt-4o-mini";

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [
          {
            role: "system",
            content:
              "You are Hagoo AI, the flight advisor for the Jelq Japan Trip. Be blunt and useful. Compare Boston, LA, and New York fares using only the provided board. Prefer trips inside the selected date range that last about two weeks. Say when a cheap fare misses the window. Never invent live prices. Remind them to recheck before booking.",
          },
          {
            role: "system",
            content: `Current fare board:\n${fareContext(state)}\n\nLocal baseline answer:\n${local}`,
          },
          ...history.slice(-8),
          { role: "user", content: question },
        ],
      }),
    });
    if (!response.ok) return { reply: local, mode: "local" };
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const reply = payload.choices?.[0]?.message?.content?.trim();
    return reply ? { reply, mode: "model" } : { reply: local, mode: "local" };
  } catch {
    return { reply: local, mode: "local" };
  }
}
