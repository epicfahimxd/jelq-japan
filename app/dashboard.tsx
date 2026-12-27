"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import HagooChat from "./hagoo-chat";
import type { Origin, ScoredFare, Settings, StoreState } from "@/lib/types";

const CREW = [
  { src: "/crew/mask.jpg", alt: "Crew member in a plague doctor mask at a con" },
  { src: "/crew/arcade.jpg", alt: "Arcade punch machine on the convention floor" },
  { src: "/crew/couch.jpg", alt: "The group hanging out under green lights" },
  { src: "/crew/club.jpg", alt: "Two friends at a night show" },
];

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

function labelClass(label: ScoredFare["label"]): string {
  if (label === "steal") return "pill steal";
  if (label === "cheap") return "pill cheap";
  if (label === "high") return "pill high";
  if (label === "miss") return "pill miss";
  return "pill fair";
}

export default function Dashboard() {
  const [state, setState] = useState<StoreState | null>(null);
  const [busy, setBusy] = useState(false);
  const [originFilter, setOriginFilter] = useState<"ALL" | Origin>("ALL");
  const [showMisses, setShowMisses] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState("");

  async function refresh() {
    const response = await fetch("/api/state", { cache: "no-store" });
    const next = (await response.json()) as StoreState;
    setState(next);
    setSettings(next.settings);
  }

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const response = await fetch("/api/state", { cache: "no-store" });
      const next = (await response.json()) as StoreState;
      if (!cancelled) {
        setState(next);
        setSettings(next.settings);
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

  const best = (origin: Origin) =>
    state?.fares.find((fare) => fare.origin === origin && fare.fitsWindow) ?? null;

  async function scanNow() {
    setBusy(true);
    setNotice("Scanning Boston, Los Angeles, and New York to Japan…");
    try {
      const response = await fetch("/api/scan", { method: "POST" });
      const next = (await response.json()) as StoreState;
      setState(next);
      setSettings(next.settings);
      setNotice("Scan finished.");
    } catch {
      setNotice("Scan failed. Check the terminal for API errors.");
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    if (!settings) return;
    setBusy(true);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      await refresh();
      setNotice("Settings saved. Run a scan to rescore fares.");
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
      empty: "Current cheap Boston quotes miss the 10-night window. The watcher is waiting for a drop that actually fits.",
    },
    {
      origin: "LAX" as const,
      title: "Los Angeles · LAX",
      empty: "No LAX fare currently fits the window.",
    },
    {
      origin: "NYC" as const,
      title: "New York · JFK / Newark",
      empty: "No New York fare currently fits the window.",
    },
  ];

  return (
    <main className="shell">
      <header className="hero">
        <p className="eyebrow">Jelq Japan Trip Flights · 2027</p>
        <h1>Catch the cheap ticket before it disappears.</h1>
        <p className="lede">
          Watching Boston Logan, Los Angeles, and New York to Tokyo, Osaka, and other Japan
          airports. Trips must leave on or after Aug 25, 2027, return by Sep 9, and last at
          least a week and a half.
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
              onChange={(event) => setSettings({ ...settings, phone: event.target.value })}
              placeholder="+1…"
            />
          </label>
          <label>
            ntfy topic
            <input
              value={settings.ntfyTopic}
              onChange={(event) => setSettings({ ...settings, ntfyTopic: event.target.value })}
              placeholder="japan-fare-watch-yourname"
            />
          </label>
          <label>
            Minimum nights
            <input
              type="number"
              value={settings.minNights}
              onChange={(event) =>
                setSettings({ ...settings, minNights: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Boston cheap cap
            <input
              type="number"
              value={settings.bosCheapMax}
              onChange={(event) =>
                setSettings({ ...settings, bosCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label>
            LA cheap cap
            <input
              type="number"
              value={settings.laxCheapMax}
              onChange={(event) =>
                setSettings({ ...settings, laxCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label>
            New York cheap cap
            <input
              type="number"
              value={settings.nycCheapMax}
              onChange={(event) =>
                setSettings({ ...settings, nycCheapMax: Number(event.target.value) })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.alertsEnabled}
              onChange={(event) =>
                setSettings({ ...settings, alertsEnabled: event.target.checked })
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
