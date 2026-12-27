# Jelq Japan Trip Flights

Watches round-trip fares from **Boston Logan (BOS)**, **Los Angeles (LAX)**, and **New York (NYC / JFK / Newark)** to Tokyo and other Japan airports.

Trip rules:

- Pick any leave/return date range on the dashboard
- Current priority is about **two weeks** (14–16 nights)
- Default hunt window is **August 20 – September 16, 2027**, with a preset for the original Aug 25–Sep 9 dates

This is a fare watcher plus a deal-scoring model. It does **not** scrape Google Flights or airline websites. Live prices come from official APIs once you add keys.

## What it does

- Scores each fare against typical prices, your cheap-cap, trip length, and stops
- Shows Boston, LA, and New York separately on a live dashboard
- Alerts your phone when a fare is genuinely cheap
- Can run on Vercel with a daily cron scan

## Run locally

```bash
cd /Users/fahim/Desktop/Coding/japan-fare-watch
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without API keys, the dashboard shows a **Dec 27, 2026 research snapshot**. That is enough to see the current market, but it will not catch new drops.

## Turn on live prices

Add at least one of these to `.env.local`:

1. **Travelpayouts** — free cached fares. Sign up at [travelpayouts.com](https://www.travelpayouts.com/), join Aviasales, copy the API token.
2. **Ignav** — 1,000 free live searches. [ignav.com](https://ignav.com)
3. **SerpApi** — 250 free Google Flights searches / month. [serpapi.com](https://serpapi.com)

Then click **Scan now**.

## Text your phone

Easiest option: install the free **ntfy** app, subscribe to a private topic name, paste that topic into the dashboard, and click **Send test alert**.

SMS option: add Twilio keys and your phone number.

On Vercel Hobby, cron runs once a day. For more frequent checks, use a paid Vercel plan or an external cron that hits `/api/cron`.

## Deploy to Vercel

```bash
npx vercel
```

Set the same environment variables in the Vercel project. Add Upstash Redis if you want scan history and alert memory to survive across serverless runs.
