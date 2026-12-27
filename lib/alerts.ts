import type { AlertRecord, ScoredFare, Settings } from "./types";

function dealText(fare: ScoredFare): string {
  return [
    `Japan fare drop: ${fare.origin} → ${fare.destinationCity}`,
    `${fare.departDate} to ${fare.returnDate} · ${fare.nights} nights`,
    `$${fare.price} · ${fare.airline} · score ${fare.score} (${fare.label})`,
    fare.bookingUrl,
  ].join("\n");
}

export async function sendDealAlerts(
  deals: ScoredFare[],
  settings: Settings,
): Promise<AlertRecord[]> {
  const records: AlertRecord[] = [];
  for (const fare of deals) {
    const text = dealText(fare);
    if (settings.ntfyTopic) {
      records.push(await sendNtfy(settings.ntfyTopic, fare, text));
    }
    if (settings.phone && process.env.TWILIO_ACCOUNT_SID) {
      records.push(await sendSms(settings.phone, fare, text));
    }
  }
  return records;
}

async function sendNtfy(topic: string, fare: ScoredFare, text: string): Promise<AlertRecord> {
  try {
    const response = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers: {
        Title: `Cheap Japan fare: $${fare.price} from ${fare.origin}`,
        Priority: "high",
        Tags: "airplane,japan",
        Click: fare.bookingUrl,
      },
      body: text,
    });
    return {
      at: new Date().toISOString(),
      fareId: fare.id,
      price: fare.price,
      channel: "ntfy",
      ok: response.ok,
      detail: response.ok ? `Pushed to ntfy topic ${topic}` : `ntfy failed (${response.status})`,
    };
  } catch (error) {
    return {
      at: new Date().toISOString(),
      fareId: fare.id,
      price: fare.price,
      channel: "ntfy",
      ok: false,
      detail: error instanceof Error ? error.message : "ntfy error",
    };
  }
}

async function sendSms(phone: string, fare: ScoredFare, text: string): Promise<AlertRecord> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) {
    return {
      at: new Date().toISOString(),
      fareId: fare.id,
      price: fare.price,
      channel: "sms",
      ok: false,
      detail: "Twilio is not configured",
    };
  }

  try {
    const body = new URLSearchParams({
      To: phone,
      From: from,
      Body: text.slice(0, 1400),
    });
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    return {
      at: new Date().toISOString(),
      fareId: fare.id,
      price: fare.price,
      channel: "sms",
      ok: response.ok,
      detail: response.ok ? `Texted ${phone}` : `Twilio failed (${response.status})`,
    };
  } catch (error) {
    return {
      at: new Date().toISOString(),
      fareId: fare.id,
      price: fare.price,
      channel: "sms",
      ok: false,
      detail: error instanceof Error ? error.message : "SMS error",
    };
  }
}

export async function sendTestAlert(settings: Settings): Promise<AlertRecord[]> {
  const fake: ScoredFare = {
    id: "test-alert",
    origin: "BOS",
    destination: "NRT",
    destinationCity: "Tokyo Narita",
    departDate: settings.windowStart,
    returnDate: settings.windowEnd,
    nights: 15,
    price: 999,
    currency: "USD",
    airline: "Test airline",
    stops: 1,
    source: "test",
    observedAt: new Date().toISOString(),
    bookingUrl: "https://www.google.com/travel/flights",
    fitsWindow: true,
    missReasons: [],
    live: false,
    score: 90,
    label: "steal",
    reasons: ["Test alert"],
    typicalPrice: 1620,
    vsTypicalPct: 38,
    percentile: 5,
  };
  return sendDealAlerts([fake], settings);
}
