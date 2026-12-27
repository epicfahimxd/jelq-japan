"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import HagooChat from "./hagoo-chat";
import type { Origin, ScoredFare, Settings, StoreState } from "@/lib/types";

const CREW = [
  { src: "/crew/mask.jpg", alt: "Crew member in a plague doctor mask at a con" },
  { src: "/crew/arcade.jpg", alt: "Arcade punch machine on the convention floor" },
  { src: "/crew/couch.jpg", alt: "The group hanging out under green lights" },
  { src: "/crew/club.jpg", alt: "Two friends at a night show" },
];

const DATE_PRESETS = [
  {
    id: "two-week-hunt",
    label: "2-week hunt · Aug 20–Sep 16",
    windowStart: "2027-08-20",
    windowEnd: "2027-09-16",
    minNights: 14,
    maxNights: 16,
  },
  {
    id: "original",
    label: "Original · Aug 25–Sep 9",
    windowStart: "2027-08-25",
    windowEnd: "2027-09-09",
    minNights: 14,
    maxNights: 16,
  },
  {
    id: "exact-two-weeks",
    label: "Exactly 14 nights",
    windowStart: "2027-08-20",
    windowEnd: "2027-09-16",
    minNights: 14,
    maxNights: 14,
  },
] as const;

function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `$${value.toLocaleString("en-US")}`;
}

function prettyDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function prettyLongDate(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function nightsBetween(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

function labelClass(label: ScoredFare["label"]): string {
  if (label === "steal") return "pill steal";
  if (label === "cheap") return "pill cheap";
  if (label === "high") return "pill high";
  if (label === "miss") return "pill miss";
  return "pill fair";
}

function cheapestFitting(fares: ScoredFare[], origin?: Origin): ScoredFare | null {
  return (
    fares
      .filter((fare) => fare.fitsWindow && (!origin || fare.origin === origin))
      .sort((a, b) => a.price - b.price || b.score - a.score)[0] ?? null
  );
}

export default function Dashboard() {
  const [state, setState] = useState<StoreState | null>(null);
  const [busy, setBusy] = useState(false);
  const [originFilter, setOriginFilter] = useState<"ALL" | Origin>("ALL");
  const [showMisses, setShowMisses] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState("");
  const settingsDirty = useRef(false);

  function applySettings(next: Settings) {
    settingsDirty.current = true;
    setSettings(next);
  }

  async function refresh() {
    const response = await fetch("/api/state", { cache: "no-store" });
    const next = (await response.json()) as StoreState;
    setState(next);
    if (!settingsDirty.current) setSettings(next.settings);
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const response = await fetch("/api/state", { cache: "no-store" });
      const next = (await response.json()) as StoreState;
      if (!cancelled) {
        setState(next);
        if (!settingsDirty.current) setSettings(next.settings);
      }
    }

    void load();
    const timer = setInterval(() => {
      void load();
    }, 20000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const fares = useMemo(() => {
    if (!state) return [];
    return state.fares.filter((fare) => {
      if (originFilter !== "ALL" && fare.origin !== originFilter) return false;
      if (!showMisses && !fare.fitsWindow) return false;
      return true;
    });
  }, [state, originFilter, showMisses]);

  const best = (origin: Origin) => (state ? cheapestFitting(state.fares, origin) : null);
  const overallCheapest = state ? cheapestFitting(state.fares) : null;

  async function scanNow() {
    setBusy(true);
    setNotice("Scanning Boston, Los Angeles, and New York to Japan…");
    try {
      const response = await fetch("/api/scan", { method: "POST" });
      const next = (await response.json()) as StoreState;
      setState(next);
      if (!settingsDirty.current) setSettings(next.settings);
      setNotice("Scan finished.");
    } catch {
      setNotice("Scan failed. Check the terminal for API errors.");
    } finally {
      setBusy(false);
    }
  }

  async function persistSettings(nextSettings: Settings): Promise<StoreState | null> {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextSettings),
    });
    const payload = (await response.json()) as StoreState & { error?: string };
    if (!response.ok) {
      setNotice(payload.error || "Could not save the date range.");
      return null;
    }
    return payload;
  }

  async function saveSettings() {
    if (!settings) return;
    setBusy(true);
    try {
      const next = await persistSettings(settings);
      if (!next) return;
      setState(next);
      setSettings(next.settings);
      settingsDirty.current = false;
      setNotice("Settings saved. Fares were rescored against your date range.");
    } finally {
      setBusy(false);
    }
  }

  async function findCheapest(nextSettings = settings) {
    if (!nextSettings) return;
    if (nextSettings.windowEnd < nextSettings.windowStart) {
      setNotice("Pick a return-by date on or after the leave-on date.");
      return;
    }
    if (nightsBetween(nextSettings.windowStart, nextSettings.windowEnd) < nextSettings.minNights) {
      setNotice(`That range is shorter than ${nextSettings.minNights} nights. Widen the dates or shorten the trip.`);
      return;
    }
    setBusy(true);
    setNotice("Finding the cheapest fares in your date range…");
    try {
      const saved = await persistSettings(nextSettings);
      if (!saved) return;
      const response = await fetch("/api/scan", { method: "POST" });
      const next = (await response.json()) as StoreState;
      setState(next);
      setSettings(next.settings);
      settingsDirty.current = false;
      const winner = cheapestFitting(next.fares);
      setNotice(
        winner
          ? `Cheapest in range: ${winner.origin} ${money(winner.price)} · ${prettyDate(winner.departDate)}–${prettyDate(winner.returnDate)} · ${winner.nights} nights`
          : "No fare in that date range lasts the selected trip length.",
      );
    } catch {
      setNotice("Could not search that date range. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function testAlert() {
    setBusy(true);
    try {
      const response = await fetch("/api/test-alert", { method: "POST" });
      const payload = (await response.json()) as { alerts: { ok: boolean; detail: string }[] };
      const ok = payload.alerts.some((alert) => alert.ok);
      setNotice(
        ok
          ? "Test alert sent. Check your phone."
          : payload.alerts[0]?.detail || "Add an ntfy topic or Twilio number first.",
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!state || !settings) {
    return (
      <main className="shell">
        <p className="muted">Loading Jelq Japan Trip Flights…</p>
      </main>
    );
  }

  const cards = [
    {
      origin: "BOS" as const,
      title: "Boston Logan · BOS",
      empty: "No Boston fare in this date range lasts the selected trip length.",
    },
    {
      origin: "LAX" as const,
      title: "Los Angeles · LAX",
      empty: "No LAX fare in this date range lasts the selected trip length.",
    },
    {
      origin: "NYC" as const,
      title: "New York · JFK / Newark",
      empty: "No New York fare in this date range lasts the selected trip length.",
    },
  ];

  return (
    <main className="shell">
      <header className="hero">
        <p className="eyebrow">Jelq Japan Trip Flights · 2027</p>
        <h1>hi let's go to japan</h1>
        <p className="lede">
          Japan 2027 flights for the crew. Pick your dates and find the cheapest tickets from
          Boston, Los Angeles, and New York.
        </p>
        <div className="hero-actions">
          <button className="primary" onClick={() => void scanNow()} disabled={busy}>
            {busy ? "Working…" : "Scan now"}
          </button>
          <span className="muted">
            Last scan: {state.lastScanAt ? new Date(state.lastScanAt).toLocaleString() : "never"}
          </span>
        </div>
        {notice ? <p className="notice">{notice}</p> : null}
      </header>

      <section className="panel date-finder">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Date range</p>
            <h3>Find the cheapest trip in your window</h3>
          </div>
          <span className="hagoo-badge">priority: 2 weeks</span>
        </div>
        <p className="muted">
          Leave between {prettyLongDate(settings.windowStart)} and {prettyLongDate(settings.windowEnd)}.
          Current priority is {settings.minNights}–{settings.maxNights} nights, about two weeks in Japan.
        </p>
        <div className="filters preset-row">
          {DATE_PRESETS.map((preset) => {
            const active =
              settings.windowStart === preset.windowStart &&
              settings.windowEnd === preset.windowEnd &&
              settings.minNights === preset.minNights &&
              settings.maxNights === preset.maxNights;
            return (
              <button
                key={preset.id}
                className={active ? "chip on" : "chip"}
                type="button"
                onClick={() =>
                  applySettings({
                    ...settings,
                    windowStart: preset.windowStart,
                    windowEnd: preset.windowEnd,
                    minNights: preset.minNights,
                    maxNights: preset.maxNights,
                  })
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="form-grid date-grid">
          <label>
            Leave on or after
            <input
              type="date"
              value={settings.windowStart}
              onChange={(event) => applySettings({ ...settings, windowStart: event.target.value })}
            />
          </label>
          <label>
            Return by
            <input
              type="date"
              value={settings.windowEnd}
              onChange={(event) => applySettings({ ...settings, windowEnd: event.target.value })}
            />
          </label>
          <label>
            Minimum nights
            <input
              type="number"
              min={1}
              value={settings.minNights}
              onChange={(event) =>
                applySettings({
                  ...settings,
                  minNights: Number(event.target.value),
                  maxNights: Math.max(Number(event.target.value), settings.maxNights),
                })
              }
            />
          </label>
          <label>
            Maximum nights
            <input
              type="number"
              min={settings.minNights}
              value={settings.maxNights}
              onChange={(event) =>
                applySettings({
                  ...settings,
                  maxNights: Math.max(settings.minNights, Number(event.target.value)),
                })
              }
            />
          </label>
        </div>
        <div className="hero-actions">
          <button className="primary" onClick={() => void findCheapest()} disabled={busy}>
            {busy ? "Searching…" : "Find cheapest"}
          </button>
          <span className="muted">
            Searching {prettyDate(settings.windowStart)} – {prettyDate(settings.windowEnd)} ·{" "}
            {settings.minNights}–{settings.maxNights} nights
          </span>
        </div>
        <div className="cheapest-banner">
          {overallCheapest ? (
            <>
              <p className="eyebrow">Cheapest in this range</p>
              <h2>
                {money(overallCheapest.price)} · {overallCheapest.origin}
              </h2>
              <p>
                {prettyDate(overallCheapest.departDate)} – {prettyDate(overallCheapest.returnDate)} ·{" "}
                {overallCheapest.nights} nights · {overallCheapest.destinationCity} · {overallCheapest.airline}
              </p>
              <a href={overallCheapest.bookingUrl} target="_blank" rel="noreferrer">
                Open this search
              </a>
            </>
          ) : (
            <>
              <p className="eyebrow">Cheapest in this range</p>
              <h2>No match yet</h2>
              <p className="muted">
                Nothing currently lasts {settings.minNights}–{settings.maxNights} nights inside{" "}
                {prettyDate(settings.windowStart)} – {prettyDate(settings.windowEnd)}. Try a wider range
                or show near misses.
              </p>
            </>
          )}
        </div>
      </section>

      <section className="crew">
        {CREW.map((photo) => (
          <figure key={photo.src}>
            <Image src={photo.src} alt={photo.alt} width={640} height={480} />
          </figure>
        ))}
      </section>

      <HagooChat />

      <section className="scoreboard">
        {cards.map((card, index) => {
          const fare = best(card.origin);
          return (
            <article key={card.origin} className={index === 1 ? "score-card accent" : "score-card"}>
              <p className="eyebrow">{card.title}</p>
              <h2>{fare ? money(fare.price) : "No match yet"}</h2>
              {fare ? (
                <>
                  <p>
                    {prettyDate(fare.departDate)} – {prettyDate(fare.returnDate)} · {fare.nights} nights ·{" "}
                    {fare.destinationCity}
                  </p>
                  <p className="muted">
                    {fare.airline} · score {fare.score} · {fare.source}
                  </p>
                  <a href={fare.bookingUrl} target="_blank" rel="noreferrer">
                    Open this search
                  </a>
                </>
              ) : (
                <p className="muted">{card.empty}</p>
              )}
            </article>
          );
        })}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h3>Watched fares</h3>
          <div className="filters">
            {(["ALL", "BOS", "LAX", "NYC"] as const).map((value) => (
              <button
                key={value}
                className={originFilter === value ? "chip on" : "chip"}
                onClick={() => setOriginFilter(value)}
              >
                {value}
              </button>
            ))}
            <button className={showMisses ? "chip on" : "chip"} onClick={() => setShowMisses((v) => !v)}>
              {showMisses ? "Hide near misses" : "Show near misses"}
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Deal</th>
                <th>Route</th>
                <th>Dates</th>
                <th>Price</th>
                <th>Score</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {fares.map((fare) => (
                <tr key={fare.id}>
                  <td>
                    <span className={labelClass(fare.label)}>{fare.label}</span>
                  </td>
                  <td>
                    <strong>
                      {fare.origin} → {fare.destination}
                    </strong>
                    <div className="muted">
                      {fare.airline}
                      {fare.stops === 0 ? " · nonstop" : fare.stops ? ` · ${fare.stops} stop` : ""}
                    </div>
                  </td>
                  <td>
                    {prettyDate(fare.departDate)} – {prettyDate(fare.returnDate)}
                    <div className="muted">{fare.nights} nights</div>
                  </td>
                  <td>
                    <a href={fare.bookingUrl} target="_blank" rel="noreferrer">
                      {money(fare.price)}
                    </a>
                    <div className="muted">{fare.live ? "live" : "snapshot"}</div>
                  </td>
                  <td>{fare.fitsWindow ? fare.score : "—"}</td>
                  <td className="why">{fare.reasons[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="split">
        <article className="panel">
          <h3>Live log</h3>
          <ul className="log">
            {state.logs.map((entry) => (
              <li key={`${entry.at}-${entry.message}`}>
                <span className="muted">{new Date(entry.at).toLocaleTimeString()}</span>
                <span className={entry.level === "deal" ? "deal-text" : ""}>{entry.message}</span>
              </li>
            ))}
          </ul>
        </article>
        <article className="panel">
          <h3>Data sources</h3>
          <ul className="sources">
            {state.providers.map((provider) => (
              <li key={provider.id}>
                <span className={provider.ready ? "dot on" : "dot"} />
                <div>
                  <strong>{provider.name}</strong>
                  <div className="muted">{provider.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="panel">
        <h3>Phone alerts and deal rules</h3>
        <p className="muted">
          The fastest phone path is the free ntfy app. Install ntfy, subscribe to your topic,
          then send a test. SMS needs Twilio keys in `.env.local`.
        </p>
        <div className="form-grid">
          <label>
            Phone number
            <input
              value={settings.phone}
              onChange={(event) => applySettings({ ...settings, phone: event.target.value })}
              placeholder="+1…"
            />
          </label>
          <label>
            ntfy topic
            <input
              value={settings.ntfyTopic}
              onChange={(event) => applySettings({ ...settings, ntfyTopic: event.target.value })}
              placeholder="japan-fare-watch-yourname"
            />
          </label>
          <label>
            Minimum nights
            <input
              type="number"
              value={settings.minNights}
              onChange={(event) =>
                applySettings({
                  ...settings,
                  minNights: Number(event.target.value),
                  maxNights: Math.max(Number(event.target.value), settings.maxNights),
                })
              }
            />
          </label>
          <label>
            Maximum nights
            <input
              type="number"
              value={settings.maxNights}
              onChange={(event) =>
                applySettings({
                  ...settings,
                  maxNights: Math.max(settings.minNights, Number(event.target.value)),
                })
              }
            />
          </label>
          <label>
            Boston cheap cap
            <input
              type="number"
              value={settings.bosCheapMax}
              onChange={(event) =>
                applySettings({ ...settings, bosCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label>
            LA cheap cap
            <input
              type="number"
              value={settings.laxCheapMax}
              onChange={(event) =>
                applySettings({ ...settings, laxCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label>
            New York cheap cap
            <input
              type="number"
              value={settings.nycCheapMax}
              onChange={(event) =>
                applySettings({ ...settings, nycCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.alertsEnabled}
              onChange={(event) =>
                applySettings({ ...settings, alertsEnabled: event.target.checked })
              }
            />
            Send alerts when a genuinely cheap fare appears
          </label>
        </div>
        <div className="hero-actions">
          <button className="primary" onClick={() => void saveSettings()} disabled={busy}>
            Save settings
          </button>
          <button className="ghost" onClick={() => void testAlert()} disabled={busy}>
            Send test alert
          </button>
        </div>
      </section>
    </main>
  );
}
