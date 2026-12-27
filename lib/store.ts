import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SETTINGS } from "./trip";
import type { Settings, StoreState } from "./types";

const STORE_KEY = "japan-fare-watch";

function emptyState(): StoreState {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      phone: process.env.ALERT_PHONE ?? "",
      ntfyTopic: process.env.NTFY_TOPIC ?? "",
    },
    fares: [],
    history: [],
    logs: [],
    alerts: [],
    lastScanAt: null,
    lastAlertByKey: {},
    providers: [],
  };
}

function localPath(): string {
  if (process.env.VERCEL) {
    return path.join("/tmp", "japan-fare-watch.json");
  }
  return path.join(process.cwd(), "data", "store.json");
}

async function redisGet(): Promise<StoreState | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const response = await fetch(`${url}/get/${STORE_KEY}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as { result?: string | null };
  if (!payload.result) return null;
  return JSON.parse(payload.result) as StoreState;
}

async function redisSet(state: StoreState): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return false;
  const response = await fetch(`${url}/set/${STORE_KEY}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(JSON.stringify(state)),
  });
  return response.ok;
}

export async function loadState(): Promise<StoreState> {
  try {
    const fromRedis = await redisGet();
    if (fromRedis) {
      const migrated = needsTripRuleMigration(fromRedis);
      const next = mergeDefaults(fromRedis);
      if (migrated) await saveState(next);
      return next;
    }
  } catch {
    // Fall through to the local file store.
  }

  try {
    const raw = await readFile(localPath(), "utf8");
    const parsed = JSON.parse(raw) as StoreState;
    const migrated = needsTripRuleMigration(parsed);
    const next = mergeDefaults(parsed);
    if (migrated) await saveState(next);
    return next;
  } catch {
    return emptyState();
  }
}

export async function saveState(state: StoreState): Promise<void> {
  const next = mergeDefaults(state);
  try {
    if (await redisSet(next)) return;
  } catch {
    // Fall through to the local file store.
  }

  const file = localPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(next, null, 2), "utf8");
}

function needsTripRuleMigration(state: StoreState): boolean {
  return state.settings?.maxNights == null;
}

function mergeDefaults(state: StoreState): StoreState {
  const incoming = state.settings;
  const migrate = needsTripRuleMigration(state);
  const minNights = Number(incoming?.minNights ?? DEFAULT_SETTINGS.minNights);
  const maxNights = Number(incoming?.maxNights ?? DEFAULT_SETTINGS.maxNights);
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...incoming,
    minNights: migrate ? DEFAULT_SETTINGS.minNights : minNights,
    maxNights: migrate ? DEFAULT_SETTINGS.maxNights : Math.max(minNights, maxNights),
    windowStart: migrate ? DEFAULT_SETTINGS.windowStart : incoming?.windowStart || DEFAULT_SETTINGS.windowStart,
    windowEnd: migrate ? DEFAULT_SETTINGS.windowEnd : incoming?.windowEnd || DEFAULT_SETTINGS.windowEnd,
    phone: incoming?.phone || process.env.ALERT_PHONE || "",
    ntfyTopic: incoming?.ntfyTopic || process.env.NTFY_TOPIC || "",
  };
  return {
    ...emptyState(),
    ...state,
    settings,
    fares: state.fares ?? [],
    history: state.history ?? [],
    logs: state.logs ?? [],
    alerts: state.alerts ?? [],
    lastAlertByKey: state.lastAlertByKey ?? {},
    providers: state.providers ?? [],
  };
}
