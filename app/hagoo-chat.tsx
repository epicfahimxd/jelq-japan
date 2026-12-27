"use client";

import { FormEvent, useState } from "react";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

const STARTERS = [
  "What's the best ticket right now?",
  "Is NYC better than LAX?",
  "Why is Boston not a match?",
];

export default function HagooChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Yo, I'm Hagoo AI. Ask me what's better: Boston, LA, or New York, whether a fare fits your date range, or if a two-week trip is actually cheap.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    const nextHistory = [...messages, { role: "user" as const, content: trimmed }];
    setMessages(nextHistory);
    setInput("");
    setBusy(true);
    try {
      const response = await fetch("/api/hagoo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, history: nextHistory }),
      });
      const payload = (await response.json()) as { reply?: string; error?: string };
      setMessages([
        ...nextHistory,
        { role: "assistant", content: payload.reply || payload.error || "Hagoo blanked. Try again." },
      ]);
    } catch {
      setMessages([
        ...nextHistory,
        { role: "assistant", content: "Couldn't reach Hagoo. Refresh and try again." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  return (
    <section className="panel hagoo">
      <div className="hagoo-head">
        <div>
          <p className="eyebrow">On-site agent</p>
          <h3>Hagoo AI</h3>
        </div>
        <span className="hagoo-badge">asks what&apos;s better</span>
      </div>
      <div className="hagoo-starters">
        {STARTERS.map((starter) => (
          <button key={starter} className="chip" type="button" onClick={() => void ask(starter)}>
            {starter}
          </button>
        ))}
      </div>
      <div className="hagoo-log">
        {messages.map((message, index) => (
          <div key={`${message.role}-${index}`} className={`bubble ${message.role}`}>
            {message.content}
          </div>
        ))}
      </div>
      <form className="hagoo-form" onSubmit={onSubmit}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Is $802 from NYC better than $777 from LAX?"
        />
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "Thinking…" : "Ask Hagoo"}
        </button>
      </form>
    </section>
  );
}
